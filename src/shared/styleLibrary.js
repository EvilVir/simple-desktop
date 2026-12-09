// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import GLib from 'gi://GLib';

import {STYLE_PLACE_IDS} from './stylePlaces.js';
import {parseColor} from './surfaceStyle.js';

// Named styles, and sets that give a style to each place. The user's styles
// and sets are kept as JSON in STYLE_LIBRARY_KEY. Built-in ones live here;
// the user's changes to them are kept apart in the library, so a built-in
// set can always be restored. Each place names the style it uses in
// STYLE_ASSIGNMENTS_KEY; a place left out uses none.

export const STYLE_LIBRARY_KEY = 'style-library';
export const STYLE_ASSIGNMENTS_KEY = 'style-assignments';
export const STYLE_SET_FORMAT = 'simple-taskbar-style-set';
export const STYLE_SET_FORMAT_VERSION = 1;

const BUILTIN = 'builtin:';
const USER = 'user:';
const DIRECTIONS = ['vertical', 'horizontal'];
const BLUR_MODES = ['static', 'dynamic'];

export function emptyThemeValues() {
    return {
        background: null,
        gradient: null,
        direction: 'vertical',
        transparency: 0,
        border: null,
        borderTransparency: 80,
        text: null,
    };
}

export function newStyle(name) {
    return {
        name,
        dark: emptyThemeValues(),
        light: emptyThemeValues(),
        blur: {enabled: false, mode: 'static', radius: 30},
        font: null,
    };
}

function color(value) {
    return typeof value === 'string' && parseColor(value) ? value : null;
}

function percent(value, fallback) {
    return Number.isInteger(value) ? Math.min(Math.max(value, 0), 100) : fallback;
}

function normalizeThemeValues(raw) {
    const values = emptyThemeValues();
    if (!raw || typeof raw !== 'object')
        return values;

    values.background = color(raw.background);
    values.gradient = color(raw.gradient);
    values.direction = DIRECTIONS.includes(raw.direction) ? raw.direction : 'vertical';
    values.transparency = percent(raw.transparency, values.transparency);
    values.border = color(raw.border);
    values.borderTransparency = percent(raw.borderTransparency, values.borderTransparency);
    values.text = color(raw.text);
    return values;
}

// A copy holding only known fields with valid values, or null.
export function normalizeStyle(raw) {
    if (!raw || typeof raw !== 'object')
        return null;

    const style = newStyle(typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : '');
    style.dark = normalizeThemeValues(raw.dark);
    style.light = normalizeThemeValues(raw.light);
    const blur = raw.blur ?? {};
    style.blur = {
        enabled: blur.enabled === true,
        mode: BLUR_MODES.includes(blur.mode) ? blur.mode : 'static',
        radius: Number.isInteger(blur.radius) ? Math.min(Math.max(blur.radius, 1), 100) : 30,
    };
    style.font = typeof raw.font === 'string' && raw.font.trim() ? raw.font.trim() : null;
    return style;
}

function theme(values) {
    return {...emptyThemeValues(), ...values};
}

// The look of the author's desktop. Menus and popups, window previews and
// the tray icon menu share the folder popup style.
const BUILTIN_STYLES = Object.freeze({
    'midnight-panel': {
        name: 'Midnight Panel',
        dark: theme({background: 'rgb(0,0,0)', transparency: 30}),
        light: theme({background: '#e0e5ee', transparency: 30}),
        blur: {enabled: true, mode: 'dynamic', radius: 30},
        font: null,
    },
    'midnight-highlight': {
        name: 'Midnight Highlight',
        dark: theme({background: '#eeeeec', transparency: 90}),
        light: theme({transparency: 91}),
        blur: {enabled: true, mode: 'static', radius: 30},
        font: null,
    },
    'midnight-popup': {
        name: 'Midnight Popup',
        dark: theme({
            background: 'rgb(0,0,0)',
            transparency: 90,
            border: 'rgb(255,255,255)',
            borderTransparency: 85,
        }),
        light: theme({transparency: 15}),
        blur: {enabled: true, mode: 'dynamic', radius: 30},
        font: null,
    },
    'clear-folder-icon': {
        name: 'Clear Folder Icon',
        dark: theme({
            background: 'rgba(255,255,255,0)',
            transparency: 100,
            border: 'rgba(255,255,255,0)',
            borderTransparency: 100,
        }),
        light: theme({transparency: 88}),
        blur: {enabled: false, mode: 'static', radius: 30},
        font: null,
    },
});

