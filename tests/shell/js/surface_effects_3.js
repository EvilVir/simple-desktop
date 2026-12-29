// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that Glass chromatic aberration splits only the colours of a pattern behind it
ext => {
    const {St} = imports.gi;
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const state = global.testGlassChroma = {};
    state.backdrop = new St.Widget({x: 80, y: 80, width: 240, height: 140, style: "background-color: #303030;"});
    state.layer = new St.Widget({x: 60, y: 46, width: 120, height: 48, style: "border-radius: 12px;"});
    // White lines along the edges behind the right half of the layer only.
    for (let y = 46; y < 94; y += 6) {
        state.backdrop.add_child(new St.Widget({x: 130, y, width: 40, height: 3,
            style: "background-color: #ffffff;"}));
    }
    state.backdrop.add_child(state.layer);
    Main.layoutManager.uiGroup.add_child(state.backdrop);
    Promise.all(["src/shared/highlightEffectPaint.js", "src/shared/highlightEffects/index.js"].map(path =>
        import(extension.dir.get_child(path).get_uri()))).then(([module, effects]) => {
        state.module = module;
        state.definition = effects.highlightEffect("liquid-glass");
        module.syncHighlightEffect(state.layer, {definition: state.definition}, {active: true});
    }).catch(error => {
        state.error = String(error);
    });
    return true;
};
