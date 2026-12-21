// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check per-state icon sizes: a set with Normal 20 and Hover 28. Pressed has
// no style of its own, so it draws Hover's; Active has a style of its own
// that lists the icon size among the fields it inherits (from Pressed).
ext => {
    const {GLib} = imports.gi;
    const {styles, plain, app} = global.testIconSizes;
    const all = styles.INHERIT_FIELDS;
    const set = styles.normalizeSet({name: "Icons", partsRevision: styles.SET_PARTS_REVISION, styles: {
        "otherButtons-buttons-normal": {iconSize: 20},
        "otherButtons-buttons-hover": {iconSize: 28, inherit: all.filter(field => field !== "iconSize")},
        "otherButtons-buttons-active": {radius: 3, inherit: all.filter(field => field !== "radius")},
    }});
    ext._settings.set_string("style-library", JSON.stringify({version: 2, sets: {icons: set}}));
    ext._settings.set_value("style-assignments",
        new GLib.Variant("a{ss}", styles.setAssignments("user:icons", set)));
    global.testIconSizes.rest = {panel: Main.panel.height, plain: null, app: null};
    return Boolean(plain && app);
};
