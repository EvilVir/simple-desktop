// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that disabling the extension disposes every settings object it made
async ext => {
    const {GLib, GObject} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    // A style set is written through settings objects made for that write.
    const styles = await import(extension.dir.get_child("src/shared/styles.js").get_uri());
    const ref = styles.builtinSetRef("darkAcrylic");
    styles.applySet(ext._settings, ref, styles.librarySet(styles.parseLibrary(ext._settings.get_string("style-library")), ref));
    // A rebuild builds everything but the settings anew.
    const settings = ext._settings;
    const rebuild = async () => {
        const before = ext._primaryPanelController;
        ext._queueRebuild();
        for (let wait = 0; wait < 60 && (ext._primaryPanelController ?? before) === before; wait++)
            await sleep(50);
        return Boolean(ext._primaryPanelController) && ext._primaryPanelController !== before;
    };
    const {handlers} = global.testSettingsMade;
    handlers.length = 0;
    if (!await rebuild() || ext._settings !== settings)
        return "no rebuild, or one with new settings";
    const built = handlers.splice(0);
    const registered = ext._settingsRegistry.size;
    if (!await rebuild())
        return "no second rebuild";
    // The second rebuild took back every handler of the first and every
    // settings object the first made.
    const left = built.filter(({settings: object, id}) => !String(object).includes("(DISPOSED)") &&
        GObject.signal_handler_is_connected(object, id));
    return (built.length > 100 && left.length === 0 && ext._settingsRegistry.size === registered) ||
        JSON.stringify({built: built.length, registered, now: ext._settingsRegistry.size,
            left: left.slice(0, 5).map(({signal, stack}) => `${signal} ${stack}`)});
};
