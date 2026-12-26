// SPDX-License-Identifier: GPL-2.0-or-later
// Check that the fill of each progress bar of global.progressItems, at half
// its length, stands at the start of its track: at the left end, and at the
// right one where the text runs from right to left.
ext => {
    const {Clutter, St} = imports.gi;
    const wrong = [];
    for (const [index, item] of global.progressItems.entries()) {
        const track = item._taskbarProgressBarTrack, fill = item._taskbarProgressBarFill;
        for (const direction of [Clutter.TextDirection.RTL, Clutter.TextDirection.LTR]) {
            track.set_text_direction(direction);
            const {x1, x2} = fill.get_allocation_box();
            const inner = track.get_theme_node().get_content_box(track.get_allocation_box());
            const [start, end] = [x1 - inner.x1, inner.x2 - x2];
            const [at, free] = direction === Clutter.TextDirection.RTL ? [end, start] : [start, end];
            if (Math.abs(at) > 0.5 || free < (x2 - x1) / 2)
                wrong.push(`item ${index}, direction ${direction}: ${at} px from the start, ${free} px free at the end`);
        }
    }
    return wrong.length ? wrong.join("; ") : true;
};
