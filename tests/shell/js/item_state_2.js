// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that a magnified folder member icon is not duplicated while its preview is open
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
    const favorites = global.settings.get_strv("favorite-apps");
    desktop.set_boolean("enable-hot-corners", false);
    const taskbar = ext._core.taskbarController;
    const model = taskbar.getAppFolderModel();
    const popup = taskbar._appFolderPopupController;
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
    let folderId = null;
    try {
        Main.overview.hide();
        await sleep(200);
        settings.set_string("app-folder-popup-appicon-hover-animation-type", "magnify");
        settings.set_boolean("window-preview-offset-enabled", true);
        settings.set_int("window-preview-offset", -16);
        settings.set_int("show-window-previews-timeout", 150);
        const apps = ["org.gnome.TextEditor.desktop", "org.gnome.Calculator.desktop"];
        global.settings.set_strv("favorite-apps", apps);
        await sleep(400);
        folderId = model.createFolder(apps[0], apps[1]);
        await sleep(500);
        const folders = [];
        const walk = actor => {
            if (actor._taskbarApp?._simpleTaskbarAppFolder)
                folders.push(actor);
            actor.get_children().forEach(walk);
        };
        walk(global.stage);
        if (!folders.length)
            return "no folder item";
        taskbar.toggleAppFolderPopup(folders[0], folders[0]);
        await sleep(450);
        const surface = popup._surface;
        const member = surface?.members.find(entry => entry.item._taskbarApp?.get_id() === apps[0]);
        if (!member)
            return "editor member not found";
        await move(600, 300);
        await move(620, 300);
        const [mx, my] = member.item._taskbarSlot.get_transformed_position();
        const [mw, mh] = member.item._taskbarSlot.get_transformed_size();
        await move(Math.round(mx + mw / 2), Math.round(my + mh / 2));
        await sleep(500);
        const menu = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj._core.windowPreviews.previewMenu(member.item._taskbarButton);
        if (!menu?.isOpen)
            return "folder member preview did not open";
        const countDrawers = () => {
            const raised = surface.raised.get(member.item);
            const top = menu.previewTop;
            const raisedClone = Boolean(raised?.clone?.mapped && raised.clone.visible && raised.clone.opacity > 0);
            const slotVisible = Boolean(member.item._taskbarSlot.mapped &&
                member.item._taskbarSlot.visible && member.item._taskbarSlot.opacity > 0);
            const topCopy = Boolean(top?.mapped && top.visible && top.opacity > 0);
            return {
                raisedClone,
                slotVisible,
                topCopy,
                count: [raisedClone, slotVisible, topCopy].filter(Boolean).length,
            };
        };
        const onMember = countDrawers();
        const [bx, by] = menu.box.get_transformed_position();
        const [bw, bh] = menu.box.get_transformed_size();
        await move(Math.round(bx + bw / 2), Math.round(by + bh / 2));
        await sleep(300);
        const onPreview = countDrawers();
        const expected = {raisedClone: true, slotVisible: false, topCopy: false, count: 1};
        const ok = JSON.stringify(onMember) === JSON.stringify(expected) &&
            JSON.stringify(onPreview) === JSON.stringify(expected);
        return ok || JSON.stringify({onMember, onPreview});
    } finally {
        ext._core.windowPreviews.hide();
        popup.close(false);
        await sleep(250);
        if (folderId)
            model.removeFolder(folderId);
        global.settings.set_strv("favorite-apps", favorites);
        for (const key of ["app-folder-popup-appicon-hover-animation-type",
            "window-preview-offset-enabled", "window-preview-offset",
            "show-window-previews-timeout"])
            settings.reset(key);
        desktop.set_boolean("enable-hot-corners", hotCorners);
    }
};
