// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check panel and overflow tray hit areas
ext => {
    const {Clutter, GLib, St} = imports.gi;
    const tray = ext._trayOverflowController;
    const settings = ext._settings;
    settings.set_boolean("tray-overflow-enabled", false);
    settings.set_int("panel-button-padding", 18);
    const indicator = global.testStatusIcon(tray._button.constructor, "Test tray indicator", true);
    const icon = new St.Icon({icon_name: "starred-symbolic", style_class: "system-status-icon"});
    indicator.add_child(icon);
    Main.panel.addToStatusArea("appindicator-hit-test", indicator);
    const state = global.testTrayHit = {indicator, icon, clicks: 0};
    indicator.connect("button-press-event", () => { state.clicks++; return Clutter.EVENT_STOP; });
    state.pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    state.move = (actor, offset = null) => {
        const [x, y] = actor.get_transformed_position();
        const [, height] = actor.get_transformed_size();
        const [iconX] = icon.get_transformed_position();
        const point = [Math.floor(offset === null ? (x + iconX) / 2 : x + offset),
            Math.floor(y + height / 2)];
        if (point[0] <= x || point[0] >= iconX)
            throw new Error("No left padding to exercise");
        for (let step = 0; step < 3; step++)
            state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), ...point);
    };
    state.click = () => {
        state.pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
        state.pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
    };
    return true;
};
