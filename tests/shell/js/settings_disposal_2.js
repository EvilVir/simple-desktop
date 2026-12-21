// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that disabling the extension disposes every settings object it made
async ext => {
    const {GLib} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    // A style set is written through settings objects made for that write.
    const styles = await import(extension.dir.get_child("src/shared/styles.js").get_uri());
    const ref = styles.builtinSetRef("darkAcrylic");
    styles.applySet(ext._settings, ref, styles.librarySet(styles.parseLibrary(ext._settings.get_string("style-library")), ref));
    // A rebuild disables and enables the extension within Shell.
    const before = ext._settings;
    ext._queueRebuild();
    for (let wait = 0; wait < 60 && (ext._settings === before || !ext._primaryPanelController); wait++)
        await sleep(50);
    return (ext._settings !== before && Boolean(ext._primaryPanelController)) || "no rebuild";
};
