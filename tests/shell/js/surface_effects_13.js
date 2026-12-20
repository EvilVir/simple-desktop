// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that Mica tints the highlight from the desktop wallpaper over a covering window
ext => {
    const {Gio, St} = imports.gi;
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const state = global.testMica = {};
    const background = state.backgroundSettings = new Gio.Settings({schema_id: "org.gnome.desktop.background"});
    state.background = ["picture-uri", "picture-uri-dark", "primary-color", "color-shading-type", "picture-options"]
        .map(key => [key, background.get_value(key)]);
    background.set_string("picture-uri", "");
    background.set_string("picture-uri-dark", "");
    background.set_string("primary-color", "#1a66cc");
    background.set_string("color-shading-type", "solid");
    background.set_string("picture-options", "none");
    state.cover = new St.Widget({x: 80, y: 80, width: 240, height: 140, style: "background-color: rgb(255,0,0);"});
    state.layer = new St.Widget({x: 60, y: 46, width: 120, height: 48, style: "border-radius: 12px;"});
    state.cover.add_child(state.layer);
    Main.layoutManager.uiGroup.add_child(state.cover);
    Promise.all(["src/shared/highlightEffectPaint.js", "src/shared/highlightEffects/index.js"].map(path =>
        import(extension.dir.get_child(path).get_uri()))).then(([module, effects]) => {
        state.module = module;
        state.definition = effects.highlightEffect("mica");
        module.syncHighlightEffect(state.layer, {definition: state.definition}, {active: true});
    }).catch(error => {
        state.error = String(error);
    });
    return true;
};
