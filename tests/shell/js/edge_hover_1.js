// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that bar items take hover and clicks from the screen edge
ext => {
    const {Clutter, Gio, GLib, St} = imports.gi;
    const settings = ext._settings;
    const desktop = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
    const state = global.testEdge = {hotCorners: desktop.get_boolean("enable-hot-corners"),
        favorites: global.settings.get_strv("favorite-apps")};
    desktop.set_boolean("enable-hot-corners", false);
    global.settings.set_strv("favorite-apps", ["org.gnome.Calculator.desktop"]);
    settings.set_boolean("panel-autohide-enabled", false);
    settings.set_boolean("tray-overflow-enabled", false);
    const pad = {top: 8, right: 8, bottom: 8, left: 8};
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {edge: {name: "Edge", partsRevision: 6,
        styles: {"taskbar-bar-normal": {padding: pad}}}}}));
    settings.set_value("style-assignments", new GLib.Variant("a{ss}", {taskbar: "user:edge/taskbar-bar-normal"}));
    const tray = ext._trayOverflowController;
    state.indicator = global.testStatusIcon(tray._button.constructor, "Edge tray indicator", true);
    state.indicator.add_child(new St.Icon({icon_name: "starred-symbolic", style_class: "system-status-icon"}));
    Main.panel.addToStatusArea("appindicator-edge-test", state.indicator);
    state.pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    state.from = global.get_pointer();
    // Every corner Show desktop rounds while the bar moves and is rebuilt,
    // with a value that is not a number: the corner then drew at NaN.
    const proto = Object.getPrototypeOf(ext._showDesktopButtonController);
    state.cornerProto = proto;
    state.corner = proto._corner;
    state.badCorners = [];
    proto._corner = function () {
        const corner = state.corner.call(this);
        if (corner && ![corner.radius, corner.border, corner.thickness].every(Number.isFinite))
            state.badCorners.push(`${corner.edge} radius ${corner.radius} border ${corner.border} thickness ${corner.thickness}`);
        return corner;
    };
    return true;
};
