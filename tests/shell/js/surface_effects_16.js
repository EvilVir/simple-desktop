// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that Mica shows the wallpaper behind it, blurred by its Wallpaper blur
ext => {
    const {GdkPixbuf, Gio, GLib, St} = imports.gi;
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const state = global.testMicaBlur = {};
    // Black and white stripes 32 px wide, over the whole monitor.
    const [width, height] = [1280, 720];
    const row = new Uint8Array(width * 3);
    for (let x = 0; x < width; x++)
        row.fill(Math.floor(x / 32) % 2 ? 255 : 0, x * 3, x * 3 + 3);
    const pixels = new Uint8Array(width * 3 * height);
    for (let y = 0; y < height; y++)
        pixels.set(row, y * width * 3);
    state.path = GLib.build_filenamev([GLib.get_home_dir(), "mica-stripes.png"]);
    GdkPixbuf.Pixbuf.new_from_bytes(new GLib.Bytes(pixels), GdkPixbuf.Colorspace.RGB, false, 8, width, height,
        width * 3).savev(state.path, "png", [], []);
    const background = state.backgroundSettings = new Gio.Settings({schema_id: "org.gnome.desktop.background"});
    state.background = ["picture-uri", "picture-uri-dark", "picture-options"]
        .map(key => [key, background.get_value(key)]);
    const uri = Gio.File.new_for_path(state.path).get_uri();
    background.set_string("picture-uri", uri);
    background.set_string("picture-uri-dark", uri);
    background.set_string("picture-options", "stretched");
    // The layer is at 140,126, 240 by 100, on a red cover.
    state.cover = new St.Widget({x: 80, y: 80, width: 400, height: 240, style: "background-color: rgb(255,0,0);"});
    state.layer = new St.Widget({x: 60, y: 46, width: 240, height: 100, style: "border-radius: 12px;"});
    state.cover.add_child(state.layer);
    Main.layoutManager.uiGroup.add_child(state.cover);
    Promise.all(["src/shared/highlightEffectPaint.js", "src/shared/highlightEffects/index.js",
        "src/shared/highlightEffectSources.js"].map(path => import(extension.dir.get_child(path).get_uri())))
        .then(([module, effects, sources]) => {
            state.module = module;
            state.sources = sources;
            state.definition = effects.highlightEffect("mica");
            state.show = (options, tint = null) => module.syncHighlightEffect(state.layer,
                options && {definition: state.definition, options, tint}, {active: true});
            // Another state, which fades in.
            state.turn = (id, tint = null) => {
                module.syncHighlightEffect(state.layer, {definition: effects.highlightEffect(id), options: {}, tint},
                    {active: true, fade: true});
                return module.highlightEffectOn(state.layer);
            };
            state.tint = color => ({mode: "multiply", angle: 90, midpoint: 50, start: {color}, end: {color}});
        }).catch(error => {
            state.error = String(error);
        });
    return true;
};
