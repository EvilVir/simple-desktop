// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that Alt-Tab cards and titles take corners apart from the hover previews
async ext => {
    const settings = ext._settings;
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {r: {name: "R", partsRevision: 1, styles: {
        "windowPopups-cards-normal": {radius: 4},
        "windowPopups-titles-normal": {radius: 3},
        "altTab-cards-normal": {radius: 22},
        "altTab-titles-normal": {radius: 7},
    }}}}));
    settings.set_value("style-assignments", new imports.gi.GLib.Variant("a{ss}", {
        previewItemRest: "user:r/windowPopups-cards-normal",
        previewTitle: "user:r/windowPopups-titles-normal",
        altTabItemRest: "user:r/altTab-cards-normal",
        altTabTitle: "user:r/altTab-titles-normal",
    }));
    const grid = ext._gridAltTabController;
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const module = await import(extension.dir.get_child("src/windowSwitching/gridAltTabPopup.js").get_uri());
    const monitor = Main.layoutManager.primaryMonitor;
    const popup = new module.GridAltTabPopup(grid._getSwitcherWindows(monitor), monitor, 300,
        {forward: new Set(), backward: new Set()}, true, grid._styleSettings);
    Main.uiGroup.add_child(popup);
    popup.add_child(popup._switcherList);
    const card = popup._switcherList.cards[0];
    const corners = [card.get_theme_node().get_border_radius(0),
        card._title.get_theme_node().get_border_radius(0),
        settings.get_int("window-card-corner-radius"), settings.get_int("window-title-corner-radius")];
    popup.destroy();
    ext._settings.reset("style-library");
    ext._settings.reset("style-assignments");
    return JSON.stringify(corners) === "[22,7,4,3]" || corners;
};
