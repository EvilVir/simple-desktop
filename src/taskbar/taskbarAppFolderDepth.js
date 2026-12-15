// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Cairo from 'gi://cairo';
import Clutter from 'gi://Clutter';
import Shell from 'gi://Shell';
import St from 'gi://St';

export const TILT_X = -30;
export const TILT_Y = 12;

export function withStackDepth(slots, primary) {
    let depth = slots.length;
    return slots.map(slot => {
        if (slot.app === primary)
            return slot;

        depth--;
        const inset = slot.size * (0.025 + depth * 0.02);
        return {
            ...slot,
            x: slot.x + inset,
            y: slot.y + inset,
            size: slot.size - 2 * inset,
            brightness: (slot.brightness ?? 1) * (0.90 - depth * 0.055),
            blur: true,
        };
    });
}

export function styleFolderSubIcon(icon, slot, depth) {
    if (depth === 'tilt') {
        icon.set_pivot_point(0.5, 0.5);
        icon.rotation_angle_x = TILT_X;
        icon.rotation_angle_y = TILT_Y;
    }

    const effects = [];
    if (slot.blur) {
        const blur = new Shell.BlurEffect({mode: Shell.BlurMode.ACTOR, brightness: 1});
        if ('radius' in blur)
            blur.radius = 1;
        else
            blur.sigma = 0.5;
        effects.push(blur);
    }
    if (slot.brightness < 1) {
        const effect = new Clutter.BrightnessContrastEffect();
        effect.set_brightness(slot.brightness - 1);
        effects.push(effect);
    }
    if (effects.length) {
        for (const effect of effects)
            icon.add_effect(effect);
        icon.connect('destroy', () => {
            for (const effect of effects)
                icon.remove_effect(effect);
        });
    }
    if (depth === 'floating-shadows' && icon instanceof St.Icon)
        icon.set_style('icon-shadow: 0 1px 3px rgba(0, 0, 0, 0.85);');
}

// The cut-out renderer already has a Cairo surface. Filter the rear icons
// while composing this cached surface, in device pixels.
export function paintWithFolderDepth(cr, paint, {brightness = 1, blur}, shadow, scale, opacity) {
    cr.pushGroup();
    if (blur) {
        cr.setOperator(Cairo.Operator.ADD);
        paint(0, 0, 0.60);
        for (const [x, y] of [[-1, 0], [1, 0], [0, -1], [0, 1]])
            paint(x * scale, y * scale, 0.10);
        cr.setOperator(Cairo.Operator.OVER);
    } else {
        paint(0, 0, 1);
    }
    if (brightness < 1) {
        cr.setOperator(Cairo.Operator.ATOP);
        cr.setSourceRGBA(0, 0, 0, 1 - brightness);
        cr.paint();
    }
    const pattern = cr.popGroup();
    if (shadow) {
        cr.setSourceRGBA(0, 0, 0, 0.16 * opacity);
        for (const [x, y] of [[-1, 1], [1, 1], [0, 2], [0, 0]]) {
            cr.save();
            cr.translate(x * scale, y * scale);
            cr.mask(pattern);
            cr.restore();
        }
    }
    cr.setSource(pattern);
    cr.paintWithAlpha(opacity);
}
