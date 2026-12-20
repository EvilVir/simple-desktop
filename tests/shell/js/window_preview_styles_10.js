// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check the Alt-Tab icon, paddings and title states
ext => {
    const settings = ext._settings;
    const pad = n => ({top: n, right: n, bottom: n, left: n});
    const text = color => ({source: "custom", color, transparency: 0});
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {a: {name: "A", partsRevision: 4, styles: {
        "altTab-popups-normal": {padding: pad(30)},
        "altTab-cards-normal": {padding: {top: 20, right: 30, bottom: 20, left: 30}},
        "altTab-cards-hover": {padding: pad(24), background: {source: "custom", color: "rgb(16, 24, 48)", transparency: 40},
            blur: {enabled: true, radius: 12},
            shadow: {spread: 5}, glow: {spread: 4}, iconShadow: {spread: 3}, textShadow: {spread: 2}},
        "altTab-titles-normal": {text: text("rgb(255,0,0)"), padding: pad(4)},
        "altTab-titles-hover": {text: text("rgb(0,255,0)")},
        "altTab-titles-pressed": {text: text("rgb(0,0,255)")},
        "altTab-titles-attention": {text: text("rgb(255,255,0)")},
        "altTab-icons-normal": {padding: pad(8), options: {"grid-alt-tab-icon-size": 32,
            "grid-alt-tab-icon-position": "preview", "grid-alt-tab-icon-x-align": "center",
            "grid-alt-tab-icon-y-align": "end"}},
        "altTab-miniatures-normal": {padding: pad(6), radius: 16},
        "altTab-miniatures-hover": {inherit: ["padding", "radius"],
            border: {source: "custom", color: "rgb(240, 32, 96)", width: 4}},
    }}}}));
    settings.set_value("style-assignments", new imports.gi.GLib.Variant("a{ss}", Object.fromEntries([
        ["gridAltTabPopup", "popups-normal"], ["altTabItemRest", "cards-normal"],
        ["gridAltTabHighlight", "cards-hover"], ["altTabTitle", "titles-normal"],
        ["altTabTitleHover", "titles-hover"], ["altTabTitlePressed", "titles-pressed"],
        ["altTabTitleAttention", "titles-attention"], ["altTabIcon", "icons-normal"],
        ["altTabMiniature", "miniatures-normal"], ["altTabMiniatureHover", "miniatures-hover"],
    ].map(([placeId, id]) => [placeId, `user:a/altTab-${id}`]))));
    globalThis.altTabParts = null;
    const grid = ext._gridAltTabController;
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    import(extension.dir.get_child("src/windowSwitching/gridAltTabPopup.js").get_uri()).then(module => {
        const monitor = Main.layoutManager.primaryMonitor;
        const popup = new module.GridAltTabPopup(grid._getSwitcherWindows(monitor), monitor, 200,
            {forward: new Set(), backward: new Set()}, true, grid._styleSettings);
        Main.uiGroup.add_child(popup);
        popup.add_child(popup._switcherList);
        popup.visible = true;
        globalThis.altTabParts = {popup};
    }).catch(error => {
        globalThis.altTabParts = String(error);
    });
    return true;
};
