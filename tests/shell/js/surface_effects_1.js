// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that Glass draws its material under the highlights of the bar in use
ext => {
    const {St} = imports.gi;
    const settings = ext._settings;
    const tray = ext._trayOverflowController;
    const indicator = global.testStatusIcon(tray._button.constructor, "Glass tray indicator", true);
    indicator.add_child(new St.Icon({icon_name: "starred-symbolic", style_class: "system-status-icon"}));
    Main.panel.addToStatusArea("appindicator-glass-test", indicator);
    settings.set_boolean("tray-overflow-enabled", true);
    global.surfaceEffect(settings, "liquid-glass");
    const find = (actor, test) => test(actor) ? actor :
        actor.get_children().map(child => find(child, test)).find(Boolean) ?? null;
    const state = global.testGlassAll = {indicator, find};
    state.editor = ext._core.taskbarController.getOrderedApplicationItems()
        .find(actor => actor.mapped && actor._taskbarApp?.get_id() === "org.gnome.TextEditor.desktop");
    state.names = ["panel", "altTab"];
    state.without = ["tray", "start"];
    const menu = ext._core.startButtonController._menuController.startMenu;
    menu.open();
    state.menu = menu;
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    import(extension.dir.get_child("src/windowSwitching/gridAltTabPopup.js").get_uri()).then(module => {
        const grid = ext._gridAltTabController;
        const monitor = Main.layoutManager.primaryMonitor;
        state.popup = new module.GridAltTabPopup(grid._getSwitcherWindows(monitor), monitor, 200,
            {forward: new Set(), backward: new Set()}, true, grid._styleSettings);
        // Owned by the controller like a popup it opens, so the disable closes it.
        grid._popup = state.popup;
        state.popup.connect("destroy", () => {
            state.popup = null;
        });
    }).catch(error => {
        state.error = String(error);
    });
    return true;
};
