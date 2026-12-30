// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that Acrylic grain shows over an even backdrop and stays the same between frames
ext => {
    const {St} = imports.gi;
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const state = global.testAcrylicGrain = {};
    state.backdrop = new St.Widget({x: 80, y: 80, width: 240, height: 140, style: "background-color: #183060;"});
    state.layer = new St.Widget({x: 60, y: 46, width: 120, height: 48, style: "border-radius: 12px;"});
    state.backdrop.add_child(state.layer);
    Main.layoutManager.uiGroup.add_child(state.backdrop);
    Promise.all(["src/shared/highlightEffectPaint.js", "src/shared/highlightEffects/index.js"].map(path =>
        import(extension.dir.get_child(path).get_uri()))).then(([module, effects]) => {
        state.module = module;
        state.definition = effects.highlightEffect("acrylic");
        module.syncHighlightEffect(state.layer, {definition: state.definition, options: {saturation: 40}}, {active: true});
    }).catch(error => {
        state.error = String(error);
    });
    return true;
};
