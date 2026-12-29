// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that disabling the extension disposes every settings object it made
ext => {
    const {Gio, GObject} = imports.gi;
    const proto = Gio.Settings.prototype;
    const EXTENSION = "/extensions/simple-taskbar@sultech/";
    // Shell redisplays its Apps grid on its own: deferred work, a change of
    // the favourites or of the parental filter. With pinned apps in the grid
    // (the Acrylic sets) the extension wraps _loadApps, which makes a folder
    // icon anew for each empty folder (with the settings of the folder and
    // of its swipe tracker) and leaves it to the collector, so these Shell
    // objects are made with the extension on the stack. An object Shell's
    // code makes in a redisplay Shell started is Shell's; every other object
    // made with the extension on the stack is the extension's, also in a
    // redisplay the extension starts.
    const appDisplay = Main.overview._overview.controls._appDisplay;
    const savedRedisplay = Object.getOwnPropertyDescriptor(appDisplay, "_redisplay");
    const redisplay = appDisplay._redisplay;
    let shellRedisplays = 0;
    appDisplay._redisplay = function (...args) {
        const fromShell = new Error().stack.includes(EXTENSION) ? 0 : 1;
        shellRedisplays += fromShell;
        try {
            return redisplay.apply(this, args);
        } finally {
            shellRedisplays -= fromShell;
        }
    };
    // Frame 0 is this function, 1 the hook below and 2 the code that made
    // the object.
    const fromExtension = () => {
        const stack = new Error().stack;
        if (!stack.includes(EXTENSION))
            return false;
        const maker = stack.split(String.fromCharCode(10))[2] ?? "";
        return !(shellRedisplays > 0 && maker.includes("@resource:///org/gnome/shell/"));
    };
    const made = [];
    const saved = ["_init", "get_child", "delay"].map(name => [name, Object.getOwnPropertyDescriptor(proto, name)]);
    const init = proto._init;
    const getChild = proto.get_child;
    proto._init = function (...args) {
        const result = init.apply(this, args);
        if (fromExtension())
            made.push(this);
        return result;
    };
    proto.get_child = function (...args) {
        const child = getChild.apply(this, args);
        if (fromExtension())
            made.push(child);
        return child;
    };
    // A settings object in delay mode watches the backend through a
    // delayed backend of its own.
    const delay = proto.delay;
    proto.delay = function (...args) {
        const result = delay.apply(this, args);
        if (fromExtension())
            made.push(this.backend);
        return result;
    };
    // The settings outlive a rebuild, so each handler has to be disconnected
    // by its owner. connectObject too connects through this prototype.
    const handlers = [];
    const {connect} = GObject.Object.prototype;
    GObject.Object.prototype.connect = function (signal, ...args) {
        const id = connect.call(this, signal, ...args);
        if (this instanceof Gio.Settings && fromExtension())
            handlers.push({settings: this, id, signal, stack: new Error().stack});
        return id;
    };
    global.testSettingsMade = {made, saved, appDisplay, savedRedisplay, handlers, connect};
    return true;
};
