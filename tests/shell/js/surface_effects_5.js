// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that a partial redraw over the Glass backdrop is repaired once
ext => {
    const {St} = imports.gi;
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const state = global.testGlassRepair = {};
    state.backdrop = new St.Widget({x: 80, y: 80, width: 240, height: 140, style: "background-color: #303030;"});
    state.layer = new St.Widget({x: 60, y: 46, width: 120, height: 48, style: "border-radius: 12px;"});
    state.spot = new St.Widget({x: 110, y: 66, width: 10, height: 8, style: "background-color: #505050;"});
    state.backdrop.add_child(state.spot);
    state.backdrop.add_child(state.layer);
    Main.layoutManager.uiGroup.add_child(state.backdrop);
    // The effect starts on a layer that is drawn already: Clutter keeps the
    // paint volume of that frame, from before the effect grew it.
    const drawn = new Promise(resolve => {
        const paintId = global.stage.connect("after-paint", () => {
            global.stage.disconnect(paintId);
            resolve();
        });
    });
    Promise.all([drawn, ...["src/shared/highlightEffectPaint.js", "src/shared/highlightEffects/index.js"].map(path =>
        import(extension.dir.get_child(path).get_uri()))]).then(([, module, effects]) => {
        state.module = module;
        module.syncHighlightEffect(state.layer, {definition: effects.highlightEffect("liquid-glass")}, {active: true});
    }).catch(error => {
        state.error = String(error);
    });
    return true;
};
