// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Dropping a highlight without a fade must leave the bar sampling the stage.
async ext => {
    const {Clutter, St} = imports.gi;
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const load = path => import(extension.dir.get_child(path).get_uri());
    const paint = await load("src/shared/highlightEffectPaint.js");
    const effects = await load("src/shared/highlightEffects/index.js");
    const acrylic = {definition: effects.highlightEffect("acrylic")};
    const cache = Clutter.OffscreenRedirect.ALWAYS;
    const bar = new St.Widget({offscreen_redirect: cache});
    const highlight = new St.Widget();
    bar.add_child(highlight);
    Main.uiGroup.add_child(bar);
    try {
        paint.syncStateEffect(bar, acrylic);
        paint.syncStateEffect(highlight, acrylic);
        paint.syncStateEffect(highlight, null);
        if (bar.offscreen_redirect & cache)
            return "The bar lost its backdrop when the highlight disappeared";
        paint.syncStateEffect(bar, null);
        return bar.offscreen_redirect === cache || "The bar did not recover its cache";
    } finally {
        bar.destroy();
    }
};
