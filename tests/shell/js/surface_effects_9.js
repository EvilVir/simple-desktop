// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that Iridescent shifts its rainbow hues with the pointer
ext => {
    const {Clutter, Gio, GLib, St} = imports.gi;
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const state = global.testIridescent = {};
    const interfaceSettings = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
    state.hotCorners = interfaceSettings.get_boolean("enable-hot-corners");
    interfaceSettings.set_boolean("enable-hot-corners", false);
    state.pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    state.move = (x, y) => state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
    state.move(700, 360);
    state.cover = new St.Widget({x: 0, y: 0, width: 800, height: 300, style: "background-color: rgb(40,40,40);"});
    state.layer = new St.Widget({x: 100, y: 100, width: 240, height: 60,
        // An opaque background: the sheen shows over it.
        style: "border-radius: 12px; background-color: rgb(40,40,40);"});
    state.cover.add_child(state.layer);
    Main.layoutManager.uiGroup.add_child(state.cover);
    Promise.all(["src/shared/highlightEffectPaint.js", "src/shared/highlightEffects/index.js",
        "src/shared/highlightEffectSources.js"].map(path =>
        import(extension.dir.get_child(path).get_uri()))).then(([paint, effects, sources]) => {
        state.paint = paint;
        state.sources = sources;
        const definition = effects.highlightEffect("iridescent");
        state.show = options => paint.syncHighlightEffect(state.layer,
            {definition, options: {...effects.effectDefaults(definition), strength: 100, ...options}}, {active: true});
        state.show({});
        // The redraws an effect asks for: its paints also count those of the
        // cursor that moves over it.
        state.count = effect => {
            const queue = effect.queue_repaint;
            effect.asked = 0;
            effect.queue_repaint = () => {
                effect.asked++;
                queue.call(effect);
            };
        };
        state.effect = paint.highlightEffectOn(state.layer);
    }).catch(error => {
        state.error = String(error);
    });
    return true;
};
