// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The Hover and Focus Effect of before: one value for the taskbar and one
// for the dock (taskbar-highlight-style, dock-highlight-style), with the
// options of each effect in keys of their own (taskbar-<name>-<option>,
// dock-<name>-<option>). It drew under the highlights of the bar in use:
// the application, folder and Start buttons, the other buttons, the folder
// popup items, the window preview cards and the Alt-Tab cards while
// hovered, pressed, focused or open (and the tray items and Start menu
// items, which draw no effect now). The effect is a field of the styles now
// (surfaceEffectPlaces.js); these keys stay in the schemas only so a stored
// value moves to the states that drew it (styles.js:normalizeSet for sets,
// styleOptionMigration.js for the desktop) and is reset.

import {HIGHLIGHT_EFFECTS, highlightEffect, normalizeHighlightEffect} from './highlightEffects/index.js';

export const LEGACY_EFFECT_KEYS = Object.freeze({
    taskbar: 'taskbar-highlight-style',
    dock: 'dock-highlight-style',
});

const kebab = text => text.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`);

// The option as it was called then.
const nameThen = option => option.before?.name ?? option.name;

// The key an option of an effect had on a bar.
function legacyOptionKey(definition, option, bar) {
    return `${bar}-${definition.name}-${kebab(nameThen(option))}`;
}

// Every key of before, the options of every effect on both bars and the
// value of the GNOME top panel included. An effect added after them never
// had keys; a key no schema has is never read.
export const LEGACY_EFFECT_SETTING_KEYS = Object.freeze([
    ...Object.values(LEGACY_EFFECT_KEYS),
    'default-panel-window-taskbar-highlight-style',
    ...HIGHLIGHT_EFFECTS.flatMap(definition => definition.options.flatMap(option =>
        Object.keys(LEGACY_EFFECT_KEYS).map(bar => legacyOptionKey(definition, option, bar)))),
]);

// The states that drew the effect: hovered, pressed and focused or open.
// The window cards have no focused state; their highlight is the hover.
export const LEGACY_EFFECT_STATES = Object.freeze([
    ...['appButtons-buttons', 'otherButtons-buttons', 'appPopups-items'].flatMap(part =>
        ['hover', 'pressed', 'active'].map(state => `${part}-${state}`)),
    ...['windowPopups-cards', 'altTab-cards'].flatMap(part =>
        ['hover', 'pressed'].map(state => `${part}-${state}`)),
]);

// The effect stored the old way, as the value of a style's field, or null
// for None. read(key) gives a stored value or undefined; the bars are tried
// in order (the bar in use first).
export function legacyHighlightEffect(read, bars = ['taskbar', 'dock']) {
    for (const bar of bars) {
        const definition = highlightEffect(read(LEGACY_EFFECT_KEYS[bar]));
        if (!definition)
            continue;
        return normalizeHighlightEffect({
            id: definition.id,
            options: Object.fromEntries(definition.options.map(option =>
                [nameThen(option), read(legacyOptionKey(definition, option, bar))])),
        });
    }
    return null;
}
