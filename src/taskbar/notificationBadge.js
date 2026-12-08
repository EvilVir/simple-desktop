// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import St from 'gi://St';

// Just under half a pixel, so an offset of exactly half a pixel is kept.
const HALF_PIXEL = 0.499;

// The badge centres the ink of its count rather than the line box of the
// label. The line box adds the font's ascent above the digits and its descent
// below them, which are rarely equal, side bearings and slanted faces move
// the ink within the advance, and the layout rounds the leftover space to
// whole pixels.
export const NotificationBadge = GObject.registerClass(
class NotificationBadge extends St.Bin {
    constructor(params) {
        super(params);
        // The scale is only known once the badge is on a monitor.
        this.connect('resource-scale-changed', () => this.centerText());
    }

    vfunc_allocate(box) {
        super.vfunc_allocate(box);
        this.centerText();
    }

    centerText() {
        // A badge that was never laid out is centred when it is.
        if (!this.has_allocation())
            return;

        const label = this.child;
        const text = label.clutter_text;
        // The layout is measured in device pixels and the actors in logical
        // pixels.
        const scale = text.get_resource_scale();
        const [ink] = text.get_layout().get_extents();
        if (!(scale > 0) || ink.width <= 0 || ink.height <= 0) {
            label.set_translation(0, 0, 0);
            return;
        }

        // The text moves by whole device pixels so it stays sharp, counting
        // the scale of a badge drawn larger for the hover animation. A move
        // that would leave it as far off on the other side is not made.
        const [paintedWidth] = this.get_transformed_size();
        const pixel = paintedWidth > 0 && this.width > 0
            ? scale * paintedWidth / this.width : scale;
        const snap = offset => Math.trunc(offset * pixel + Math.sign(offset) * HALF_PIXEL) / pixel;

        const labelBox = label.get_allocation_box();
        const textBox = text.get_allocation_box();
        const [offsetX, offsetY] = text.get_layout_offsets();
        const inkX = labelBox.x1 + textBox.x1 + offsetX +
            (ink.x + ink.width / 2) / Pango.SCALE / scale;
        const inkY = labelBox.y1 + textBox.y1 + offsetY +
            (ink.y + ink.height / 2) / Pango.SCALE / scale;
        label.translation_x = snap(this.width / 2 - inkX);
        label.translation_y = snap(this.height / 2 - inkY);
    }
});
