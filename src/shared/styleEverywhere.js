// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {GROUP_STYLES, groupStyleFields} from './styleGroups.js';
import {effectiveStyle, unstyledFields} from './styleInheritance.js';
import {isOptionsOnlyStyle} from './stylePlaces.js';
import {SURFACE_PLACES} from './surfaceEffectPlaces.js';
import {
    INHERIT_FIELDS, STYLE_EVERYWHERE_KEY, STYLE_LIBRARY_KEY, THEME_FIELDS, batched, isSetInUse, librarySet,
    newStateStyle, newStyle, normalizeSet, normalizeStyle, parseLibrary, putSet, readAssignments, sameValue,
    serializeLibrary, setAssignments, setInheritableValue, styleUnit, writeAssignments,
} from './styles.js';

const DRAWN = {
    background: ['bg', 'hasBg', 'bgAlpha', 'bgSource', 'transparency', 'opacity'],
    border: ['border', 'hasBorder', 'borderWidth'],
    text: ['text', 'hasText'],
    font: ['font', 'fontFace', 'fontSize'],
    blur: ['blurEnabled'],
};
const LOOK = ['background', 'border', 'radius', 'shadow', 'glow', 'iconShadow', 'text', 'font', 'blur', 'highlightEffect'];
const EMPTY = newStyle();
const PARTS = GROUP_STYLES.map(entry => {
    const fields = groupStyleFields(entry.id);
    return {
        ...entry,
        key: entry.group.id + '-' + entry.part.id,
        surface: entry.places.some(place => SURFACE_PLACES.includes(place)),
        draws: field => (DRAWN[field] ?? [field]).some(name => fields.has(name)),
    };
});
const BY_ID = new Map(PARTS.map(entry => [entry.id, entry]));

// The action list and the checkboxes count parts, not states or places.
export function everywhereCounts(set) {
    const parts = new Map();
    const effects = new Set();
    function count(name, key) {
        if (!parts.has(name))
            parts.set(name, new Set());
        parts.get(name).add(key);
    }
    for (const {id, part, key, surface, draws} of PARTS) {
        const style = effectiveStyle(set.styles, id) ?? EMPTY;
        for (const field of ['shadow', 'glow', 'iconShadow', 'textShadow']) {
            if (draws(field) && style[field]) {
                count(field, key);
                if (field !== 'glow')
                    count('shadows', key);
            }
        }
        if (surface) {
            count('surface', key);
            effects.add(style.highlightEffect?.id);
        } else if (draws('highlightEffect') && style.highlightEffect) {
            count('extra', key);
        }
        if (draws('font'))
            count('font', key);
        if (draws('text') && part.id !== 'closeButtons')
            count('text', key);
        if (draws('radius'))
            count('radius', key);
        if (draws('border') && style.border.source !== 'theme')
            count('borders', key);
        if (draws('background') && style.background.gradient.enabled)
            count('gradients', key);
    }
    return {count: name => parts.get(name)?.size ?? 0, effect: effects.size === 1 ? [...effects][0] : null};
}

// Copy a state only where both buttons draw the field. The line beside
// Show desktop is its border. Attention stays the target's own look.
function buttonSource(entry, {source, folders, tray}) {
    const {key, state} = entry;
    if (state === 'attention' || key === source + '-buttons')
        return null;
    if (!['appButtons-buttons', 'otherButtons-buttons', 'otherButtons-showDesktop'].includes(key) &&
        !(folders && key === 'appPopups-items') && !(tray && key === 'trayPopups-trayItems'))
        return null;
    const mapped = source === 'otherButtons' ? {running: 'normal', focusedHover: 'hover', open: 'active'}
        : key === 'appPopups-items' ? {} : {active: 'open'};
    return BY_ID.get(source + '-buttons-' + (mapped[state] ?? state));
}

