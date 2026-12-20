// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check folder popup hover and click animations
async () => {
    const {Clutter, GLib, Shell, St} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const settings = ext._settings;
    St.Settings.get().uninhibit_animations();
    const animations = St.Settings.get().enable_animations;
    settings.set_string("app-folder-popup-appicon-hover-animation-type", "simple");
    settings.set_string("application-click-animation", "jump");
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
    const member = surface.members[0].item;
    const [x, y] = member._taskbarSlot.get_transformed_position();
    const [width, height] = member._taskbarSlot.get_transformed_size();
    const pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    for (let step = 0; step < 3; step++) {
        pointer.notify_absolute_motion(GLib.get_monotonic_time(), x + width / 2 + step, y + height / 2);
        await sleep(100);
    }
    await sleep(300);
    const zoom = +surface.raised.get(member)?.clone.scale_x.toFixed(2);
    // A settled clone stays raised without keeping a redraw callback alive.
    const raisedIdle = popup._raisedLaterId === 0;
    pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
    await sleep(30);
    pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
    // The keyboard goes to the window the click focused.
    await sleep(30);
    const grabbed = Boolean(popup._grab);
    let lowest = 0;
    for (let step = 0; step < 15; step++) {
        await sleep(30);
        if (popup._surface === surface)
            lowest = Math.min(lowest, member._taskbarIconClickTarget.translation_y);
    }
    const jumping = lowest < -20;
    await sleep(1200);
    const closed = !popup._surface;
    // The click launched the app. Its window must take the focus now, not
    // during a later check, where it would close any folder popup open then.
    const app = Shell.AppSystem.get_default().lookup_app(apps[0]);
    for (let wait = 0; wait < 100 && app.get_n_windows() === 0; wait++)
        await sleep(100);
    await sleep(500);
    model.removeFolder(id);
    St.Settings.get().inhibit_animations();
    const result = JSON.stringify({animations, zoom, raisedIdle, jumping, grabbed, closed});
    return result === JSON.stringify({animations: true, zoom: 1.2, raisedIdle: true, jumping: true, grabbed: false, closed: true}) ||
        result;
};
