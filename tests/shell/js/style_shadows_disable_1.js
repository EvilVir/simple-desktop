// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that disabling takes back style shadows from shell actors
ext => {
    const fx = {color: "rgb(255,0,0)", transparency: 0, size: 6, offset: 2};
    const settings = ext._settings;
    const text = {source: "theme", transparency: 60};
    global.originalPanelRedirect = Main.panel.offscreen_redirect;
    settings.set_boolean("taskbar-floating", true);
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {fx: {name: "FX", styles: {
        "taskbar-bar-normal": {shadow: fx, text},
        "tooltips-tooltips-normal": {shadow: fx, glow: fx, textShadow: fx},
        "otherButtons-buttons-normal": {textShadow: fx, iconShadow: fx},
        "otherButtons-buttons-hover": {shadow: fx},
    }}}}));
    settings.set_value("style-assignments", new imports.gi.GLib.Variant("a{ss}", {
        taskbar: "user:fx/taskbar-bar-normal",
        tooltipPopup: "user:fx/tooltips-tooltips-normal",
        menuButtonRest: "user:fx/otherButtons-buttons-normal",
        plainButtonRest: "user:fx/otherButtons-buttons-normal",
        menuButtonHover: "user:fx/otherButtons-buttons-hover",
        plainButtonHover: "user:fx/otherButtons-buttons-hover",
    }));
    return true;
};