const BUILTIN_SETS = Object.freeze({
    midnight: {
        name: 'Midnight Glass',
        places: {
            taskbar: `${BUILTIN}midnight-panel`,
            highlight: `${BUILTIN}midnight-highlight`,
            popups: `${BUILTIN}midnight-popup`,
            folderPopupPopup: `${BUILTIN}midnight-popup`,
            previewPopup: `${BUILTIN}midnight-popup`,
            trayPopup: `${BUILTIN}midnight-popup`,
            folderIcon: `${BUILTIN}clear-folder-icon`,
        },
    },
});

export function isBuiltinRef(ref) {
    return ref.startsWith(BUILTIN);
}

export function userRef(id) {
    return `${USER}${id}`;
}

export function refId(ref) {
    return ref.slice(ref.indexOf(':') + 1);
}

export function newId() {
    return `${Date.now().toString(36)}${Math.floor(Math.random() * 0x10000).toString(36)}`;
}

function normalizePlaces(raw, isStyle) {
    const places = {};
    if (!raw || typeof raw !== 'object')
        return places;

    for (const id of STYLE_PLACE_IDS) {
        if (typeof raw[id] === 'string' && isStyle(raw[id]))
            places[id] = raw[id];
    }
    return places;
}

// The user's styles and sets, read from the stored JSON. Anything that does
// not parse is left out.
export function parseLibrary(text) {
    let raw;
    try {
        raw = JSON.parse(text || '{}');
    } catch {
        raw = {};
    }
    const styles = {};
    for (const [id, value] of Object.entries(raw?.styles ?? {})) {
        const style = normalizeStyle(value);
        if (style)
            styles[id] = style;
    }
    const library = {styles, sets: {}, builtinStyles: {}, builtinSets: {}};
    for (const [id, value] of Object.entries(raw?.builtinStyles ?? {})) {
        const style = id in BUILTIN_STYLES ? normalizeStyle(value) : null;
        if (style)
            library.builtinStyles[id] = style;
    }
    const isStyle = ref => libraryStyle(library, ref) !== null;
    for (const [id, value] of Object.entries(raw?.sets ?? {})) {
        if (!value || typeof value !== 'object')
            continue;

        library.sets[id] = {
            name: typeof value.name === 'string' ? value.name : '',
            places: normalizePlaces(value.places, isStyle),
        };
    }
    for (const [id, value] of Object.entries(raw?.builtinSets ?? {})) {
        if (id in BUILTIN_SETS && value && typeof value === 'object')
            library.builtinSets[id] = {places: normalizePlaces(value.places, isStyle)};
    }
    return library;
}

export function serializeLibrary(library) {
    return JSON.stringify(library);
}

export function libraryStyle(library, ref) {
    if (typeof ref !== 'string')
        return null;

    if (isBuiltinRef(ref))
        return library.builtinStyles?.[refId(ref)] ?? BUILTIN_STYLES[refId(ref)] ?? null;

    if (ref.startsWith(USER))
        return library.styles[refId(ref)] ?? null;

    return null;
}

// A set with the user's changes, if it is a built-in one that was changed.
export function librarySet(library, ref) {
    if (typeof ref !== 'string')
        return null;

    if (isBuiltinRef(ref)) {
        const set = BUILTIN_SETS[refId(ref)];
        if (!set)
            return null;

        const places = library.builtinSets?.[refId(ref)]?.places ?? set.places;
        return {name: set.name, places};
    }
    return ref.startsWith(USER) ? library.sets[refId(ref)] ?? null : null;
}

