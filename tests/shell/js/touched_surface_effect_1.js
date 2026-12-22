// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that a bar a window touches draws the surface effect of its Window touching state
async ext => {
    const settings = ext._settings;
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const [styles, paint] = await Promise.all(["src/shared/styles.js", "src/shared/highlightEffectPaint.js"]
        .map(path => import(extension.dir.get_child(path).get_uri())));
    const state = global.touchedEffect = {};
    const background = {source: "custom", color: "rgb(40,60,110)", transparency: 30};
    const effect = id => ({id, options: {}});
    // touched: "own" (Iridescent, every other field taken from Normal),
    // "inherited" (a look of its own that takes the effect of Normal) or
    // "none" (no style: the bar does not follow the windows).
    state.apply = touched => {
        const raw = {};
        for (const bar of ["taskbar", "dock"]) {
            raw[`${bar}-bar-normal`] = {background, highlightEffect: effect("aurora")};
            if (touched === "own") {
                raw[`${bar}-bar-touched`] = {highlightEffect: effect("iridescent"),
                    inherit: styles.INHERIT_FIELDS.filter(field => field !== "highlightEffect")};
            } else if (touched === "inherited") {
                raw[`${bar}-bar-touched`] = {background: {...background, color: "rgb(110,40,60)"},
                    inherit: ["highlightEffect"]};
            }
        }
        const set = styles.normalizeSet({name: "Touched", partsRevision: styles.SET_PARTS_REVISION, styles: raw});
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {touched: set}}));
        settings.set_value("style-assignments",
            new imports.gi.GLib.Variant("a{ss}", styles.setAssignments("user:touched", set)));
        return true;
    };
    state.window = () => global.display.get_tab_list(0, null)[0];
    state.actor = bar => bar === "dock" ? ext._dockPanelManager._panels[0]?.actor : Main.panel;
    const isMaterial = effect => /^simple-taskbar-.*-material$/.test(effect.get_name() ?? "");
    // The effect a bar draws (its id, null for none) and how many material
    // effects it holds.
    state.drawn = bar => {
        const actor = state.actor(bar);
        if (!actor)
            return "no bar";
        return JSON.stringify([paint.highlightEffectOn(actor)?.definition.id ?? null,
            actor.get_effects().filter(isMaterial).length]);
    };
    // The dock stays shown over a maximized window, for the screenshots.
    settings.set_boolean("dock-dodge-windows-enabled", false);
    return true;
}
