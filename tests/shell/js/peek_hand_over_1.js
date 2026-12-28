// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// With the preview of the two test windows open, peeks at one, moves to the
// other card and back off the popup, and reads the windows in every painted
// frame: the calculator, the desktop behind both, never shows in between, and
// one of the two always covers it in full. The calculator is translucent and
// gets its own opacity back, after the peek and at once on disable.
async ext => {
    const {Clutter, GLib, St} = imports.gi;
    const state = global.testUndrawn;
    const previews = ext._core.windowPreviews;
    const peek = previews._peekController;
    const later = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const waitFor = async (name, condition) => {
        for (let attempt = 0; attempt < 400; attempt++) {
            if (condition())
                return;
            await later(10);
        }
        throw new Error(`timed out: ${name}`);
    };
    const windows = global.display.get_tab_list(0, null);
    const other = windows.find(window => window.get_wm_class() === "org.gnome.Calculator");
    const shown = window => {
        const actor = window.get_compositor_private();
        return actor.visible ? actor.opacity : 0;
    };
    const own = new Map(windows.map(window => [window, window === other ? 160 : 255]));
    const restored = () => windows.every(window => shown(window) === own.get(window) &&
        !window.get_compositor_private().get_transition("opacity"));
    other.get_compositor_private().opacity = own.get(other);
    const stack = () => global.window_group.get_children().map(actor => actor.meta_window?.get_id()).join();
    const inhibited = !St.Settings.get().enable_animations;
    if (inhibited)
        St.Settings.get().uninhibit_animations();
    ext._settings.set_int("peek-mode-opacity", 0);
    const move = (x, y) => state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
    let paintId = 0;
    try {
        const before = stack();
        const box = previews.previewMenu(state.item._taskbarButton).previewBox;
        const [first, second] = box.get_children().map(slot => {
            const [x, y] = slot.get_transformed_position();
            const [width, height] = slot.get_transformed_size();
            return [x + width / 2, y + height / 2];
        });
        move(first[0], first[1] + 5);
        move(...first);
        await waitFor("the first peek", () => peek._peekedWindow && shown(other) === 0);
        const from = peek._peekedWindow;
        const pair = windows.filter(window => window !== other);
        const frames = [];
        paintId = global.stage.connect("after-paint", () =>
            frames.push([shown(other), Math.max(...pair.map(shown)), peek._peekedWindow === from]));
        // Across the gap between the two cards, 90 ms on neither of them.
        const gap = [(first[0] + second[0]) / 2, first[1]];
        move(...gap);
        await waitFor("the pointer in the gap", () => !box.get_children().some(slot => slot.get_first_child().hover));
        await later(90);
        move(...second);
        await waitFor("the second peek", () => peek._peekedWindow && peek._peekedWindow !== from &&
            shown(peek._peekedWindow) === 255 && shown(from) === 0);
        const bad = frames.filter(([behind, cover]) => behind > 0 || cover < 255);
        if (bad.length || !frames.some(([, , same]) => !same))
            return `the desktop showed between two peeks: ${JSON.stringify(frames)}`;
        // On the popup but on no card the peek ends too, and all is as before.
        move(...gap);
        await waitFor("the end of the peek", () => !peek._peekedWindow && restored());
        move(...first);
        await waitFor("the last peek", () => peek._peekedWindow && shown(other) === 0);
        peek.restore(false);
        if (!restored())
            return `left at ${windows.map(shown)} when the peek ends at once, not ${[...own.values()]}`;
        return stack() === before || `the windows are stacked ${stack()}, not ${before}`;
    } finally {
        if (paintId)
            global.stage.disconnect(paintId);
        if (inhibited)
            St.Settings.get().inhibit_animations();
        ext._settings.reset("peek-mode-opacity");
        move(...state.item.get_transformed_position().map(value => value + 20));
    }
}
