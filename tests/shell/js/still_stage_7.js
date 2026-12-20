// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check button release, fullscreen reveal and tooltip without polling timers
ext => {
    const {Clutter, Gio, GLib} = imports.gi;
    const desktop = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
    const pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const origTimeout = GLib.timeout_add;
    const counts = {button: 0, fullscreen: 0, tooltip: 0};
    GLib.timeout_add = function (...args) {
        const stack = new Error().stack ?? "";
        if (stack.includes("panelButtonStateStyle.js"))
            counts.button++;
        if (stack.includes("panelFullscreenRevealController.js"))
            counts.fullscreen++;
        if (stack.includes("taskbarTooltipController.js"))
            counts.tooltip++;
        return origTimeout.apply(GLib, args);
    };
    const moveTo = (tx, ty) => {
        for (let i = 0; i < 6; i++)
            pointer.notify_absolute_motion(GLib.get_monotonic_time(), tx, ty);
    };
    const button = Main.panel.statusArea.dateMenu;
    global.testPolling = {
        desktop,
        hotCorners: desktop.get_boolean("enable-hot-corners"),
        savedAutohide: ext._settings.get_boolean("panel-autohide-enabled"),
        savedStart: ext._settings.get_boolean("windows-start-menu-enabled"),
        savedHover: ext._settings.get_string("application-hover-action"),
        savedAnim: ext._settings.get_string("animate-appicon-hover-animation-type"),
        savedCombine: ext._settings.get_string("combine-app-buttons-mode"),
        savedFavs: global.settings.get_strv("favorite-apps"),
        pointer,
        origTimeout,
        counts,
        moveTo,
        button,
    };
    desktop.set_boolean("enable-hot-corners", false);
    ext._settings.set_boolean("panel-autohide-enabled", false);
    ext._settings.set_string("combine-app-buttons-mode", "always");
    return true;
};
