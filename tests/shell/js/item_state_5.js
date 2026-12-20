// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that a stored hover or focus highlight strength no longer scales the highlight
async () => {
    const {GLib} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const settings = ext._settings.mainSettings;
    const item = ext._core.taskbarController.getOrderedApplicationItems()
        .find(actor => actor.mapped && !actor._taskbarFocused);
    if (!item)
        return "no unfocused app button";
    const look = async strength => {
        settings.set_int("classic-highlight-appicon-hover-opacity", strength);
        item.set_hover(true);
        await sleep(200);
        const shown = [item._taskbarHighlight.opacity,
            /background-gradient-start/.test(item._taskbarHighlight.get_style() ?? "")];
        item.set_hover(false);
        await sleep(100);
        return shown;
    };
    const hovered = [await look(50), await look(300)];
    settings.reset("classic-highlight-appicon-hover-opacity");
    const window = global.display.get_tab_list(0, null)[0];
    if (!window)
        return "no window to focus";
    Main.activateWindow(window);
    await sleep(300);
    const focused = ext._core.taskbarController.getOrderedApplicationItems()
        .find(actor => actor.mapped && actor._taskbarFocused);
    if (!focused)
        return "no focused app button";
    const focusLook = async strength => {
        settings.set_int("glass-focus-highlight-opacity", strength);
        ext._core.taskbarController._appearanceController.syncHighlight(focused);
        await sleep(100);
        return [focused._taskbarHighlight.opacity,
            /background-gradient-start/.test(focused._taskbarHighlight.get_style() ?? "")];
    };
    const focus = [await focusLook(50), await focusLook(300)];
    settings.reset("glass-focus-highlight-opacity");
    const result = JSON.stringify({hovered, focus});
    return result === JSON.stringify({hovered: [[255, false], [255, false]],
        focus: [[255, false], [255, false]]}) || result;
};
