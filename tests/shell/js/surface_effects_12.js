// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that Frosted ripples a straight edge stably and flattens at Distortion 0
ext => {
    const {St} = imports.gi;
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const state = global.testFrostedEdge = {};
    state.backdrop = new St.Widget({x: 80, y: 80, width: 240, height: 140, style: "background-color: #101010;"});
    state.rightHalf = new St.Widget({x: 120, y: 0, width: 120, height: 140, style: "background-color: #f0f0f0;"});
    state.layer = new St.Widget({x: 50, y: 30, width: 140, height: 80, style: "border-radius: 12px;"});
    state.backdrop.add_child(state.rightHalf);
    state.backdrop.add_child(state.layer);
    Main.layoutManager.uiGroup.add_child(state.backdrop);
    Promise.all(["src/shared/highlightEffectPaint.js", "src/shared/highlightEffects/index.js"].map(path =>
        import(extension.dir.get_child(path).get_uri()))).then(([module, effects]) => {
        state.module = module;
        state.definition = effects.highlightEffect("frosted");
        module.syncHighlightEffect(state.layer, {definition: state.definition}, {active: true});
    }).catch(error => {
        state.error = String(error);
    });
    return true;
};
