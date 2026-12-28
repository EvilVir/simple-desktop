// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check edge reach with margin, padding and magnify, and Show desktop extend to corner
ext => {
    const {Clutter, Gio, GLib, St} = imports.gi;
    const settings = ext._settings;
    const desktop = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
    const state = global.testEdgeMag = {
        hotCorners: desktop.get_boolean("enable-hot-corners"),
        favorites: global.settings.get_strv("favorite-apps"),
        folders: settings.get_strv("taskbar-app-folders"),
    };
    desktop.set_boolean("enable-hot-corners", false);
    Main.overview.hide();
    settings.set_boolean("panel-autohide-enabled", false);
    settings.set_boolean("windows-start-menu-enabled", true);
    settings.set_int("icon-edge-padding", 8);
    settings.set_int("panel-button-padding", 8);
    settings.set_boolean("show-desktop-peek", true);
    const pad = {top: 4, right: 6, bottom: 4, left: 16};
    const margin = {top: 1, right: 1, bottom: 1, left: 1};
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {edgemag: {name: "EdgeMag", partsRevision: 8,
        styles: {"taskbar-bar-normal": {padding: pad, margin}}}}}));
    settings.set_value("style-assignments", new GLib.Variant("a{ss}", {taskbar: "user:edgemag/taskbar-bar-normal"}));
    global.settings.set_strv("favorite-apps", [
        "simple-taskbar-test-01.desktop",
        "simple-taskbar-test-02.desktop",
        "simple-taskbar-test-03.desktop",
        "simple-taskbar-test-04.desktop",
    ]);
    const tray = ext._trayOverflowController;
    state.indicator = global.testStatusIcon(tray._button.constructor, "EdgeMag tray", false);
    state.indicator.add_child(new St.Icon({icon_name: "starred-symbolic", style_class: "system-status-icon"}));
    state.indicator.menu.addAction("EdgeMag Item", () => {});
    Main.panel.addToStatusArea("appindicator-edgemag-test", state.indicator);
    state.pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    state.from = global.get_pointer();
    return true;
};
