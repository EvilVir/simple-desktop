// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that a styled Show desktop button draws no theme line, gap or background
async () => {
    const {GLib} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const settings = ext._settings;
    const autohide = settings.get_boolean("panel-autohide-enabled");
    settings.set_boolean("panel-autohide-enabled", false);
    settings.set_boolean("show-desktop-button-visible", true);
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {sd: {name: "SD", styles: {
        "otherButtons-showDesktop-normal": {options: {"show-desktop-button-width": 16},
            padding: {top: 0, right: 4, bottom: 0, left: 4}},
    }}}}));
    settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
        showDesktop: "user:sd/otherButtons-showDesktop-normal",
        showDesktopRest: "user:sd/otherButtons-showDesktop-normal",
    }));
    await sleep(800);
    const find = actor => actor.has_style_class_name?.("simple-taskbar-show-desktop") ? actor
        : actor.get_children().map(find).find(Boolean) ?? null;
    const button = find(Main.layoutManager.uiGroup);
    const node = button.get_theme_node();
    const line = Math.max(...[0, 1, 2, 3].map(side => node.get_border_width(side)));
    const gap = Math.max(...[0, 1, 2, 3].map(side => node.get_margin(side)));
    const width = button.width;
    button.checked = true;
    await sleep(500);
    const shown = button.get_theme_node().get_background_color().alpha;
    button.checked = false;
    settings.reset("style-library");
    settings.reset("style-assignments");
    settings.reset("show-desktop-button-visible");
    settings.set_boolean("panel-autohide-enabled", autohide);
    await sleep(300);
    return (line === 0 && gap === 0 && width === 24 && shown === 0) || JSON.stringify({line, gap, width, shown});
};
