// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import St from 'gi://St';

const SLIDE_DISTANCE = 24;
const NO_TRANSLATION = Object.freeze({translation_x: 0, translation_y: 0});
const {EASE_IN_QUAD, EASE_OUT_QUAD, EASE_IN_CUBIC, EASE_OUT_CUBIC, EASE_OUT_EXPO} = Clutter.AnimationMode;

// Zoom grows the popup out of its icon, at its pivot, and shrinks it back.
// Pop springs it out past its size and settles with a bounce, and on closing
// swells a little before it shrinks away. Each stage takes its share of the
// duration.
const ZOOM_SCALE = 0.05;
const POP_SCALE = 0.4;
const SCALE_STAGES = {
    zoom: {
        in: [{scale: 1, share: 1, mode: EASE_OUT_EXPO}],
        out: [{scale: ZOOM_SCALE, share: 1, mode: EASE_IN_CUBIC}],
        fadeIn: 0.35,
    },
    pop: {
        in: [
            {scale: 1.1, share: 0.55, mode: EASE_OUT_QUAD},
            {scale: 0.97, share: 0.2, mode: EASE_IN_QUAD},
            {scale: 1, share: 0.25, mode: EASE_OUT_QUAD},
        ],
        out: [
            {scale: 1.06, share: 0.3, mode: EASE_OUT_QUAD},
            {scale: 0.5, share: 0.7, mode: EASE_IN_QUAD},
        ],
        fadeIn: 0.2,
    },
};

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

// Eases the scale through the stages in turn. onDone runs after the last
// one, or once a stage is stopped early.
function easeScaleStages(actor, stages, duration, onDone = null) {
    const [{scale, share, mode}, ...rest] = stages;
    actor.ease({
        scale_x: scale,
        scale_y: scale,
        duration: Math.max(1, Math.round(duration * share)),
        mode,
        onStopped: finished => {
            if (finished && rest.length)
                easeScaleStages(actor, rest, duration, onDone);
            else
                onDone?.();
        },
    });
}

export function animatePopupIn(actor, {style, duration, position, rest = NO_TRANSLATION}) {
    style = animationStyle(style, duration, actor);
    if (style === 'none')
        return;

    Object.assign(actor, hiddenState(style, position, rest));
    const stages = SCALE_STAGES[style];
    // The opacity eases apart from the scale, whose overshoot would wrap it
    // around past 255 and flash the popup.
    actor.ease({
        opacity: 255,
        duration: Math.max(1, Math.round(duration * (stages?.fadeIn ?? 1))),
        mode: EASE_OUT_QUAD,
    });
    if (stages) {
        easeScaleStages(actor, stages.in, duration);
        return;
    }
    actor.ease({
        ...rest,
        duration,
        mode: EASE_OUT_CUBIC,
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

    const hidden = hiddenState(style, position, rest);
    const stages = SCALE_STAGES[style];
    if (!stages) {
        actor.ease({
            ...hidden,
            duration,
            mode: EASE_OUT_QUAD,
            onStopped: () => onDone(),
        });
        return;
    }

    delete hidden.scale_x;
    delete hidden.scale_y;
    // The popup stays clear while it swells, and fades as it shrinks.
    actor.ease({
        ...hidden,
        duration,
        mode: EASE_IN_QUAD,
    });
    easeScaleStages(actor, stages.out, duration, onDone);
}
