// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that a focused button takes the blur of its state style
async () => {
    const {Clutter, GLib} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const settings = ext._settings;
    const taskbar = ext._core.taskbarController;
    const window = global.display.get_tab_list(0, null)[0];
    Main.activateWindow(window);
    const fill = {source: "custom", color: "rgb(35,120,190)", transparency: 70};
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {blur: {name: "Blur", styles: {
        "appButtons-buttons-active": {background: fill, blur: {enabled: true, radius: 11, mode: "static"}},
        "appButtons-buttons-pressed": {background: fill, blur: {enabled: true, radius: 23, mode: "static"}},
    }}}}));
    settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
        highlight: "user:blur/appButtons-buttons-active",
        highlightPressed: "user:blur/appButtons-buttons-pressed",
    }));
    await sleep(400);
    const item = taskbar._appItems().find(actor => actor._taskbarApp?.get_id() === "org.gnome.TextEditor.desktop");
    if (!item?._taskbarFocused)
        return "the editor button is not focused";
    const blur = () => {
        const options = item._taskbarHighlightBlur._overrides.get(item._taskbarHighlight);
        return options ? `${options.enabled} ${options.radius} ${options.mode}` : null;
    };
    const active = blur();
    const pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const [x, y] = item._taskbarButton.get_transformed_position();
    pointer.notify_absolute_motion(GLib.get_monotonic_time(), x + 10, y + 10);
    await sleep(150);
    pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
    await sleep(250);
    const pressed = item._taskbarButton.pressed && blur();
    pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
    pointer.notify_absolute_motion(GLib.get_monotonic_time(), 640, 300);
    await sleep(250);
    Main.activateWindow(window);
    for (const key of ["style-library", "style-assignments"])
        settings.reset(key);
    await sleep(200);
    const result = JSON.stringify({active, pressed});
    return result === JSON.stringify({active: "true 11 static", pressed: "true 23 static"}) || result;
};
