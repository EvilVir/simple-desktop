// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check the pointer, clock and wallpaper a Hover and Focus Effect can ask for
ext => {
    const {Clutter, Gio, GLib, St} = imports.gi;
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const state = global.testEffectSources = {};
    const interfaceSettings = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
    state.hotCorners = interfaceSettings.get_boolean("enable-hot-corners");
    interfaceSettings.set_boolean("enable-hot-corners", false);
    const background = state.backgroundSettings = new Gio.Settings({schema_id: "org.gnome.desktop.background"});
    state.background = ["picture-uri", "picture-uri-dark", "primary-color", "color-shading-type", "picture-options"]
        .map(key => [key, background.get_value(key)]);
    background.set_string("picture-uri", "");
    background.set_string("picture-uri-dark", "");
    background.set_string("primary-color", "#336699");
    background.set_string("color-shading-type", "solid");
    background.set_string("picture-options", "none");
    state.pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    state.move = (x, y) => state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
    state.move(600, 360);
    state.cover = new St.Widget({x: 0, y: 0, width: 640, height: 400, style: "background-color: rgb(255,0,0);"});
    state.layer = new St.Widget({x: 200, y: 150, width: 160, height: 80});
    state.cover.add_child(state.layer);
    Main.layoutManager.uiGroup.add_child(state.cover);
    Promise.all(["src/shared/highlightEffectPaint.js", "src/shared/highlightEffectSources.js"].map(path =>
        import(extension.dir.get_child(path).get_uri()))).then(([paint, sources]) => {
        state.paint = paint;
        state.sources = sources;
        // White within 6 px of the pointer, the wallpaper elsewhere.
        state.definition = {id: "test-sources", name: "test-sources", title: "", options: [],
            needs: {pointer: {reach: 40}, clock: true, wallpaper: true},
            material: `
                vec2 point = cogl_tex_coord0_in.st * effect_size;
                float spot = 1.0 - step(6.0, length(point - effect_pointer));
                vec3 color = mix(effect_wallpaper(point), vec3(1.0), spot);
                cogl_color_out = vec4(color * effect_opacity, effect_opacity);`};
        paint.syncHighlightEffect(state.layer, {definition: state.definition}, {active: true});
        state.effect = paint.highlightEffectOn(state.layer);
    }).catch(error => {
        state.error = String(error);
    });
    return true;
};
