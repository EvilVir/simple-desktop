// SPDX-License-Identifier: GPL-2.0-or-later
// Check that disabling the extension disposes every settings object it made
ext => {
    const {Gio} = imports.gi;
    const proto = Gio.Settings.prototype;
    const {made, saved} = global.testSettingsMade;
    delete global.testSettingsMade;
    for (const [name, descriptor] of saved) {
        if (descriptor)
            Object.defineProperty(proto, name, descriptor);
        else
            delete proto[name];
    }
    const left = made.filter(settings => !String(settings).includes("(DISPOSED)"));
    return (made.length > 0 && left.length === 0 && !ext._settingsRegistry) ||
        JSON.stringify({made: made.length, registry: ext._settingsRegistry?.size ?? null,
            left: left.map(object => object instanceof Gio.Settings ? `${object.schema_id} ${object.path}` : String(object))});
};
