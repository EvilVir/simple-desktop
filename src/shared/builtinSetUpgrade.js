// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// Built-in sets that were removed, and the move of a desktop that used one
// to the set that replaced it. The Acrylic conversion that made the new sets
// (tools/generate-builtin-sets.js) lives here too, so the move can tell a
// changed copy of a removed set from the set that replaced it.

import {chosenHighlightEffect} from './highlightEffects/index.js';
import {readPreview} from './styleSetState.js';
import {
    COLOR_SOURCE,
    STYLE_ASSIGNMENTS_KEY,
    STYLE_LIBRARY_KEY,
    STYLE_PREVIEW_KEY,
    addSet,
    builtinSetRef,
    librarySet,
    newStyle,
    normalizeSet,
    parseLibrary,
    sameValue,
    serializeLibrary,
    setAssignments,
    splitStyleRef,
    styleRef,
    writeAssignments,
} from './styles.js';

// Each removed built-in set and the built-in set that replaced it: the
// Glass sets of the dark panel theme became Dark Acrylic, Midday Glass
// became Light Acrylic.
export const REMOVED_BUILTIN_SETS = Object.freeze({
    midnight: 'darkAcrylic',
    midnightBoxes: 'darkAcrylic',
    midday: 'lightAcrylic',
});

const ACRYLIC = 'acrylic';

function clone(value) {
    return JSON.parse(JSON.stringify(value));
}

// Fields switched off in every built-in set made of a set of the user,
// whatever that set held: the folder icon draws no tile, only its member
// icons (user decision 2026-12-21). Off is what the editor stores for a
// switch turned off, the colour source Theme.
export const BUILTIN_OFF_FIELDS = Object.freeze({
    'appButtons-folderIcons-normal': Object.freeze(['background', 'border']),
});

// The style id of a set, with its fields of BUILTIN_OFF_FIELDS switched off.
export function switchBuiltinOffFields(id, style) {
    const fields = BUILTIN_OFF_FIELDS[id] ?? [];
    if (!fields.length)
        return style;
    const next = clone(style);
    for (const field of fields)
        next[field].source = COLOR_SOURCE.THEME;
    if (Array.isArray(next.inherit))
        next.inherit = next.inherit.filter(field => !fields.includes(field));
    return next;
}

// A style whose fields that draw nothing (a colour switched off, blur off)
// hold the values of a new style, so two styles that look the same compare
// equal.
export function resetOffFields(style) {
    const fresh = newStyle('');
    const next = clone(style);

    if (next.background.source === COLOR_SOURCE.THEME) {
        next.background = clone(fresh.background);
    } else {
        if (next.background.source === COLOR_SOURCE.ACCENT)
            next.background.color = fresh.background.color;
        if (!next.background.gradient.enabled)
            next.background.gradient = clone(fresh.background.gradient);
        else if (next.background.gradient.source === COLOR_SOURCE.ACCENT)
            next.background.gradient.color = fresh.background.gradient.color;
    }

    if (!next.blur.enabled)
        next.blur = clone(fresh.blur);

    if (next.border.source === COLOR_SOURCE.THEME)
        next.border = clone(fresh.border);
    else if (next.border.source === COLOR_SOURCE.ACCENT)
        next.border.color = fresh.border.color;

    // Text transparency applies to theme coloured text as well, so only the
    // unused colour goes back.
    if (next.text.source === COLOR_SOURCE.THEME || next.text.source === COLOR_SOURCE.ACCENT)
        next.text.color = fresh.text.color;

    return next;
}

// The Acrylic of a style: a surface effect of its own becomes Acrylic with
// no grain. Acrylic keeps its blur strength and luminosity; another effect
// takes the defaults of Acrylic. A style without an effect stays without.
export function acrylicEffect(effect) {
    if (!effect)
        return null;
    const acrylic = effect.id === ACRYLIC ? clone(effect) : chosenHighlightEffect(ACRYLIC);
    acrylic.options.grain = 0;
    return acrylic;
}

export function withAcrylicEffects(set) {
    const styles = Object.fromEntries(Object.entries(set.styles).map(([id, style]) =>
        [id, {...style, highlightEffect: acrylicEffect(style.highlightEffect)}]));
    return {...set, styles};
}

