// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import St from 'gi://St';

const ZOOM_SCALE = 0.86;
const POP_SCALE = 0.6;
const SLIDE_DISTANCE = 24;
const NO_TRANSLATION = Object.freeze({translation_x: 0, translation_y: 0});

function animationStyle(style, duration, actor) {
    return !style || style === 'none' || !St.Settings.get().enable_animations ||
        !duration || !actor.get_stage()
        ? 'none'
        : style;
}

// The state a popup opens from and closes to. A popup rests at the given
// translation, and slides in from the side of the panel at the given position.
function hiddenState(style, position, rest) {
    const state = {
        opacity: 0,
        scale_x: 1,
        scale_y: 1,
        ...rest,
    };
    if (style === 'zoom' || style === 'pop') {
        const scale = style === 'pop' ? POP_SCALE : ZOOM_SCALE;
        state.scale_x = scale;
        state.scale_y = scale;
    } else if (style === 'slide') {
        const vertical = position === 'left' || position === 'right';
        const sign = position === 'bottom' || position === 'right' ? 1 : -1;
        state[vertical ? 'translation_x' : 'translation_y'] += sign * SLIDE_DISTANCE;
    }
    return state;
}

export function animatePopupIn(actor, {style, duration, position, rest = NO_TRANSLATION}) {
    style = animationStyle(style, duration, actor);
    if (style === 'none')
        return;

    Object.assign(actor, hiddenState(style, position, rest));
    // The overshoot of EASE_OUT_BACK must not reach the opacity, which
    // would wrap around past 255 and flash the popup.
    actor.ease({
        opacity: 255,
        duration,
        mode: Clutter.AnimationMode.EASE_OUT_QUAD,
    });
    actor.ease({
        scale_x: 1,
        scale_y: 1,
        ...rest,
        duration,
        mode: style === 'pop'
            ? Clutter.AnimationMode.EASE_OUT_BACK
            : Clutter.AnimationMode.EASE_OUT_CUBIC,
    });
}

// Calls onDone once the popup has animated out, or at once without an
// animation. The popup is left shown for the caller to hide.
export function animatePopupOut(actor, {style, duration, position, rest = NO_TRANSLATION}, onDone) {
    style = animationStyle(style, duration, actor);
    actor.remove_all_transitions();
    if (style === 'none') {
        onDone();
        return;
    }

    actor.ease({
        ...hiddenState(style, position, rest),
        duration,
        mode: Clutter.AnimationMode.EASE_OUT_QUAD,
        onStopped: () => onDone(),
    });
}