function targets(entry, old, action, options, styles, radius) {
    switch (action) {
    case 'shadows':
        // Open can store a shadow painted only in the preferences preview.
        return Object.fromEntries(options.fields.map(field => [field, null]));
    case 'gradients':
        return options.off && old.background.gradient.enabled ? {background: {...old.background,
            gradient: {...old.background.gradient, enabled: false}}} : {};
    case 'font': {
        const font = {...old.font, ...options.font};
        if (entry.part.fontSizeHidden)
            font.size = old.font.size;
        return {font};
    }
    case 'text':
        return entry.part.id === 'closeButtons' ? {} : {text: {...old.text, ...options.text}};
    case 'radius':
        return (entry.surface ? options.surfaces : options.items) ? {radius: options.radius} : {};
    case 'borders':
        return old.border.source === 'theme' ? {} : {border: {...old.border,
            ...options.off ? {source: 'theme'} : options.border}};
    case 'surface': {
        if (!entry.surface && !(options.extra && old.highlightEffect))
            return {};
        const result = {highlightEffect: options.highlightEffect};
        if (options.background)
            result.background = {...old.background, ...options.background,
                gradient: {...old.background.gradient, enabled: false}};
        return result;
    }
    case 'buttons': {
        const source = buttonSource(entry, options);
        if (!source)
            return {};
        const donor = effectiveStyle(styles, source.id) ?? EMPTY;
        const result = {};
        for (const field of LOOK) {
            if (!source.draws(field) || (field === 'border' && entry.part.id === 'showDesktop'))
                continue;
            result[field] = field === 'radius' ? donor.radius ??
                effectiveStyle(styles, source.key + '-normal')?.radius ?? radius(source.places[0]) : donor[field];
        }
        return result;
    }
    default:
        return {};
    }
}

function ownValue(style, field, value) {
    if (field === 'themeFields')
        style.themeFields = value;
    else
        setInheritableValue(style, field, value);
    style.inherit = style.inherit?.filter(name => name !== field);
    style.themeFields = style.themeFields?.filter(name => name !== field);
}

// Whether a state draws a field as the theme does, so that it still has to
// once the state gets another field of its own (styles.js:THEME_FIELDS). A
// bar without a style keeps the padding of the theme; any style sets it.
function leftToTheme(style, field, surface) {
    if (!style || field === 'padding')
        return !style || Boolean(style.themeFields?.includes(field));
    return unstyledFields(style).has(field) ||
        (isOptionsOnlyStyle(style) && !(surface && style.highlightEffect));
}

// Always start from the snapshot taken on entry. Parents precede children:
// a child keeps following its parent when that already gives the requested
// value. Freeze an excluded state only if the parent's edit would reach it.
export function planEverywhere(set, action, options, radius) {
    const styles = {...set.styles};
    const changed = new Map();
    const fields = {
        shadows: options.fields, surface: ['highlightEffect', 'background'], buttons: LOOK,
        font: ['font'], radius: ['radius'], borders: ['border'], text: ['text'], gradients: ['background'],
    }[action];
    for (const entry of PARTS) {
        const {id, key, draws, surface} = entry;
        const before = effectiveStyle(set.styles, id);
        const old = before ?? EMPTY;
        const target = targets(entry, old, action, options, set.styles, radius);
        const source = action === 'buttons' ? buttonSource(entry, options) : null;
        const now = effectiveStyle(styles, id);
        const current = now ?? EMPTY;
        const edit = normalizeStyle(styles[id] ?? newStateStyle(id));
        const theme = new Set(THEME_FIELDS.filter(field => leftToTheme(before, field, surface)));
        let wrote = false;
        for (const field of fields) {
            if (!draws(field) && action !== 'shadows' && action !== 'buttons')
                continue;
            const given = (draws(field) || action === 'shadows') && Object.hasOwn(target, field);
            const value = given ? target[field] : old[field];
            if (draws(field) && !sameValue(old[field], value)) {
                if (!changed.has(key))
                    changed.set(key, new Set());
                changed.get(key).add(id);
            }
            // A copy also takes over what its source leaves to the theme.
            if (given && THEME_FIELDS.includes(field)) {
                if (source && leftToTheme(effectiveStyle(set.styles, source.id), field, source.surface))
                    theme.add(field);
                else
                    theme.delete(field);
            }
            if (sameValue(current[field], value) &&
                (action !== 'buttons' || !THEME_FIELDS.includes(field) ||
                    leftToTheme(now, field, surface) === theme.has(field)))
                continue;
            ownValue(edit, field, value);
            wrote = true;
        }
        if (!wrote)
            continue;
        // A surface effect shows only through an open background, which
        // takes the border of the theme with it, as in the style editor.
        if (action === 'surface' && surface && options.highlightEffect)
            ['background', 'border'].forEach(field => theme.delete(field));
        edit.themeFields = [...theme];
        styles[id] = normalizeStyle(edit);
    }
    const normalized = normalizeSet({...set, styles}).styles;
    const states = {};
    for (const {id} of PARTS) {
        if (sameValue(set.styles[id], normalized[id]))
            continue;
        const before = set.styles[id] ?? newStateStyle(id);
        const after = normalized[id] ?? newStateStyle(id);
        const units = {};
        for (const field of [...INHERIT_FIELDS, 'themeFields']) {
            const from = styleUnit(before, field);
            const to = styleUnit(after, field);
            if (!sameValue(from, to))
                units[field] = [from, to];
        }
        states[id] = {units, added: !set.styles[id], removed: !normalized[id]};
    }
    return {styles: normalized, states, changed};
}

