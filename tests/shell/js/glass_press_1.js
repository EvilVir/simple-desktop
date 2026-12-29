// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that Glass gives way under the pointer and draws the same without it
ext => {
    const {Clutter, Gio, GLib, St} = imports.gi;
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const state = global.testGlassPress = {};
    const interfaceSettings = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
    state.hotCorners = interfaceSettings.get_boolean("enable-hot-corners");
    interfaceSettings.set_boolean("enable-hot-corners", false);
    state.pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    state.move = (x, y) => state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
    state.move(700, 360);
    // White lines 4 px wide every 20 px behind a surface at 100,100.
    state.backdrop = new St.Widget({x: 80, y: 80, width: 440, height: 260, style: "background-color: #303030;"});
    for (let x = 28; x < 440; x += 20)
        state.backdrop.add_child(new St.Widget({x, y: 0, width: 4, height: 260, style: "background-color: #ffffff;"}));
    state.layer = new St.Widget({x: 20, y: 20, width: 400, height: 220, style: "border-radius: 18px;"});
    state.backdrop.add_child(state.layer);
    // Below all the Shell has in the UI group, most of which draws nothing.
    Main.layoutManager.uiGroup.insert_child_above(state.backdrop, global.window_group);
    // Something that takes no input, as a tooltip, over the pointer.
    state.cover = () => {
        state.covering = new St.Widget({x: 280, y: 190, width: 60, height: 40, reactive: false,
            style: "background-color: #808080;"});
        Main.layoutManager.uiGroup.add_child(state.covering);
    };
    Promise.all(["src/shared/highlightEffectPaint.js", "src/shared/highlightEffects/index.js",
        "src/shared/highlightEffectSources.js"].map(path => import(extension.dir.get_child(path).get_uri())))
        .then(([paint, effects, sources]) => {
            state.sources = sources;
            state.show = options => paint.syncHighlightEffect(state.layer,
                options && {definition: effects.highlightEffect("liquid-glass"), options}, {active: true});
            state.show({});
            state.effect = paint.highlightEffectOn(state.layer);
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
        }).catch(error => {
            state.error = String(error);
        });
    return true;
};
