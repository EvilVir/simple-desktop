// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that Iridescent shifts its rainbow hues with the pointer
ext => {
    const {St} = imports.gi;
    const settings = ext._settings;
    const state = global.testEffects;
    state.editor.set_hover(false);
    const tray = ext._trayOverflowController;
    state.indicator = global.testStatusIcon(tray._button.constructor, "Effect tray indicator", true);
    state.indicator.add_child(new St.Icon({icon_name: "starred-symbolic", style_class: "system-status-icon"}));
    Main.panel.addToStatusArea("appindicator-effect-test", state.indicator);
    settings.set_boolean("tray-overflow-enabled", true);
    state.menu = ext._core.startButtonController._menuController.startMenu;
    state.menu.open();
    const grid = ext._gridAltTabController;
    const monitor = Main.layoutManager.primaryMonitor;
    state.popup = new state.altTab.GridAltTabPopup(grid._getSwitcherWindows(monitor), monitor, 200,
        {forward: new Set(), backward: new Set()}, true, grid._styleSettings);
    // The open Start menu keeps the Start button in its open state, so it
    // is checked with the previews.
    state.names = ["app", "panel", "altTab"];
    // The tray items and Start menu items draw no effect.
    state.without = ["tray", "startItem"];
    return true;
};
