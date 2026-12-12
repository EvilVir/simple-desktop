// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';

import {HIGHLIGHT_FADE_DURATION} from '../shared/highlightFadeDuration.js';

export {HIGHLIGHT_FADE_DURATION};

// Sets the opacity of a highlight layer, fading to it while the highlight
// fades between its states.
export function setHighlightLayerOpacity(layer, opacity, fade) {
    if (!fade || !layer.mapped) {
        layer.remove_transition('opacity');
        layer.opacity = opacity;
        return;
    }

    // A sync during the fade asks for the same opacity again, which must not
    // start the fade over.
    const fading = Boolean(layer.get_transition('opacity'));
    if (fading ? layer._highlightFadeTarget === opacity : layer.opacity === opacity)
        return;

    layer._highlightFadeTarget = opacity;
    layer.ease({
        opacity,
        duration: HIGHLIGHT_FADE_DURATION,
        mode: Clutter.AnimationMode.EASE_OUT_QUAD,
    });
}
