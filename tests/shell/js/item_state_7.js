// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that a focus change skips an app button destroyed outside the taskbar
async () => {
    const {GLib} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const taskbar = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj._core.taskbarController;
    const isEditor = actor => actor._taskbarApp?.get_id() === "org.gnome.TextEditor.desktop";
    const window = global.display.get_tab_list(0, null)[0];
    Main.activateWindow(window);
    await sleep(200);
    const item = taskbar._appItems().find(isEditor);
    if (!item)
        return "no editor item";
    item.destroy();
    window.minimize();
    await sleep(300);
    const tracked = taskbar._appItems().includes(item);
    window.unminimize();
    Main.activateWindow(window);
    taskbar._queueRedisplay();
    await sleep(500);
    const restored = taskbar._appItems().some(isEditor);
    return !tracked && restored || JSON.stringify({tracked, restored});
};
