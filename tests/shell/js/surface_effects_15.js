// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that a wide Glass refraction band bends what is behind across the band
ext => {
    const {St} = imports.gi;
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const state = global.testGlassBand = {};
    // White stripes of uneven widths on black, so a shift of the backdrop
    // has one answer; narrow ones, so an edge shows close to where it is
    // measured.
    state.backdrop = new St.Widget({x: 40, y: 60, width: 520, height: 300, style: "background-color: #000000;"});
    const widths = [3, 5, 4, 6, 5, 3, 6, 4, 3, 6, 5, 4, 6, 3, 4, 5];
    for (let x = 0, i = 0; x < 520; x += widths[i % widths.length] + widths[(i + 5) % widths.length], i++) {
        state.backdrop.add_child(new St.Widget({x, y: 0, width: widths[i % widths.length], height: 300,
            style: "background-color: #ffffff;"}));
    }
    // A surface as large as a folder popup: the band of 96 px is far less
    // than half its smaller side.
    state.layer = new St.Widget({x: 60, y: 40, width: 400, height: 220, style: "border-radius: 12px;"});
    state.backdrop.add_child(state.layer);
    // Behind the smaller surface, from its left and top edge inward: a red
    // stripe at 23 to 26 px and a blue one at 26 to 30.
    const board = new St.Widget({x: 560, y: 0, width: 300, height: 220, style: "background-color: #000000;"});
    for (const [color, start, size] of [["#0000ff", 26, 4], ["#ff0000", 23, 3]]) {
        board.add_child(new St.Widget({x: 40 + start, y: 40 + start, width: 220 - start, height: size,
            style: `background-color: ${color};`}));
        board.add_child(new St.Widget({x: 40 + start, y: 40 + start, width: size, height: 140 - start,
            style: `background-color: ${color};`}));
    }
    state.mirror = new St.Widget({x: 40, y: 40, width: 220, height: 140, style: "border-radius: 12px;"});
    board.add_child(state.mirror);
    state.backdrop.add_child(board);
    Main.layoutManager.uiGroup.add_child(state.backdrop);
    Promise.all(["src/shared/highlightEffectPaint.js", "src/shared/highlightEffects/index.js"].map(path =>
        import(extension.dir.get_child(path).get_uri()))).then(([module, effects]) => {
        state.module = module;
        module.syncHighlightEffect(state.layer, {definition: effects.highlightEffect("liquid-glass"),
            options: {refractionWidth: 96, chromaticAberration: 0}}, {active: true});
        module.syncHighlightEffect(state.mirror, {definition: effects.highlightEffect("liquid-glass"),
            options: {chromaticAberration: 0}}, {active: true});
    }).catch(error => {
        state.error = String(error);
    });
    return true;
};
