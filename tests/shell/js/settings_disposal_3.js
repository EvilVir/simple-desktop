// SPDX-License-Identifier: GPL-2.0-or-later
// Check that disabling the extension disposes every settings object it made
ext => {
    const {Gio, GObject} = imports.gi;
    const proto = Gio.Settings.prototype;
    const {made, saved, appDisplay, savedRedisplay, connect} = global.testSettingsMade;
    GObject.Object.prototype.connect = connect;
    delete global.testSettingsMade;
    for (const [object, name, descriptor] of [...saved.map(([name, descriptor]) => [proto, name, descriptor]),
        [appDisplay, "_redisplay", savedRedisplay]]) {
        if (descriptor)
            Object.defineProperty(object, name, descriptor);
        else
            delete object[name];
    }
    const left = made.filter(settings => !String(settings).includes("(DISPOSED)"));
    return (made.length > 0 && left.length === 0 && !ext._settingsRegistry) ||
        JSON.stringify({made: made.length, registry: ext._settingsRegistry?.size ?? null,
            left: left.map(object => object instanceof Gio.Settings ? `${object.schema_id} ${object.path}` : String(object))});
};