// The styles in the order they are listed: those of the sets first, by
// set, then any style no set uses. Each knows the name of its first set.
export function listStyles(library) {
    const entries = new Map();
    for (const set of listSets(library)) {
        for (const ref of setStyleRefs(set.set)) {
            if (!entries.has(ref)) {
                const style = libraryStyle(library, ref);
                entries.set(ref, {ref, name: style.name, setName: set.name,
                    builtin: isBuiltinRef(ref), style});
            }
        }
    }
    for (const [id, style] of Object.entries(library.styles)) {
        const ref = userRef(id);
        if (!entries.has(ref))
            entries.set(ref, {ref, name: style.name, setName: null, builtin: false, style});
    }
    return [...entries.values()];
}

export function listSets(library) {
    const byName = (a, b) => a.name.localeCompare(b.name);
    return [
        ...Object.keys(BUILTIN_SETS).map(id => {
            const ref = `${BUILTIN}${id}`;
            const set = librarySet(library, ref);
            return {ref, name: set.name, builtin: true, set,
                changed: isBuiltinSetChanged(library, ref)};
        }),
        ...Object.entries(library.sets).map(([id, set]) =>
            ({ref: userRef(id), name: set.name, builtin: false, set, changed: false})).sort(byName),
    ];
}

// The styles a set uses, each once, in the order of the places.
export function setStyleRefs(set) {
    return [...new Set(STYLE_PLACE_IDS.map(id => set.places[id]).filter(Boolean))];
}

export function isBuiltinSetChanged(library, ref) {
    const id = refId(ref);
    const set = BUILTIN_SETS[id];
    if (!set)
        return false;

    const places = library.builtinSets?.[id]?.places;
    if (places && JSON.stringify(normalizePlaces(places, () => true)) !==
        JSON.stringify(normalizePlaces(set.places, () => true)))
        return true;

    return setStyleRefs(set).some(styleRef => isBuiltinRef(styleRef) &&
        library.builtinStyles?.[refId(styleRef)] !== undefined);
}

// Saves a style, or the user's change to a built-in one.
export function putStyle(library, ref, style) {
    const next = structuredCloneLibrary(library);
    if (isBuiltinRef(ref))
        next.builtinStyles[refId(ref)] = normalizeStyle(style);
    else
        next.styles[refId(ref)] = normalizeStyle(style);
    return next;
}

// Gives a place of a set a style, or none with a null reference.
export function putSetPlace(library, setRef, placeId, styleRef) {
    const next = structuredCloneLibrary(library);
    const places = {...librarySet(library, setRef)?.places ?? {}};
    if (styleRef)
        places[placeId] = styleRef;
    else
        delete places[placeId];
    if (isBuiltinRef(setRef))
        next.builtinSets[refId(setRef)] = {places};
    else if (next.sets[refId(setRef)])
        next.sets[refId(setRef)].places = places;
    return pruneStyles(next);
}

// A copy of a set with copies of its styles, so it can be changed alone.
export function duplicateSet(library, ref, name) {
    const set = librarySet(library, ref);
    if (!set)
        return null;

    const next = structuredCloneLibrary(library);
    const copies = new Map();
    for (const styleRef of setStyleRefs(set)) {
        const id = newId() + copies.size;
        next.styles[id] = normalizeStyle(libraryStyle(library, styleRef));
        copies.set(styleRef, userRef(id));
    }
    const places = Object.fromEntries(Object.entries(set.places)
        .filter(([, styleRef]) => copies.has(styleRef))
        .map(([placeId, styleRef]) => [placeId, copies.get(styleRef)]));
    const id = newId();
    next.sets[id] = {name, places};
    return {library: next, ref: userRef(id)};
}

// The styles of a set that no other set uses.
export function setOwnStyleRefs(library, ref) {
    const set = librarySet(library, ref);
    if (!set)
        return [];

    const others = new Set(listSets(library)
        .filter(entry => entry.ref !== ref)
        .flatMap(entry => setStyleRefs(entry.set)));
    return setStyleRefs(set).filter(styleRef => !others.has(styleRef));
}

