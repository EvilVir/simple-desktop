// SPDX-License-Identifier: GPL-2.0-or-later
// Check Start menu footer style
ext => {
    const menu = ext._core.startButtonController._menuController.startMenu;
    menu.open();
    const settings = ext._settings;
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {footer: {name: "Footer", styles: {
        "startMenu-footer-normal": {
            background: {source: "custom", color: "rgb(24,80,100)"},
            border: {source: "custom", color: "rgb(255,190,80)", width: 3},
            radius: 16,
            padding: {top: 14, right: 24, bottom: 14, left: 24},
            text: {source: "custom", color: "rgb(255,230,110)"},
            shadow: {color: "rgb(0,0,0)", transparency: 0, spread: 12, size: 2, offset: 4},
        },
    }}}}));
    settings.set_value("style-assignments", new imports.gi.GLib.Variant("a{ss}", {
        startMenuFooterBar: "user:footer/startMenu-footer-normal",
    }));
    return menu.isOpen;
};
