// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that Glass draws its material under the highlights of the bar in use
async ext => {
    const {St} = imports.gi;
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const [module, effects] = await Promise.all(["src/shared/highlightEffectPaint.js",
        "src/shared/highlightEffects/index.js"].map(path => import(extension.dir.get_child(path).get_uri())));
    const layer = new St.Widget();
    const copy = new St.Widget();
    const definition = effects.highlightEffect("liquid-glass");
    module.syncHighlightEffect(layer, {definition, options: {refractionWidth: 28}}, {blurRadius: 4});
    module.mirrorHighlightEffect(layer, copy);
    module.syncHighlightEffect(layer, {definition, options: {refractionWidth: 60, chromaticAberration: 20}},
        {blurRadius: 8});
    const effect = copy.get_effect("simple-taskbar-glass-material");
    const result = JSON.stringify([effect?.options.refractionWidth, effect?._blurRadius,
        effect?.options.chromaticAberration]);
    module.syncHighlightEffect(copy, null);
    module.syncHighlightEffect(layer, null);
    layer.destroy();
    copy.destroy();
    return result === "[60,8,20]" || result;
};
