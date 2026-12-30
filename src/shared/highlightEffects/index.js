// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The surface effects (once the Hover and Focus Effects): what draws under
// the look of a surface (the bar, a popup) or of an element in one state
// (an application button while hovered, a window card) besides that look.
// Each effect is a module of this folder and one line of HIGHLIGHT_EFFECTS;
// everything else (the choices of the style editor, its option rows, the
// stored values in the styles, the drawing at every place) comes from the
// list. The modules hold only data, GLSL and plain functions, so the
// preferences load them too; highlightEffectPaint.js draws them in the
// Shell.
//
// A style chooses one in its field highlightEffect: null for none, or
// {id, options: {<option name>: value}} (normalizeHighlightEffect). The
// places that draw one (surfaceEffectPlaces.js) take it from the style of
// the place, so each place and state keeps its own effect and options.
//
// A module's default export:
//   id        the stored id (kebab case)
//   name      a short name for the Clutter effects
//             (simple-taskbar-<name>-material and -rim)
//   title     the label of its choice (N_)
//   description
//             the subtitle of the choice while the effect is chosen (N_,
//             sentence case)
//   options   [{name, title, subtitle, kind ('int', 'bool', 'choice' with
//             choices, 'color'), lower, upper, unit, default, leftOut,
//             under, before}]: name
//             is the field of `options` the style stores and the paint gets;
//             leftOut keeps the default out of the stored value; under names
//             the switch ('bool') whose row holds this one, for an option
//             that means nothing while that is off; before ({name, default,
//             convert}) is the option it replaced: a stored effect without
//             name holds that one, or its default. Every effect
//             has an option strength, the opacity of all it draws: STRENGTH
//             (strength.js), or one of its own with the same meaning
//   needs     {backdrop, pointer, wallpaper, clock}: what the base provides
//             (highlightEffectGlsl.js lists the uniforms and helpers each
//             gives); pointer is {reach} to paint also at rest while
//             the pointer is within reach logical pixels of the layer, or
//             {held: true} for a pointer held on the layer, with touch: true
//             if only one over the layer counts. An effect with the option
//             of followPointer.js has a pointer only while that is on
//   overFill  whether it is a light (Reveal light, Emboss, Aurora,
//             Iridescent), which draws over the Background, also over an
//             opaque one; a material (the others) draws under it, and the
//             Background tints it
//   declarations, material, rim
//             GLSL: uniforms and functions of the effect, the body that
//             draws below the layer's look (over it with overFill), and an
//             optional body that draws over the look (before the content of
//             a layer with children); an effect has at least one of both
//   metrics({side, unit, blurRadius, options})
//             optional; framebuffer pixels from the smaller side of the
//             shape; unit is framebuffer pixels per logical pixel. Its
//             margin is how far past the shape the backdrop is copied (0
//             without one); its wallpaperBlur how far the wallpaper
//             (needs.wallpaper) is blurred (0 by default); its downsample
//             (1, 2, 4 or 8; 1 by default) how much smaller the copy the
//             material reads is, each texel the mean of its block
//   uniforms({metrics, scale, options, blurRadius})
//             optional; the effect's own uniform values

import FROSTED from './frosted.js';
import GLASS from './glass.js';
import MICA from './mica.js';
import ACRYLIC from './acrylic.js';
import REVEAL from './reveal.js';
import EMBOSS from './emboss.js';
import AURORA from './aurora.js';
import IRIDESCENT from './iridescent.js';
import {followsPointer} from './followPointer.js';
import {STRENGTH} from './strength.js';

const N_ = text => text;

export const NO_HIGHLIGHT_EFFECT = 'none';

export const HIGHLIGHT_EFFECTS = Object.freeze([
    GLASS,
    FROSTED,
    MICA,
    ACRYLIC,
    REVEAL,
    EMBOSS,
    AURORA,
    IRIDESCENT,
]);

const NO_NEEDS = Object.freeze({});

const BY_ID = new Map(HIGHLIGHT_EFFECTS.map(effect => [effect.id, effect]));

