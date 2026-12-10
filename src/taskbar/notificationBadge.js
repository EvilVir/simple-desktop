// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Cairo from 'cairo';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import PangoCairo from 'gi://PangoCairo';
import St from 'gi://St';

// Just under half a pixel, so an offset of exactly half a pixel is kept.
const HALF_PIXEL = 0.499;

// Samples per device pixel when finding where the ink of a count lies.
const INK_SAMPLES = 2;

let inkContext = null;

// The middle of the ink of a layout across, in device pixels from the
// layout's origin, weighted by how much ink each column holds. A digit such
// as 1, whose flag widens its box to the left of a heavy stem, looks
// centred when its weight is.
function inkWeightCenterX(layout, ink) {
    inkContext ??= new Cairo.Context(new Cairo.ImageSurface(Cairo.Format.A8, 1, 1));
    inkContext.newPath();
    PangoCairo.layout_path(inkContext, layout);
    const step = 1 / INK_SAMPLES;
    let sum = 0;
    let count = 0;
    for (let y = ink.y + step / 2; y < ink.y + ink.height; y += step) {
        for (let x = ink.x + step / 2; x < ink.x + ink.width; x += step) {
            if (inkContext.inFill(x, y)) {
                sum += x;
                count++;
            }
        }
    }
    inkContext.newPath();
    return count > 0 ? sum / count : ink.x + ink.width / 2;
}

// The badge centres the ink of its count rather than the line box of the
// label. The line box adds the font's ascent above the digits and its descent
// below them, which are rarely equal, side bearings and slanted faces move
// the ink within the advance, and the layout rounds the leftover space to
// whole pixels. Across, it centres the weight of the ink rather than its box.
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
        const layout = text.get_layout();
        const [ink] = layout.get_extents();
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
            this._inkCenterX(layout, ink) / scale;
        const inkY = labelBox.y1 + textBox.y1 + offsetY +
            (ink.y + ink.height / 2) / Pango.SCALE / scale;
        label.translation_x = snap(this.width / 2 - inkX);
        label.translation_y = snap(this.height / 2 - inkY);
    }

    // The weight is found again only when the count, its font or the scale
    // changes, as every frame of the hover animation lays the badge out.
    _inkCenterX(layout, ink) {
        const key = [layout.get_text(), layout.get_font_description()?.to_string(),
            ink.x, ink.y, ink.width, ink.height].join('|');
        if (this._inkKey !== key) {
            const [pixelInk] = layout.get_pixel_extents();
            this._inkKey = key;
            this._inkX = inkWeightCenterX(layout, pixelInk);
        }
        return this._inkX;
    }
});
