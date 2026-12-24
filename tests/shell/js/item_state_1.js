// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that a taskbar badge stays visible above an open window preview
async () => {
    const {Clutter, Gio, GLib} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const settings = ext._settings;
    const desktop = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
    const hotCorners = desktop.get_boolean("enable-hot-corners");
    desktop.set_boolean("enable-hot-corners", false);
    const pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const move = async (x, y) => {
        for (let attempt = 0; attempt < 8; attempt++) {
            pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
            await sleep(40);
            const [px, py] = global.get_pointer();
            if (Math.abs(px - x) < 2 && Math.abs(py - y) < 2)
                break;
        }
    };
    try {
        Main.overview.hide();
        await sleep(250);
        settings.set_boolean("show-notification-badges", true);
        settings.set_int("notification-badge-offset-x", 6);
        settings.set_int("notification-badge-offset-y", -6);
        settings.set_boolean("window-preview-offset-enabled", true);
        settings.set_int("window-preview-offset", -16);
        settings.set_int("show-window-previews-timeout", 150);
        settings.set_string("animate-appicon-hover-animation-type", "none");
        ext._overlayModel._handleLauncherUpdate("badge-preview-test", new GLib.Variant("(sa{sv})", [
            "application://org.gnome.TextEditor.desktop",
            {
                "count": new GLib.Variant("x", 5),
                "count-visible": new GLib.Variant("b", true),
            },
        ]));
        await sleep(300);
        await move(600, 300);
        await move(620, 300);
        const item = ext._core.taskbarController.getOrderedApplicationItems()
            .find(actor => actor.mapped && actor._taskbarApp?.get_id() === "org.gnome.TextEditor.desktop");
        if (!item)
            return "editor item not found";
        const [ix, iy] = item.get_transformed_position();
        const [iw, ih] = item.get_transformed_size();
        await move(Math.round(ix + iw / 2), Math.round(iy + ih / 2));
        // The preview opens after its 150 ms delay, and a loaded session
        // lays it out later still: wait until it is open and laid out.
        const previewMenu = () => ext._core.windowPreviews.previewMenu(item._taskbarButton);
        const shown = () => previewMenu()?.isOpen && previewMenu().box.mapped && previewMenu().box.has_allocation();
        for (let waited = 0; waited < 5000 && !shown(); waited += 50)
            await sleep(50);
        const menu = previewMenu();
        if (!menu?.isOpen || !menu.box.mapped)
            return "preview did not open";
        const [bx, by] = menu.box.get_transformed_position();
        const [bw, bh] = menu.box.get_transformed_size();
        await move(Math.round(bx + bw / 2), Math.round(by + bh / 2));
        await sleep(350);
        const raised = ext._core.taskbarController._overlayController._raisedBadges.get(item);
        const top = menu.previewTop;
        const ui = Main.uiGroup.get_children();
        const menuIdx = ui.indexOf(menu.actor);
        const topIdx = top ? ui.indexOf(top) : -1;
        const raisedIdx = raised ? ui.indexOf(raised) : -1;
        const state = {
            open: Boolean(menu.isOpen),
            mapped: Boolean(raised?.mapped),
            visible: Boolean(raised?.visible),
            opaque: Boolean(raised && raised.opacity > 0),
            inUiGroup: raised?.get_parent() === Main.uiGroup,
            aboveMenu: raisedIdx > menuIdx && menuIdx >= 0,
            aboveTop: topIdx < 0 || raisedIdx > topIdx,
        };
        ext._core.windowPreviews.hide();
        await move(600, 300);
        await sleep(250);
        const host = ext._core.taskbarController._iconHoverAnimationController.getCloneHost();
        state.returned = raised?.get_parent() === host;
        const expected = {open: true, mapped: true, visible: true, opaque: true,
            inUiGroup: true, aboveMenu: true, aboveTop: true, returned: true};
        return JSON.stringify(state) === JSON.stringify(expected) || JSON.stringify({state, menuIdx, topIdx, raisedIdx});
    } finally {
        ext._core.windowPreviews.hide();
        ext._overlayModel._removeLauncherSender("badge-preview-test");
        for (const key of ["show-notification-badges", "notification-badge-offset-x",
            "notification-badge-offset-y", "window-preview-offset-enabled",
            "window-preview-offset", "show-window-previews-timeout",
            "animate-appicon-hover-animation-type"])
            settings.reset(key);
        desktop.set_boolean("enable-hot-corners", hotCorners);
    }
};
