// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that a folder member reached from its neighbour schedules its preview
async () => {
    const {Clutter, GLib} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const settings = ext._settings;
    // A session starts in the overview, over which no preview opens.
    Main.overview.hide();
    while (Main.overview.visible)
        await sleep(50);
    const zoomKey = "app-folder-popup-appicon-hover-animation-zoom";
    const zoom = settings.get_value(zoomKey);
    settings.set_string("app-folder-popup-appicon-hover-animation-type", "simple");
    settings.set_value(zoomKey, new GLib.Variant("a{sd}", {simple: 2, ripple: 1.25, magnify: 1.6}));
    settings.set_int("show-window-previews-timeout", 1000);
    const apps = ["org.gnome.Calculator.desktop", "org.gnome.Settings.desktop", "org.gnome.Weather.desktop"];
    global.settings.set_strv("favorite-apps", apps);
    await sleep(500);
    const taskbar = ext._core.taskbarController;
    const model = taskbar.getAppFolderModel();
    const id = model.createFolder(apps[0], apps[1]);
    model.addApp(id, apps[2]);
    await sleep(800);
    const folders = [];
    const walk = actor => {
        if (actor._taskbarApp?._simpleTaskbarAppFolder)
            folders.push(actor);
        actor.get_children().forEach(walk);
    };
    walk(global.stage);
    taskbar.toggleAppFolderPopup(folders[0], folders[0]);
    await sleep(500);
    const popup = taskbar._appFolderPopupController;
    const surface = popup._surface;
    const previews = popup._getPreviewController();
    const [first, second] = surface.members.map(({item}) => item);
    // Only the first member has a window to preview.
    previews._windowsForItem = item => item === first ? [global.get_window_actors()[0] ?? {}] : [];
    const centre = item => {
        const [x, y] = item._taskbarSlot.get_transformed_position();
        const [width, height] = item._taskbarSlot.get_transformed_size();
        return [x + width / 2, y + height / 2];
    };
    const pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    let at = centre(second);
    const moveTo = async ([x, y]) => {
        for (let step = 1; step <= 12; step++) {
            pointer.notify_absolute_motion(GLib.get_monotonic_time(),
                at[0] + (x - at[0]) * step / 12, at[1] + (y - at[1]) * step / 12);
            await sleep(16);
        }
        at = [x, y];
    };
    await moveTo(at);
    await sleep(400);
    await moveTo(centre(first));
    await sleep(100);
    const held = surface.heldMember === first;
    const pending = previews._previewPendingItem === first && Boolean(previews._previewOpenId);
    delete previews._windowsForItem;
    previews.hide();
    popup.close(false);
    // The closed popup goes away in an idle, before its folder may.
    await sleep(300);
    model.removeFolder(id);
    settings.set_value(zoomKey, zoom);
    settings.reset("show-window-previews-timeout");
    const result = JSON.stringify({held, pending});
    return result === JSON.stringify({held: true, pending: true}) || result;
};
