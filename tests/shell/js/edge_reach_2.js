// SPDX-License-Identifier: GPL-2.0-or-later
// Check edge reach with margin, padding and magnify, and Show desktop extend to corner
ext => {
    const {Gio} = imports.gi;
    const state = global.testEdgeMag;
    const settings = ext._settings;
    state.indicator.destroy();
    const keys = [
        "panel-position", "taskbar-floating", "panel-autohide-enabled", "tray-overflow-enabled",
        "show-desktop-button-visible", "show-desktop-button-extend-to-corner", "show-desktop-peek",
        "start-button-follow-app-alignment", "windows-start-menu-enabled", "icon-edge-padding", "panel-button-padding",
        "animate-appicon-hover-animation-type", "animate-appicon-hover-animation-zoom",
        "animate-appicon-hover-animation-travel", "app-folder-hover-action", "app-folder-left-click-action",
        "style-library", "style-assignments",
    ];
    settings.set_string("panel-position", "left");
    for (const key of keys)
        settings.reset(key);
    settings.set_string("panel-position", "bottom");
    for (const key of keys)
        settings.reset(key);
    settings.set_strv("taskbar-app-folders", state.folders);
    global.settings.set_strv("favorite-apps", state.favorites);
    new Gio.Settings({schema_id: "org.gnome.desktop.interface"}).set_boolean("enable-hot-corners", state.hotCorners);
    state.pointer.notify_absolute_motion(imports.gi.GLib.get_monotonic_time(), state.from[0], state.from[1]);
    delete global.testEdgeMag;
    return true;
};