// Only restore units that still hold our value. Even while a page is open
// the Shell can write other settings into the same set.
export function undoStyles(styles, states, kept = new Set()) {
    const restored = {...styles};
    for (const [id, change] of Object.entries(states)) {
        const entry = BY_ID.get(id);
        if (!entry || !change?.units)
            continue;
        if (!styles[id] && !change.removed) {
            kept.add(entry.key);
            continue;
        }
        const now = styles[id] ?? newStateStyle(id);
        const edit = normalizeStyle(now);
        for (const [field, pair] of Object.entries(change.units)) {
            if (!(INHERIT_FIELDS.includes(field) || field === 'themeFields') || !Array.isArray(pair))
                continue;
            const [before, after] = pair;
            if (!sameValue(styleUnit(now, field), after)) {
                kept.add(entry.key);
                continue;
            }
            if (before.inherit)
                edit.inherit = [...edit.inherit ?? [], field];
            else
                ownValue(edit, field, before.value);
        }
        if (change.added && sameValue(normalizeStyle(edit), normalizeStyle(newStateStyle(id))))
            delete restored[id];
        else
            restored[id] = normalizeStyle(edit);
    }
    return restored;
}

export function readEverywhere(settings) {
    const value = settings.get_string(STYLE_EVERYWHERE_KEY);
    if (value) {
        try {
            const record = JSON.parse(value);
            if (typeof record?.ref === 'string' && record.states && typeof record.states === 'object')
                return record;
        } catch {
            // A damaged record cannot undo anything.
        }
    }
    return null;
}

function saveRecord(settings, record) {
    settings.set_string(STYLE_EVERYWHERE_KEY, record ? JSON.stringify(record) : '');
}

export function forgetEverywhere(settings, ref) {
    if (readEverywhere(settings)?.ref === ref)
        saveRecord(settings, null);
}

// The set an open page works on: as it is now, without the change being
// tried.
export function everywhereSet(settings, ref) {
    const set = librarySet(parseLibrary(settings.get_string(STYLE_LIBRARY_KEY)), ref);
    const record = readEverywhere(settings);
    return set && record?.pending && record.ref === ref
        ? {...set, styles: undoStyles(set.styles, record.states)} : set;
}

export function previewEverywhere(settings, ref, action, plan) {
    const record = readEverywhere(settings);
    const previous = record?.pending ? record.previous : record;
    saveRecord(settings, {ref, action, count: plan.changed.size, states: plan.states, pending: true, previous});
}

export function applyEverywhere(settings) {
    const record = readEverywhere(settings);
    if (!record?.pending)
        return null;
    delete record.previous;
    record.pending = false;
    saveRecord(settings, record);
    return record;
}

export function undoEverywhere(settings, pendingOnly = false) {
    const record = readEverywhere(settings);
    if (!record || (pendingOnly && !record.pending))
        return;
    // One write, so that a crash leaves either the change and its record or
    // neither.
    batched(settings, target => {
        const library = parseLibrary(target.get_string(STYLE_LIBRARY_KEY));
        const set = librarySet(library, record.ref);
        if (set) {
            const shown = isSetInUse(record.ref, set, readAssignments(target, library));
            const styles = undoStyles(set.styles, record.states);
            const next = putSet(library, record.ref, {...set, styles});
            target.set_string(STYLE_LIBRARY_KEY, serializeLibrary(next));
            if (shown)
                writeAssignments(target, setAssignments(record.ref, librarySet(next, record.ref)));
        }
        saveRecord(target, record.previous);
    });
}
