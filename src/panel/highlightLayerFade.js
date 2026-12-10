// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';

// As long as the look of a highlight with a style takes to fade into the look
// of another state, see highlightFadeStyle().
export const HIGHLIGHT_FADE_DURATION = 150;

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
