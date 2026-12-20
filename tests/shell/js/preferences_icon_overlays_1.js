// SPDX-License-Identifier: GPL-2.0-or-later
// Check live badge offsets and overlay borders
ext => {
    const {GLib} = imports.gi;
    const settings = ext._settings;
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {overlays: {
        name: "Overlay test",
        styles: {
            "appButtons-badges-normal": {
                border: {source: "custom", color: "rgb(255,255,255)", width: 3, transparency: 50},
            },
            "appButtons-progress-normal": {options: {
                "progress-bar-track-border-width": 2, "progress-bar-track-border-transparency": 25,
                "progress-bar-fill-border-width": 3, "progress-bar-fill-border-transparency": 75,
                "progress-bar-track-border-color": "rgb(0,0,0)",
                "progress-bar-fill-border-color": "rgb(255,255,255)",
            }},
        },
    }}}));
    settings.set_string("style-app-button-sample", "progress");
    return settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
        notificationBadges: "user:overlays/appButtons-badges-normal",
        progressBars: "user:overlays/appButtons-progress-normal",
    }));
};