// The effect a stored value names, or null for None and any value no effect
// has (one of a newer or older version reads as None).
export function highlightEffect(id) {
    return BY_ID.get(id) ?? null;
}

// The choices of the Surface effect row of the style editor.
export const HIGHLIGHT_EFFECT_CHOICES = Object.freeze([
    [NO_HIGHLIGHT_EFFECT, N_('None')],
    ...HIGHLIGHT_EFFECTS.map(effect => [effect.id, effect.title]),
]);

const NONE_DESCRIPTION = N_('Draws the style as it is');

// The description of the effect a stored value names; None's for None and
// for any value no effect has.
export function effectDescription(id) {
    return highlightEffect(id)?.description ?? NONE_DESCRIPTION;
}

// The default value of each option of an effect, by name.
export function effectDefaults(effect) {
    return Object.fromEntries(effect.options.map(option => [option.name, option.default]));
}

const COLOR_PATTERN = /^(#[0-9a-fA-F]{6}|rgba?\([\d\s.,]+\))$/;

// A stored value of an option, or its default when it is not valid.
function optionValue(option, value) {
    switch (option.kind) {
    case 'int':
        return Number.isInteger(value) ? Math.min(Math.max(value, option.lower), option.upper) : option.default;
    case 'bool':
        return typeof value === 'boolean' ? value : option.default;
    case 'choice':
        return option.choices.some(([choice]) => choice === value) ? value : option.default;
    default:
        return typeof value === 'string' && COLOR_PATTERN.test(value) ? value : option.default;
    }
}

// The value of an option in stored options, taken from the option it
// replaced while they hold none of its own.
function storedOption(option, options) {
    const {before} = option;
    if (!before || option.name in options)
        return optionValue(option, options[option.name]);
    return before.convert(optionValue({...option, default: before.default}, options[before.name]));
}

// The effect of a style (its field highlightEffect) holding only valid
// values: {id, options} with every option of the effect but those left out
// at their default, or null for None
// and for an id no effect has (one of a newer or older version).
export function normalizeHighlightEffect(raw) {
    const effect = raw && typeof raw === 'object' ? highlightEffect(raw.id) : null;
    if (!effect)
        return null;
    const options = raw.options && typeof raw.options === 'object' ? raw.options : {};
    return {
        id: effect.id,
        options: Object.fromEntries(effect.options.map(option => [option, storedOption(option, options)])
            .filter(([option, value]) => !option.leftOut || value !== option.default)
            .map(([option, value]) => [option.name, value])),
    };
}

// What the base provides to an effect with these options: its needs, without
// the pointer while it does not follow it.
export function effectNeeds(effect, options) {
    const needs = effect.needs ?? NO_NEEDS;
    return needs.pointer && !followsPointer(effect, options) ? {...needs, pointer: null} : needs;
}

// How much of all an effect draws its Strength leaves, 0 to 1. An effect with
// a Strength of its own applies it itself.
export function effectShare(effect, options) {
    return effect.options.includes(STRENGTH) ? (options.strength ?? STRENGTH.default) / 100 : 1;
}

// A new value of the field for the effect of an id, with its default
// options, or null for None.
export function chosenHighlightEffect(id) {
    const effect = highlightEffect(id);
    return effect && normalizeHighlightEffect({id, options: effectDefaults(effect)});
}

// The value of the style key of a place for the effect of its style. One of
// Strength 0 draws nothing, so the place has none. tint is the background the
// effect draws over itself (stylePlaces.js:blendedStyle), or null.
export function highlightEffectText(value, tint = null) {
    const effect = normalizeHighlightEffect(value);
    return effect && effect.options.strength !== 0 ? JSON.stringify(tint ? {...effect, tint} : effect) : '';
}

// The effect a style key holds, as highlightEffectPaint.js:syncHighlightEffect
// takes it ({definition, options, tint}), or null.
export function readHighlightEffect(text) {
    if (!text)
        return null;
    let raw;
    try {
        raw = JSON.parse(text);
    } catch {
        return null;
    }
    const value = normalizeHighlightEffect(raw);
    return value ? {definition: highlightEffect(value.id), options: value.options, tint: raw.tint ?? null} : null;
}
