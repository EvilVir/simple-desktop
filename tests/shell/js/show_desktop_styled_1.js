// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that a styled Show desktop button draws no theme line or background,
// keeps the room of the line and the gap of the stylesheet while its style
// sets no margin (a switch moves nothing beside it), and takes the margin
// its style sets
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
    const sides = [0, 1, 2, 3];
    const line = Math.max(...sides.map(side => node.get_border_width(side)));
    const lineAlpha = Math.max(...sides.filter(side => node.get_border_width(side) > 0).map(side => node.get_border_color(side).alpha));
    const gap = Math.max(...sides.map(side => node.get_margin(side)));
    const width = button.width;
    button.checked = true;
    await sleep(500);
    const shown = button.get_theme_node().get_background_color().alpha;
    button.checked = false;
    // A margin of its style replaces the gap.
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {sd: {name: "SD", styles: {
        "otherButtons-showDesktop-normal": {options: {"show-desktop-button-width": 16},
            padding: {top: 0, right: 4, bottom: 0, left: 4}, margin: {top: 0, right: 0, bottom: 0, left: 2}},
    }}}}));
    await sleep(800);
    const margined = Math.max(...sides.map(side => button.get_theme_node().get_margin(side)));
    settings.reset("style-library");
    settings.reset("style-assignments");
    settings.reset("show-desktop-button-visible");
    settings.set_boolean("panel-autohide-enabled", autohide);
    await sleep(300);
    return (line === 1 && lineAlpha === 0 && gap === 5 && margined === 2 && width === 25 && shown === 0) ||
        JSON.stringify({line, lineAlpha, gap, margined, width, shown});
};
