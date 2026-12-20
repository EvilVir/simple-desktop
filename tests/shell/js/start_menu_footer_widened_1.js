// SPDX-License-Identifier: GPL-2.0-or-later
// Check Start menu footer style at the widened ends of the Look sliders
ext => {
    const menu = ext._core.startButtonController._menuController.startMenu;
    menu.open();
    const settings = ext._settings;
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {wide: {name: "Wide", styles: {
        "startMenu-footer-normal": {
            background: {source: "custom", color: "rgb(24,80,100)"},
            border: {source: "custom", color: "rgb(255,190,80)", width: 15},
            radius: 70,
            padding: {top: 60, right: 62, bottom: 60, left: 62},
            shadow: {color: "rgb(0,0,0)", transparency: 0, spread: 70, size: 60, offset: 30},
        },
    }}}}));
    settings.set_value("style-assignments", new imports.gi.GLib.Variant("a{ss}", {
        startMenuFooterBar: "user:wide/startMenu-footer-normal",
    }));
    return menu.isOpen;
};
