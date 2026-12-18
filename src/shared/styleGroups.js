// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {
    INHERIT_FIELDS,
    STYLE_ASSIGNMENTS_KEY,
    STYLE_LIBRARY_KEY,
    librarySet,
    newStyle,
    normalizeStyle,
    parseLibrary,
    SET_PARTS_REVISION,
    serializeLibrary,
    setAssignments,
    splitStyleRef,
    writeAssignments,
} from './styles.js';
import {stylePlace} from './stylePlaces.js';
import {placeOptions} from './styleOptions.js';
import {STYLE_GROUPS, STYLE_STATES, groupShown, stateTitle} from './styleGroupData.js';

export {STYLE_GROUPS, STYLE_STATES, groupShown, stateTitle};

export function groupStyleId(groupId, partId, state) {
    return `${groupId}-${partId}-${state}`;
}

// Every state of every part: {id, group, part, state, places}.
export const GROUP_STYLES = Object.freeze(STYLE_GROUPS.flatMap(group => group.parts.flatMap(part =>
    Object.entries(part.states).map(([state, places]) => Object.freeze({
        id: groupStyleId(group.id, part.id, state),
        group,
        part,
        state,
        places: Object.freeze([...places]),
    })))));

const GROUP_STYLE_IDS = new Set(GROUP_STYLES.map(entry => entry.id));

export function groupStyle(id) {
    return GROUP_STYLES.find(entry => entry.id === id) ?? null;
}

// The parts that show no application icon, so Icon Dominant means nothing
// there.
const ICONLESS_PARTS = new Set([
    'taskbar-bar', 'dock-bar', 'otherButtons-showDesktop', 'tooltips-tooltips', 'appPopups-popups',
    'appPopups-titles', 'trayPopups-popups', 'startMenu-popups', 'startMenu-search', 'startMenu-headings', 'startMenu-footer',
    'windowPopups-popups', 'windowPopups-titles', 'altTab-popups', 'altTab-titles',
    'windowPopups-closeButtons', 'altTab-closeButtons',
]);

// The fields of a style the places of a state draw with.
// Fields a place draws under another name than the editor row that sets
// them: the bar draws its padding around its content (barPadding).
const EDITOR_FIELDS = Object.freeze({barPadding: 'padding'});

export function groupStyleFields(id) {
    const fields = new Set();
    const entry = groupStyle(id);
    if (entry && ICONLESS_PARTS.has(`${entry.group.id}-${entry.part.id}`))
        fields.add('noDominant');
    for (const placeId of groupStyle(id)?.places ?? []) {
        const place = stylePlace(placeId);
        for (const [, field] of place?.entries ?? [])
            fields.add(EDITOR_FIELDS[field] ?? field.replace(/^(element|own):/, ''));
        for (const [, field, condition] of place?.overrides ?? [])
            fields.add(field).add(condition);
        if (placeOptions(placeId))
            fields.add('options');
        // A setting a style overrides takes Icon Dominant only where it says
        // what that means.
        if (place?.overrides.length && !place.overrides.some(entry => entry.includes('dominantSource')))
            fields.add('noDominant');
    }
    // Each axis of the text alignment has a row of its own, which a part
    // can hide.
    if (fields.has('textAlign'))
        fields.add('textHalign').add('textValign');
    for (const field of entry?.part.hiddenFields ?? [])
        fields.delete(field);
    return fields;
}

// Whether a style looks like a new one, whatever its name, or takes every
// field from the state it inherits from and holds no option of its own.
export function isEmptyStyle(style) {
    const {inherit, ...own} = normalizeStyle(style);
    if (inherit)
        return INHERIT_FIELDS.every(field => inherit.includes(field)) && !Object.keys(own.options).length;
    return JSON.stringify({...own, name: ''}) === JSON.stringify(newStyle(''));
}

// The places each style of a group set draws.
export function groupElements(styles) {
    const elements = {};
    for (const {id, places} of GROUP_STYLES) {
        if (!styles[id] || isEmptyStyle(styles[id]))
            continue;

        for (const placeId of places)
            elements[placeId] = id;
    }
    return elements;
}

export function isGroupSet(set) {
    return Object.keys(set.styles).every(id => GROUP_STYLE_IDS.has(id));
}

// A set made of styles of its own choosing, turned into a group set: each
// state takes the style its first place had. A group set is returned as it
// is, with its places made to match its styles.
export function toGroupSet(set) {
    const styles = {};
    if (isGroupSet(set)) {
        for (const id of Object.keys(set.styles)) {
            if (!isEmptyStyle(set.styles[id]))
                styles[id] = set.styles[id];
        }
    } else {
        for (const {id, places} of GROUP_STYLES) {
            const placeId = places.find(candidate => set.elements[candidate] in set.styles);
            if (placeId)
                styles[id] = {...set.styles[set.elements[placeId]], name: ''};
        }
    }
    const order = GROUP_STYLES.map(entry => entry.id).filter(id => id in styles);
    return {...set, styles, order, elements: groupElements(styles)};
}

// Turns the stored sets into group sets, once. The elements then use the
// styles of the set most of them used before.
export function migrateStyleGroups(settings) {
    const text = settings.get_string(STYLE_LIBRARY_KEY);
    const stored = parseLibrary(text, {groups: false});
    const library = parseLibrary(text);
    const storedSets = [...Object.values(stored.sets), ...Object.values(stored.builtinSets)];
    if (storedSets.some(set => !isGroupSet(set) || set.partsRevision < SET_PARTS_REVISION))
        settings.set_string(STYLE_LIBRARY_KEY, serializeLibrary(library));

    // Each place must name a style that draws it: a place whose part was
    // split off (styleGroupData.js:SPLIT_PARTS) still names the old part.
    const assignments = Object.entries(settings.get_value(STYLE_ASSIGNMENTS_KEY).deepUnpack())
        .map(([placeId, ref]) => [placeId, splitStyleRef(ref)]).filter(([, ref]) => ref);
    const refs = assignments.map(([, ref]) => ref);
    // A set in use whose places grew (new states of a part) draws them too.
    const setRefs = new Set(refs.map(({setRef}) => setRef));
    const placed = new Set(assignments.map(([placeId]) => placeId));
    const grown = setRefs.size === 1 && Object.keys(librarySet(library, [...setRefs][0])?.elements ?? {})
        .some(placeId => !placed.has(placeId));
    if (!grown && assignments.every(([placeId, {styleId}]) => groupStyle(styleId)?.places.includes(placeId)))
        return;

    const counts = new Map();
    for (const {setRef} of refs)
        counts.set(setRef, (counts.get(setRef) ?? 0) + 1);
    const [setRef] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? [];
    const set = librarySet(library, setRef);
    writeAssignments(settings, set ? setAssignments(setRef, set) : {});
}
