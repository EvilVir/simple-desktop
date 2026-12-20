// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check text alignment of app labels, a tooltip, Start menu items and titles
ext => {
    const {GLib, St} = imports.gi;
    const wait = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const settings = ext._settings;
    settings.set_string("combine-app-buttons-mode", "never");
    settings.set_boolean("hide-app-labels", false);
    settings.set_boolean("group-apps-use-fixed-width", true);
    settings.set_boolean("windows-start-menu-enabled", true);
    const find = (actor, test) => test(actor) ? actor :
        actor.get_children().map(child => find(child, test)).find(Boolean);
    const offset = actor => {
        const [x, y] = actor.get_transformed_position();
        const [px, py] = actor.get_parent().get_transformed_position();
        return [Math.round(x - px), Math.round(y - py)];
    };
    const menu = ext._core.startButtonController._menuController.startMenu;
    const tooltips = ext._core.windowPreviews._tooltipController;
    const measure = async () => {
        const label = find(global.stage, actor => actor.has_style_class_name?.("simple-taskbar-app-label") &&
            actor.mapped);
        const button = label.get_parent();
        const app = {y: offset(label)[1], bottom: offset(label)[1] + label.height === button.height,
            line: label.clutter_text.line_alignment,
            widths: ext._core.taskbarController.getOrderedApplicationItems().map(item => item.width)};
        const item = ext._core.taskbarController.getOrderedApplicationItems().find(actor => actor.mapped);
        tooltips._showTooltip(item);
        await wait(200);
        const tip = tooltips._appTooltip;
        const tooltip = [tip.clutter_text.line_alignment, tip.clutter_text.y_align];
        tooltips.hide(false);
        menu.open();
        menu._showAllApps();
        await wait(500);
        const category = find(menu._menu.actor, actor => actor instanceof St.Label && actor.mapped &&
            actor.text === "All");
        const appLabel = find(menu._menu.actor, actor => actor instanceof St.Label && actor.mapped &&
            actor.text === "Calculator");
        const start = {category: offset(category)[0], app: offset(appLabel)[1],
            appLine: appLabel.clutter_text.line_alignment};
        menu.close(false);
        await wait(300);
        Main.overview.hide();
        const editor = ext._core.taskbarController.getOrderedApplicationItems()
            .find(actor => actor.mapped && actor._taskbarApp?.get_id() === "org.gnome.TextEditor.desktop");
        ext._core.windowPreviews.show(editor);
        await wait(800);
        const windowTitle = editor._taskbarApp.get_windows()[0].get_title();
        const previewMenu = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj._core.windowPreviews.previewMenu(editor._taskbarButton);
        const title = previewMenu?.isOpen ? find(previewMenu.box, actor => actor instanceof St.Label &&
            actor.text === windowTitle) : null;
        const preview = title?.clutter_text.line_alignment ?? "no preview title";
        ext._core.windowPreviews.hide();
        await wait(300);
        const grid = ext._gridAltTabController;
        const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
        const module = await import(extension.dir.get_child("src/windowSwitching/gridAltTabPopup.js").get_uri());
        const monitor = Main.layoutManager.primaryMonitor;
        const popup = new module.GridAltTabPopup(grid._getSwitcherWindows(monitor), monitor, 300,
            {forward: new Set(), backward: new Set()}, true, grid._styleSettings);
        Main.uiGroup.add_child(popup);
        if (!popup._switcherList.get_parent())
            popup.add_child(popup._switcherList);
        popup.visible = true;
        await wait(300);
        const altTab = offset(popup._switcherList.cards[0]._title)[0];
        popup.destroy();
        return {app, tooltip, start, preview, altTab};
    };
    globalThis.alignMeasure = measure;
    return true;
};
