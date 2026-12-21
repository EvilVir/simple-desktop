// SPDX-License-Identifier: GPL-2.0-or-later
// Check that Dark Acrylic with Glass leaves the stage still while nothing changes
ext => {
    const {GLib} = imports.gi;
    const state = global.testStill;
    const items = ext._core.taskbarController.getOrderedApplicationItems().filter(item => item.mapped);
    const [left, top] = items[0].get_transformed_position();
    const [last] = items[items.length - 1].get_transformed_position();
    const [width, height] = items[items.length - 1].get_transformed_size();
    const y = top + height / 2;
    const from = left + 1;
    const to = last + width - 1;
    state.partial = state.clip.partialShapeRedraws();
    state.sweep = {done: false, steps: 0};
    const step = (index, total, start, end) => new Promise(resolve => {
        state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), start + (end - start) * index / total, y);
        state.sweep.steps++;
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 16, () => {
            resolve();
            return GLib.SOURCE_REMOVE;
        });
    });
    (async () => {
        for (const [start, end] of [[from, to], [to, from]]) {
            for (let index = 0; index <= 90; index++)
                await step(index, 90, start, end);
        }
        state.sweep.done = true;
    })();
    return items.length >= 2 || items.length;
};