export function deleteSet(library, ref) {
    const next = structuredCloneLibrary(library);
    delete next.sets[refId(ref)];
    return pruneStyles(next);
}

// A built-in set as it was made, without the user's changes.
export function restoreSet(library, ref) {
    const set = BUILTIN_SETS[refId(ref)];
    const next = structuredCloneLibrary(library);
    if (!set)
        return next;

    delete next.builtinSets[refId(ref)];
    for (const styleRef of setStyleRefs(set)) {
        if (isBuiltinRef(styleRef))
            delete next.builtinStyles[refId(styleRef)];
    }
    return pruneStyles(next);
}

// Leaves out the user's styles that no set uses.
function pruneStyles(library) {
    const used = new Set(listSets(library).flatMap(entry => setStyleRefs(entry.set)));
    for (const id of Object.keys(library.styles)) {
        if (!used.has(userRef(id)))
            delete library.styles[id];
    }
    return library;
}

// Whether the places use exactly the styles of the set.
export function isSetInUse(library, ref, assignments) {
    const set = librarySet(library, ref);
    if (!set)
        return false;

    return STYLE_PLACE_IDS.every(id => (set.places[id] ?? null) === (assignments[id] ?? null));
}

// The style each place uses, read from the stored assignments.
export function parseAssignments(library, unpacked) {
    return normalizePlaces(unpacked, ref => libraryStyle(library, ref) !== null);
}

// A set as a file: its name, the styles it uses and the place of each.
export function exportSet(library, ref) {
    const set = librarySet(library, ref);
    if (!set)
        return null;

    const styles = {};
    const places = {};
    const localIds = new Map();
    for (const [placeId, styleRef] of Object.entries(set.places)) {
        const style = libraryStyle(library, styleRef);
        if (!style)
            continue;

        if (!localIds.has(styleRef)) {
            const localId = `style${localIds.size + 1}`;
            localIds.set(styleRef, localId);
            styles[localId] = normalizeStyle(style);
        }
        places[placeId] = localIds.get(styleRef);
    }
    return {
        format: STYLE_SET_FORMAT,
        version: STYLE_SET_FORMAT_VERSION,
        name: set.name,
        styles,
        places,
    };
}

// Adds the styles and the set of an exported file to the library. Returns
// the new library and the reference of the new set, or null when the file
// is not a style set.
export function importSet(library, data) {
    if (data?.format !== STYLE_SET_FORMAT || typeof data.styles !== 'object' || !data.styles)
        return null;

    const next = structuredCloneLibrary(library);
    const refs = new Map();
    for (const [localId, raw] of Object.entries(data.styles)) {
        const style = normalizeStyle(raw);
        if (!style)
            continue;

        const id = newId() + refs.size;
        style.name ||= localId;
        next.styles[id] = style;
        refs.set(localId, userRef(id));
    }
    const places = {};
    for (const [placeId, localId] of Object.entries(data.places ?? {})) {
        if (STYLE_PLACE_IDS.includes(placeId) && refs.has(localId))
            places[placeId] = refs.get(localId);
    }
    const setId = newId();
    next.sets[setId] = {
        name: typeof data.name === 'string' && data.name.trim() ? data.name.trim() : 'Imported',
        places,
    };
    return {library: next, ref: userRef(setId)};
}

export function structuredCloneLibrary(library) {
    const next = JSON.parse(JSON.stringify(library));
    next.styles ??= {};
    next.sets ??= {};
    next.builtinStyles ??= {};
    next.builtinSets ??= {};
    return next;
}

// Sets the style of a place, or clears it with a null reference so the
// place uses its default look.
export function setPlaceStyle(settings, placeId, ref) {
    const assignments = settings.get_value(STYLE_ASSIGNMENTS_KEY).deepUnpack();
    if ((assignments[placeId] ?? null) === (ref ?? null))
        return;

    if (ref)
        assignments[placeId] = ref;
    else
        delete assignments[placeId];
    settings.set_value(STYLE_ASSIGNMENTS_KEY, new GLib.Variant('a{ss}', assignments));
}
