// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import GLib from 'gi://GLib';

import {STYLE_PLACE_IDS} from './stylePlaces.js';
import {parseColor} from './surfaceStyle.js';

// Named styles, and sets that give a style to each place. The user's styles
// and sets are kept as JSON in STYLE_LIBRARY_KEY. Built-in ones live here
// and cannot be changed, only used, copied or exported. Each place names
// the style it uses in STYLE_ASSIGNMENTS_KEY; a place left out uses none.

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
    const library = {styles, sets: {}};
    for (const [id, value] of Object.entries(raw?.sets ?? {})) {
        if (!value || typeof value !== 'object')
            continue;

        library.sets[id] = {
            name: typeof value.name === 'string' ? value.name : '',
            places: normalizePlaces(value.places, ref => libraryStyle(library, ref) !== null),
        };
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
        return BUILTIN_STYLES[refId(ref)] ?? null;

    if (ref.startsWith(USER))
        return library.styles[refId(ref)] ?? null;

    return null;
}

export function librarySet(library, ref) {
    if (isBuiltinRef(ref))
        return BUILTIN_SETS[refId(ref)] ?? null;

    return ref.startsWith(USER) ? library.sets[refId(ref)] ?? null : null;
}

// The styles in the order they are listed: built-in first, then the
// user's by name.
export function listStyles(library) {
    const byName = (a, b) => a.name.localeCompare(b.name);
    return [
        ...Object.entries(BUILTIN_STYLES).map(([id, style]) =>
            ({ref: `${BUILTIN}${id}`, name: style.name, builtin: true, style})),
        ...Object.entries(library.styles).map(([id, style]) =>
            ({ref: userRef(id), name: style.name, builtin: false, style})).sort(byName),
    ];
}

export function listSets(library) {
    const byName = (a, b) => a.name.localeCompare(b.name);
    return [
        ...Object.entries(BUILTIN_SETS).map(([id, set]) =>
            ({ref: `${BUILTIN}${id}`, name: set.name, builtin: true, set})),
        ...Object.entries(library.sets).map(([id, set]) =>
            ({ref: userRef(id), name: set.name, builtin: false, set})).sort(byName),
    ];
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
    return JSON.parse(JSON.stringify(library));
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
