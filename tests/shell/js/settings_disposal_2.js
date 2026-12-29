// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that disabling the extension disposes every settings object it made
async ext => {
    const {GLib, GObject, Shell} = imports.gi;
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
    // The keys the styles set have a backend of their own, which outlives a
    // rebuild too and does not follow the destruction of an owner.
    const styleKeys = settings._styleKeys;
    const firstId = styleKeys._nextHandlerId;
    if (!await rebuild() || ext._settings !== settings)
        return "no rebuild, or one with new settings";
    const registered = ext._settingsRegistry.size;
    // The Start menu with its grids of pinned and recommended apps.
    settings.set_boolean("windows-start-menu-enabled", true);
    settings.set_string("start-menu-style", "eleven");
    const apps = Shell.AppSystem.get_default().get_installed().filter(info => info.should_show())
        .map(info => Shell.AppSystem.get_default().lookup_app(info.get_id())).filter(app => app);
    settings.set_strv("start-menu-pinned-apps", [apps[0].get_id()]);
    const usage = Shell.AppUsage.get_default();
    usage.get_most_used = () => apps;
    const menu = ext._core.startButtonController._menuController.ensureStartMenu();
    menu.open();
    menu.close(false);
    delete usage.get_most_used;
    const grids = menu._pinnedViewController.view.get_children()
        .filter(child => /start-(app|recommended)-grid/.test(child.get_style_class_name?.() ?? "")).length;
    if (grids !== 2)
        return `${grids} grids in the Start menu, not 2`;
    const built = handlers.splice(0);
    const nextId = styleKeys._nextHandlerId;
    if (!await rebuild())
        return "no second rebuild";
    // The second rebuild took back every handler of the first and every
    // settings object the first made.
    const left = built.filter(({settings: object, id}) => !String(object).includes("(DISPOSED)") &&
        GObject.signal_handler_is_connected(object, id));
    const styleLeft = [...styleKeys._handlers].filter(([id]) => id >= firstId && id < nextId)
        .map(([, {signal}]) => signal);
    return (built.length > 100 && nextId - firstId > 100 && left.length === 0 && styleLeft.length === 0 && ext._settingsRegistry.size === registered) ||
        JSON.stringify({built: built.length, registered, now: ext._settingsRegistry.size,
            styleBuilt: nextId - firstId, styleLeft,
            left: left.slice(0, 5).map(({signal, stack}) => `${signal} ${stack}`)});
};
