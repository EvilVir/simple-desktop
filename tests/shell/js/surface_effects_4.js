// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that Emboss reverses its inner lighting for the pressed look
ext => {
    const {St} = imports.gi;
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const state = global.testEmboss = {};
    state.layer = new St.Widget({x: 140, y: 126, width: 120, height: 48,
        style: "background-color: #606060; border-radius: 12px;"});
    Main.layoutManager.uiGroup.add_child(state.layer);
    Promise.all(["src/shared/highlightEffectPaint.js", "src/shared/highlightEffects/index.js"].map(path =>
        import(extension.dir.get_child(path).get_uri()))).then(([paint, effects]) => {
        const definition = effects.highlightEffect("emboss");
        state.show = (inset, options = {}, radius = "12px") => {
            state.layer.set_style(`background-color: #606060; border-radius: ${radius};`);
            paint.syncHighlightEffect(state.layer,
                definition ? {definition, options: {...options, inset}} : null, {active: true});
        };
        state.show(false);
    }).catch(error => {
        state.error = String(error);
    });
    return true;
};
