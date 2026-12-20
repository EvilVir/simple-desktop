// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check the Alt-Tab icon, paddings and title states
async ext => {
    const settings = ext._settings;
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {a: {name: "A", partsRevision: 4, styles: {
        "altTab-icons-normal": {options: {"grid-alt-tab-icon-visible": false}},
    }}}}));
    settings.set_value("style-assignments", new imports.gi.GLib.Variant("a{ss}", {altTabIcon: "user:a/altTab-icons-normal"}));
    const grid = ext._gridAltTabController;
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const module = await import(extension.dir.get_child("src/windowSwitching/gridAltTabPopup.js").get_uri());
    const monitor = Main.layoutManager.primaryMonitor;
    const popup = new module.GridAltTabPopup(grid._getSwitcherWindows(monitor), monitor, 200,
        {forward: new Set(), backward: new Set()}, true, grid._styleSettings);
    const card = popup._switcherList.cards[0];
    const icon = [card._icon, card._title.get_parent().get_n_children()];
    popup.destroy();
    ext._settings.reset("style-library");
    ext._settings.reset("style-assignments");
    return JSON.stringify(icon) === "[null,1]" || JSON.stringify(icon);
};
