// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that each state of an app button draws its own surface effect
async () => {
    const {GLib} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const settings = ext._settings;
    const window = global.display.get_tab_list(0, null)[0];
    if (!window)
        return "no window to focus";
    Main.activateWindow(window);
    let item = null;
    for (let wait = 0; wait < 20 && !item; wait++) {
        await sleep(100);
        item = ext._core.taskbarController.getOrderedApplicationItems()
            .find(actor => actor.mapped && actor._taskbarFocused);
    }
    if (!item)
        return "no focused app button";
    const strength = () => item._taskbarHighlight.get_effect("simple-taskbar-glass-material")?.strength ?? 0;
    const look = async state => {
        global.surfaceEffect(settings, "liquid-glass", [state]);
        await sleep(500);
        const focused = strength();
        item.set_hover(true);
        await sleep(500);
        const hovered = strength();
        item.set_hover(false);
        return [focused, hovered];
    };
    const result = {hover: await look("appButtons-buttons-hover"), active: await look("appButtons-buttons-active")};
    for (const key of ["style-library", "style-assignments"])
        settings.reset(key);
    return JSON.stringify(result) === JSON.stringify({hover: [0, 1], active: [1, 0]}) || JSON.stringify(result);
};
