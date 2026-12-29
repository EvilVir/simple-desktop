// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// Built-in sets that were removed, and the move of a desktop that used one
// to the set that replaced it. The Acrylic sets were first made of a removed
// set of the user by the conversion below, so the move can tell a changed
// copy of a removed set from the set that replaced it. Their designs are
// their own since (tools/builtin-sets.js); nothing else uses the conversion.

import {chosenHighlightEffect} from './highlightEffects/index.js';
import {effectiveStyle} from './styleInheritance.js';
import {groupStyle, parentStyleId} from './styleGroupData.js';
import {SURFACE_EFFECT_KEYS} from './surfaceEffectPlaces.js';
import {readPreview} from './styleSetState.js';
import {
    COLOR_SOURCE,
    STYLE_ASSIGNMENTS_KEY,
    STYLE_LIBRARY_KEY,
    STYLE_PREVIEW_KEY,
    addSet,
    builtinSetRef,
    fadeOnlyColors,
    holdsOwnChanges,
    inheritableValue,
    librarySet,
    newStyle,
    normalizeSet,
    parseLibrary,
    sameValue,
    serializeLibrary,
    setAssignments,
    setInheritableValue,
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
// icons (user decision 2026-12-21), and a running application that is not
// focused draws no border and no surface effect, only its running indicator,
// like an idle one (user decision 2026-12-23). Off is what the editor stores
// for a switch turned off: the colour source Theme, no surface effect.
export const BUILTIN_OFF_FIELDS = Object.freeze({
    'appButtons-buttons-running': Object.freeze(['border', 'highlightEffect']),
    'appButtons-folderIcons-normal': Object.freeze(['background', 'border']),
});

// The style id of a set, with its fields of BUILTIN_OFF_FIELDS switched off.
export function switchBuiltinOffFields(id, style) {
    const fields = BUILTIN_OFF_FIELDS[id] ?? [];
    if (!fields.length)
        return style;
    const next = clone(style);
    for (const field of fields) {
        if (field === 'highlightEffect')
            next.highlightEffect = null;
        else
            next[field].source = COLOR_SOURCE.THEME;
    }
    if (Array.isArray(next.inherit))
        next.inherit = next.inherit.filter(field => !fields.includes(field));
    return next;
}

function stateDepth(id) {
    let depth = 0;
    for (let parent = parentStyleId(id); parent; parent = parentStyleId(parent))
        depth++;
    return depth;
}

// A set with the fields of BUILTIN_OFF_FIELDS switched off. A state that
// took such a field from a state switched off keeps what it drew, as a
// field of its own: the hovered, focused and attention application buttons
// keep the border and the effect they took from Running.
export function withBuiltinOffFields(set) {
    const styles = Object.fromEntries(Object.entries(set.styles)
        .map(([id, style]) => [id, switchBuiltinOffFields(id, style)]));
    const parentsFirst = Object.keys(styles).sort((a, b) => stateDepth(a) - stateDepth(b));
    for (const id of parentsFirst) {
        for (const field of styles[id].inherit ?? []) {
            const drawn = inheritableValue(effectiveStyle(set.styles, id), field);
            if (sameValue(drawn, inheritableValue(effectiveStyle(styles, id), field)))
                continue;
            const style = clone(styles[id]);
            setInheritableValue(style, field, drawn);
            style.inherit = style.inherit.filter(name => name !== field);
            styles[id] = style;
        }
    }
    return {...set, styles};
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

// Whether a place of the style draws a surface effect
// (surfaceEffectPlaces.js).
export function drawsSurfaceEffect(id) {
    return groupStyle(id)?.places.some(placeId => SURFACE_EFFECT_KEYS[placeId]) ?? false;
}

// A set whose styles draw Acrylic where they drew a blur: each style of a
// place that draws a surface effect and blurs what is behind switches the
// blur off and takes Acrylic without grain, or keeps the effect it draws
// (user decision 2026-12-24: the bars and popups of the built-in sets drew
// the blur, and the editor showed no surface effect). Parents go first, so
// a state that takes the blur from its parent follows it.
export function withAcrylicSurfaces(set) {
    const styles = {...set.styles};
    const fresh = newStyle('');
    const ids = Object.keys(styles).filter(drawsSurfaceEffect)
        .sort((a, b) => stateDepth(a) - stateDepth(b));
    for (const id of ids) {
        const drawn = effectiveStyle(styles, id);
        if (!drawn.blur.enabled)
            continue;
        const style = clone(styles[id]);
        const held = ['blur'];
        style.blur = clone(fresh.blur);
        if (!drawn.highlightEffect) {
            style.highlightEffect = acrylicEffect(chosenHighlightEffect(ACRYLIC));
            held.push('highlightEffect');
        }
        if (Array.isArray(style.inherit))
            style.inherit = style.inherit.filter(field => !held.includes(field));
        styles[id] = style;
    }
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

// Fields every built-in set made of a set of the user takes from the state
// it inherits from, where the user's set held them empty while that state
// had a value (user decision 2026-12-23: a hovered Alt-Tab card drew its
// title elsewhere than the resting ones, the hovered application buttons
// lost their padding). tests/builtinSets.js checks that no state of the
// built-in sets is left like that.
export const BUILTIN_INHERIT_FIELDS = Object.freeze({
    'appButtons-buttons-hover': Object.freeze(['padding']),
    'appButtons-buttons-pressed': Object.freeze(['blur', 'padding']),
    'appButtons-buttons-active': Object.freeze(['padding']),
    'appButtons-buttons-attention': Object.freeze(['padding']),
    'otherButtons-showDesktop-hover': Object.freeze(['border']),
    'otherButtons-showDesktop-pressed': Object.freeze(['border']),
    'otherButtons-showDesktop-active': Object.freeze(['border']),
    'trayPopups-trayItems-hover': Object.freeze(['padding']),
    'altTab-cards-hover': Object.freeze(['text', 'textAlign', 'padding']),
});

// Values every built-in set made of a set of the user holds: Alt-Tab titles
// on the left (user decision 2026-12-23).
export const BUILTIN_VALUES = Object.freeze({
    'altTab-cards-normal': Object.freeze({textHalign: 'left'}),
});

// Parts of fields every built-in set made of a set of the user holds. The
// Focused app highlight drew through the old highlight layers, which painted
// the 90 % transparent fill of the user's set like about 83 % and its 95 %
// border like about 92 %. One layer draws a state now, as stored; these
// values keep the look the sets shipped with.
export const BUILTIN_FIELD_VALUES = Object.freeze({
    'appButtons-buttons-active': Object.freeze({background: {transparency: 83}, border: {transparency: 92}}),
    'appPopups-items-active': Object.freeze({background: {transparency: 83}, border: {transparency: 92}}),
});

// A set with the fields of BUILTIN_INHERIT_FIELDS inherited and the values
// of BUILTIN_VALUES and BUILTIN_FIELD_VALUES. A state without a style
// inherits every field already.
export function withBuiltinFields(set) {
    const fresh = newStyle('');
    const styles = {...set.styles};
    for (const [id, fields] of Object.entries(BUILTIN_INHERIT_FIELDS)) {
        if (!styles[id])
            continue;
        const style = clone(styles[id]);
        for (const field of fields)
            setInheritableValue(style, field, inheritableValue(fresh, field));
        style.inherit = [...new Set([...style.inherit ?? [], ...fields])];
        styles[id] = style;
    }
    for (const [id, values] of Object.entries(BUILTIN_VALUES))
        styles[id] = {...clone(styles[id] ?? fresh), ...values};
    for (const [id, fields] of Object.entries(BUILTIN_FIELD_VALUES)) {
        const style = clone(styles[id] ?? fresh);
        for (const [field, values] of Object.entries(fields))
            style[field] = {...style[field], ...values};
        styles[id] = style;
    }
    return {...set, styles};
}

// The built-in set made of a set of the user, before Light Acrylic mirrors
// it: the changes above, every surface effect Acrylic, and Acrylic instead
// of each blur a surface effect can replace.
export function withBuiltinChanges(set) {
    return withBuiltinFields(withBuiltinOnOptions(withAcrylicSurfaces(withAcrylicEffects(set))));
}

// Whether a changed removed set, converted to Acrylic, is the set that
// replaced it, as any version shipped it: then it holds nothing of the
// user's. The fields every built-in set has off, inherits or holds and the
// options it has on do not count. The changes were made while the
// Transparency of a background was that of its colour, so the set comes with it
// as stored and takes the meaning of now last.
function sameAsReplacement(set, replacementId) {
    const switched = withBuiltinOffFields(set);
    const styles = Object.fromEntries(Object.entries(switched.styles)
        .map(([id, style]) => [id, resetOffFields(style)]));
    const built = normalizeSet(withBuiltinChanges({...set, styles}));
    fadeOnlyColors(built.styles);
    return !holdsOwnChanges(replacementId, built);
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
        if (!sameAsReplacement(normalizeSet(value, {wholeBackgrounds: false}), REMOVED_BUILTIN_SETS[id]))
            ({library} = addSet(library, normalizeSet(value)));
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