// Options every built-in set made of a set of the user turns on, by style:
// "Normalize icon sizes" of the application buttons, the folder popup and
// the tray menu (user decision 2026-12-23).
export const BUILTIN_ON_OPTIONS = Object.freeze({
    'appButtons-buttons-normal': Object.freeze(['normalize-icon-sizes']),
    'appPopups-popups-normal': Object.freeze(['app-folder-popup-normalize-icon-sizes']),
    'trayPopups-popups-normal': Object.freeze(['tray-overflow-menu-normalize-icon-sizes']),
});

// A set with the options of BUILTIN_ON_OPTIONS on; a style it lacks is
// added with only those options.
export function withBuiltinOnOptions(set) {
    const styles = {...set.styles};
    for (const [id, keys] of Object.entries(BUILTIN_ON_OPTIONS)) {
        const style = styles[id] ?? {};
        styles[id] = {
            ...style,
            options: {...style.options, ...Object.fromEntries(keys.map(key => [key, true]))},
        };
    }
    return {...set, styles};
}

// Whether a changed removed set, converted to Acrylic, is the set that
// replaced it: then it holds nothing the new set lacks. The fields every
// built-in set has off and the options it has on do not count.
function sameAsReplacement(set, replacement) {
    const styles = Object.fromEntries(Object.entries(set.styles)
        .map(([id, style]) => [id, resetOffFields(switchBuiltinOffFields(id, style))]));
    const converted = normalizeSet({...withBuiltinOnOptions(withAcrylicEffects({...set, styles})), name: ''});
    return sameValue(converted, {...replacement, name: ''});
}

function replacementRef(setRef) {
    const id = setRef.slice(setRef.indexOf(':') + 1);
    return setRef.startsWith('builtin:') && id in REMOVED_BUILTIN_SETS
        ? builtinSetRef(REMOVED_BUILTIN_SETS[id]) : null;
}

// The assignments with each removed set replaced. A desktop that used one
// removed set uses the set that replaced it; a single style of a removed set
// becomes the same style of that set, or nothing when it has none.
function replaceAssignments(library, assignments) {
    const parts = Object.entries(assignments)
        .map(([placeId, ref]) => [placeId, ref, splitStyleRef(ref)]);
    if (!parts.some(([, , split]) => split && replacementRef(split.setRef)))
        return null;

    const setRefs = new Set(parts.map(([, , split]) => split?.setRef));
    const [only] = setRefs;
    if (setRefs.size === 1 && only && replacementRef(only)) {
        const ref = replacementRef(only);
        return setAssignments(ref, librarySet(library, ref));
    }

    const next = {};
    for (const [placeId, ref, split] of parts) {
        const replaced = split && replacementRef(split.setRef);
        if (!replaced)
            next[placeId] = ref;
        else if (librarySet(library, replaced).styles[split.styleId])
            next[placeId] = styleRef(replaced, split.styleId);
    }
    return next;
}

// Moves a desktop off the removed built-in sets. A removed set the user
// changed becomes a set of the user under its name, unless it is the set
// that replaced it once converted to Acrylic; the desktop then uses the
// replacing set. Runs before anything reads the library, which drops the
// changes of a removed set.
export function migrateRemovedBuiltinSets(settings) {
    const text = settings.get_string(STYLE_LIBRARY_KEY);
    let raw;
    try {
        raw = JSON.parse(text || '{}');
    } catch {
        raw = {};
    }
    const changed = Object.entries(raw?.builtinSets ?? {})
        .filter(([id]) => id in REMOVED_BUILTIN_SETS);

    let library = parseLibrary(text);
    for (const [id, value] of changed) {
        const set = normalizeSet(value);
        const replacement = librarySet(library, builtinSetRef(REMOVED_BUILTIN_SETS[id]));
        if (!sameAsReplacement(set, replacement))
            ({library} = addSet(library, set));
    }
    if (changed.length)
        settings.set_string(STYLE_LIBRARY_KEY, serializeLibrary(library));

    const assignments = replaceAssignments(library, settings.get_value(STYLE_ASSIGNMENTS_KEY).deepUnpack());
    if (assignments)
        writeAssignments(settings, assignments);

    const preview = readPreview(settings);
    if (preview) {
        const restore = replaceAssignments(library, preview.restore);
        const ref = replacementRef(preview.ref);
        if (restore || ref) {
            settings.set_string(STYLE_PREVIEW_KEY,
                JSON.stringify({ref: ref ?? preview.ref, restore: restore ?? preview.restore}));
        }
    }
}
