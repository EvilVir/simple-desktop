// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that Original Light draws the Start menu text black under a dark system theme
async ext => {
    const {Clutter, GLib} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const styles = await import(extension.dir.get_child("src/shared/styles.js").get_uri());
    const setState = await import(extension.dir.get_child("src/shared/styleSetState.js").get_uri());
    const settings = ext._settings;
    const state = global.testOriginalLightText = {};
    Main.overview.hide();
    const library = () => styles.parseLibrary(settings.get_string("style-library"));
    const set = id => styles.librarySet(library(), styles.builtinSetRef(id));
    state.apply = id => {
        styles.applySet(settings, styles.builtinSetRef(id), set(id));
        return true;
    };
    // A preview as the preferences show one (stylesPage.js:syncPreview).
    state.preview = id => {
        setState.startPreview(settings, styles.builtinSetRef(id), set(id));
        return true;
    };
    state.endPreview = () => {
        setState.endPreview(settings);
        return true;
    };
    state.lightPanel = () => Main.panel.has_style_class_name("simple-taskbar-theme-light");
    state.inUse = id => styles.isSetInUse(styles.builtinSetRef(id), set(id),
        settings.get_value("style-assignments").deepUnpack()) || `${id} is not in use`;

    const menu = ext._core.startButtonController._menuController.startMenu;
    const pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const [startX, startY] = global.get_pointer();
    const move = (x, y) => {
        for (let step = 0; step < 3; step++)
            pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
    };
    const color = actor => actor?.get_theme_node().get_foreground_color().to_string() ?? "missing";
    // An application of the All apps list, whose name shows (the pinned
    // grid shows it only in a tooltip).
    state.appItem = () => [...menu._itemStyles._items.values()]
        .find(item => item.prefix === "startMenuApp" && item.button.mapped && item.labels[0]?.mapped);
    state.open = async () => {
        menu.open();
        await sleep(300);
        menu._showAllApps();
        await sleep(600);
        return (menu.isOpen && Boolean(state.appItem())) || "no application in the All apps list";
    };
    state.hover = () => {
        const item = state.appItem();
        if (!item)
            return "no application item";
        const [x, y] = item.button.get_transformed_position();
        const [width, height] = item.button.get_transformed_size();
        move(Math.round(x + width / 2), Math.round(y + height / 2));
        return true;
    };
    // The text colours of the search box, the heading and the name of the
    // hovered application. The search placeholder and the All apps
    // button keep the colours of the theme: the stylesheet gives the
    // placeholder its colour, and the Start menu buttons stay unstyled.
    state.colors = () => {
        const item = state.appItem();
        return {
            search: color(menu._searchView.entry),
            heading: color(menu._headerTitle),
            hovered: item?.button.hover ? color(item.labels[0]) : "not hovered",
        };
    };
    state.close = () => {
        menu.close(false);
        move(startX, startY);
        return true;
    };
    state.cleanUp = () => {
        for (const key of ["style-assignments", "style-library", "panel-theme-follow-system", "panel-theme",
            "dock-panel-theme-follow-system", "dock-panel-theme"])
            settings.reset(key);
        delete global.testOriginalLightText;
        return true;
    };
    return true;
};
