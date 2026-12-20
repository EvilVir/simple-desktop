// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check all Alt-Tab title alignments against the title box
async () => {
    const {GLib} = imports.gi;
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const ext = extension.stateObj;
    const {GridAltTabPopup} = await import(extension.dir.get_child("src/windowSwitching/gridAltTabPopup.js").get_uri());
    const grid = ext._gridAltTabController;
    const monitor = Main.layoutManager.primaryMonitor;
    const settings = ext._settings;
    const library = settings.get_string("style-library");
    const assignments = settings.get_value("style-assignments");
    const popup = new GridAltTabPopup(grid._getSwitcherWindows(monitor), monitor, 200,
        {forward: new Set(), backward: new Set()}, true, grid._styleSettings);
    Main.uiGroup.add_child(popup);
    popup.add_child(popup._switcherList);
    popup.visible = true;
    try {
        const card = popup._switcherList.cards[0];
        card._title.text = "Hi";
        const results = [];
        for (const [textHalign, textValign, fraction] of [
            ["left", "top", 0], ["center", "center", 0.5], ["right", "bottom", 1],
        ]) {
            settings.set_string("style-library", JSON.stringify({version: 2, sets: {a: {name: "A", styles: {
                "altTab-titles-normal": {textHalign, textValign},
            }}}}));
            settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
                altTabTitle: "user:a/altTab-titles-normal",
            }));
            await new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, 120, () => {
                resolve();
                return GLib.SOURCE_REMOVE;
            }));
            const label = card._title.get_allocation_box();
            const box = card._title.get_parent();
            const free = [box.width - label.get_width(), box.height - label.get_height()];
            results.push([label.x1, label.y1, ...free]);
            if (free.some(size => size <= 1) || [label.x1, label.y1].some((offset, axis) =>
                Math.abs(offset - free[axis] * fraction) > 1))
                return JSON.stringify(results);
        }
        return true;
    } finally {
        popup.destroy();
        settings.set_string("style-library", library);
        settings.set_value("style-assignments", assignments);
    }
};
