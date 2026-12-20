// SPDX-License-Identifier: GPL-2.0-or-later
// Check that disabling the extension disposes every settings object it made
ext => {
    const {Gio} = imports.gi;
    const proto = Gio.Settings.prototype;
    const fromExtension = () => new Error().stack.includes("/extensions/simple-taskbar@sultech/");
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
    global.testSettingsMade = {made, saved};
    return true;
};
