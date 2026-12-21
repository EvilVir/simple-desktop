// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that Dark Acrylic with Glass leaves the stage still while nothing changes
ext => {
    const {Cogl, GLib} = imports.gi;
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const state = global.testStill;
    const items = ext._core.taskbarController.getOrderedApplicationItems().filter(actor => actor.mapped);
    const wait = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    state.hovers = {done: false, count: 0};
    Promise.all(["src/shared/highlightEffectPaint.js", "src/panel/highlightBlurSurface.js"].map(path =>
        import(extension.dir.get_child(path).get_uri()))).then(async ([paint, blur]) => {
        state.textures = paint.backdropTextureCount();
        // The blur surfaces the highlights make (not those of tooltips and
        // previews, which the hovers open too).
        const prototype = blur.HighlightBlurSurface.prototype;
        const enable = prototype.enable;
        state.surfaces = 0;
        prototype.enable = function () {
            state.surfaces++;
            return enable.call(this);
        };
        const copy = Cogl.Pipeline.prototype.copy;
        state.copies = 0;
        Cogl.Pipeline.prototype.copy = function () {
            state.copies++;
            return copy.call(this);
        };
        for (let hover = 0; hover < 50; hover++) {
            const item = items[hover % items.length];
            const [x, y] = item.get_transformed_position();
            const [width, height] = item.get_transformed_size();
            state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), x + width / 2, y + height / 2);
            await wait(350);
            state.hovers.count++;
        }
        state.textures = paint.backdropTextureCount() - state.textures;
        prototype.enable = enable;
        Cogl.Pipeline.prototype.copy = copy;
        state.hovers.done = true;
    }).catch(error => {
        state.error = String(error);
        state.hovers.done = true;
    });
    return items.length >= 2 || items.length;
};
