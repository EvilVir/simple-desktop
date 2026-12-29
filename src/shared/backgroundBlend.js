// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The Blend mode of a Background: how it mixes with the material under it (a
// surface effect with a picture of its own: Acrylic, Frosted, Glass, Mica).
// The background of such a style is not drawn as a fill but in the shader of
// the material (highlightEffectGlsl.js:EFFECT_TINT), as a tint in its style
// key (stylePlaces.js:blendedStyle). Without a material, and with Normal, the
// fill draws as ever.

import {highlightEffect} from './highlightEffects/index.js';

const N_ = text => text;

export const NORMAL_BLEND = 'normal';

// The place of a mode in this list is its number in the shader.
export const BLEND_MODES = Object.freeze([
    [NORMAL_BLEND, N_('Normal')],
    ['multiply', N_('Multiply')],
    ['screen', N_('Screen')],
    ['overlay', N_('Overlay')],
    ['soft-light', N_('Soft light')],
    ['color-dodge', N_('Color dodge')],
    ['color-burn', N_('Color burn')],
    ['luminosity', N_('Luminosity')],
    ['color', N_('Color')],
]);

export function blendModeIndex(mode) {
    return Math.max(BLEND_MODES.findIndex(([id]) => id === mode), 0);
}

// The stored field of a background, left out for Normal, so a style stored
// before it reads and compares as it did.
export function storedBlendMode({blendMode}) {
    return blendModeIndex(blendMode) ? {blendMode} : {};
}

// Whether the surface effect of a style is a material a Background tints.
export function hasMaterial(style) {
    const effect = style?.highlightEffect;
    const definition = highlightEffect(effect?.id);
    return Boolean(definition) && !definition.overFill;
}

// The mode the background of a style mixes with, Normal where there is no
// material to mix with.
export function drawnBlendMode(style) {
    return hasMaterial(style) && style.highlightEffect.options?.strength !== 0
        ? style.background.blendMode ?? NORMAL_BLEND : NORMAL_BLEND;
}
