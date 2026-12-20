// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check the Alt-Tab preview height and width limits
async ext => {
    const settings = ext._settings;
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {s: {name: "S", partsRevision: 2, styles: {
        "altTab-miniatures-normal": {options: {"grid-alt-tab-max-card-width": 80}},
    }}}}));
    settings.set_value("style-assignments", new imports.gi.GLib.Variant("a{ss}", {
        altTabMiniature: "user:s/altTab-miniatures-normal",
    }));
    const grid = ext._gridAltTabController;
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const module = await import(extension.dir.get_child("src/windowSwitching/gridAltTabPopup.js").get_uri());
    const monitor = Main.layoutManager.primaryMonitor;
    const popup = new module.GridAltTabPopup(grid._getSwitcherWindows(monitor), monitor, 60,
        {forward: new Set(), backward: new Set()}, true, grid._styleSettings);
    Main.uiGroup.add_child(popup);
    popup.add_child(popup._switcherList);
    const find = (actor, css) => actor.has_style_class_name?.(css) ? actor :
        actor.get_children().map(child => find(child, css)).find(Boolean);
    const preview = find(popup._switcherList.cards[0], "simple-taskbar-grid-alt-tab-preview");
    const sizes = [grid._styleSettings.get_int("grid-alt-tab-max-card-width"),
        preview.height, preview.width <= 80, preview.width > 0];
    popup.destroy();
    ext._settings.reset("style-library");
    ext._settings.reset("style-assignments");
    return JSON.stringify(sizes) === "[80,60,true,true]" || sizes;
};
