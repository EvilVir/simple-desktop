// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The Hover and Focus Effects: what draws under the highlight of a hovered,
// pressed, focused or open element besides its own look. Each effect is a
// module of this folder and one line of HIGHLIGHT_EFFECTS; everything else
// (the combo, its option rows, the setting keys of the taskbar and the
// dock, the drawing on every highlight) comes from the list. The modules
// hold only data, GLSL and plain functions, so the preferences load them
// too; highlightEffectPaint.js draws them in the Shell.
//
// A module's default export:
//   id        the stored value of taskbar-highlight-style/dock-highlight-style
//   name      a short name for the Clutter effects
//             (simple-taskbar-<name>-material and -rim)
//   title     the combo label (N_)
//   description
//             the combo subtitle while the effect is chosen (N_, sentence
//             case)
//   options   [{name, key, dockKey, title, subtitle, kind ('int', 'bool',
//             'choice' with choices, 'color'), lower, upper, unit,
//             default}]: name is the field of `options` the paint gets, key
//             and dockKey the taskbar and dock settings
//   needs     {backdrop, pointer, wallpaper, clock}: what the base provides
//             (highlightEffectGlsl.js lists the uniforms and helpers each
//             gives); pointer may be {reach} to paint also at rest while
//             the pointer is within reach logical pixels of the layer
//   declarations, material, rim
//             GLSL: uniforms and functions of the effect, the body that
//             draws below the layer's look, and an optional body that
//             draws over the look (before the content of a layer with
//             children)
//   metrics({side, blurRadius, options})
//             optional; framebuffer pixels from the smaller side of the
//             shape. Its margin is how far past the shape the backdrop is
//             copied (0 without one)
//   uniforms({metrics, scale, options, blurRadius})
//             optional; the effect's own uniform values

import FROSTED from './frosted.js';
import GLASS from './glass.js';
import MICA from './mica.js';
import ACRYLIC from './acrylic.js';
import REVEAL from './reveal.js';

const N_ = text => text;

export const NO_HIGHLIGHT_EFFECT = 'none';

export const HIGHLIGHT_EFFECTS = Object.freeze([
    GLASS,
    FROSTED,
    MICA,
    ACRYLIC,
    REVEAL,
]);

const BY_ID = new Map(HIGHLIGHT_EFFECTS.map(effect => [effect.id, effect]));

// The effect a stored value names, or null for None and any value no effect
// has (one of a newer or older version reads as None).
export function highlightEffect(id) {
    return BY_ID.get(id) ?? null;
}

// The choices of the Hover and Focus Effect combo.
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

// The subtitle of the combo of styleKey: the description of the chosen
// effect (styleOptionRows.js shows a subtitle function of the values).
export function effectSubtitle(styleKey) {
    return value => effectDescription(value(styleKey));
}

// The setting keys of the options of every effect, on the taskbar and on
// the dock.
export const TASKBAR_EFFECT_OPTION_KEYS = Object.freeze(
    HIGHLIGHT_EFFECTS.flatMap(effect => effect.options.map(option => option.key)));
export const DOCK_EFFECT_OPTION_KEYS = Object.freeze(
    HIGHLIGHT_EFFECTS.flatMap(effect => effect.options.map(option => option.dockKey)));
// [taskbar key, dock key] of each option.
export const EFFECT_OPTION_KEY_PAIRS = Object.freeze(TASKBAR_EFFECT_OPTION_KEYS.map(
    (key, index) => Object.freeze([key, DOCK_EFFECT_OPTION_KEYS[index]])));

// The default value of each option of an effect, by name.
export function effectDefaults(effect) {
    return Object.fromEntries(effect.options.map(option => [option.name, option.default]));
}

function readOption(settings, key, kind) {
    switch (kind) {
    case 'int':
        return settings.get_int(key);
    case 'bool':
        return settings.get_boolean(key);
    default:
        return settings.get_string(key);
    }
}

// The values of the options of an effect, by name, from the taskbar keys,
// or the dock keys with dock.
export function effectOptionValues(effect, settings, dock = false) {
    return Object.fromEntries(effect.options.map(option =>
        [option.name, readOption(settings, dock ? option.dockKey : option.key, option.kind)]));
}

// The option rows of every effect for the Hover and Focus Effect page
// (styleOptionPages/taskbar.js): each shows only while its effect is
// chosen.
const ROW_FIELDS = ['title', 'subtitle', 'kind', 'lower', 'upper', 'unit', 'choices'];

export function effectOptionRows() {
    const chosen = (key, id) => value => value(key) === id;
    return HIGHLIGHT_EFFECTS.flatMap(effect => effect.options.map(option => ({
        key: option.key,
        ...Object.fromEntries(ROW_FIELDS.filter(field => field in option).map(field => [field, option[field]])),
        visible: chosen('taskbar-highlight-style', effect.id),
        dock: {key: option.dockKey, visible: chosen('dock-highlight-style', effect.id)},
    })));
}
