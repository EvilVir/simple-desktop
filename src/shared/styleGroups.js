// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {
    STYLE_ASSIGNMENTS_KEY,
    STYLE_LIBRARY_KEY,
    isGroupSet,
    librarySet,
    parseLibrary,
    SET_PARTS_REVISION,
    serializeLibrary,
    setAssignments,
    splitStyleRef,
    writeAssignments,
} from './styles.js';
import {PANEL_TRANSPARENCY_KEYS, stylePlace} from './stylePlaces.js';
import {placeOptions} from './styleOptions.js';
import {
    GROUP_STYLES,
    STYLE_GROUPS,
    STYLE_STATES,
    groupShown,
    groupStyle,
    groupStyleId,
    stateTitle,
} from './styleGroupData.js';

export {GROUP_STYLES, STYLE_GROUPS, STYLE_STATES, groupShown, groupStyle, groupStyleId, stateTitle};

// The parts that show no application icon, so Icon Dominant means nothing
// there (the Start menu buttons show plain symbols).
const ICONLESS_PARTS = new Set([
    'taskbar-bar', 'dock-bar', 'otherButtons-showDesktop', 'tooltips-tooltips', 'appPopups-popups',
    'appPopups-titles', 'trayPopups-popups', 'startMenu-popups', 'startMenu-buttons', 'startMenu-search',
    'startMenu-headings', 'startMenu-footer',
    'windowPopups-popups', 'windowPopups-titles', 'altTab-popups', 'altTab-titles',
    'windowPopups-closeButtons', 'altTab-closeButtons',
]);

// The fields of a style the places of a state draw with.
// Fields a place draws under another name than the editor row that sets
// them: the bar draws its padding around its content (barPadding), and the
// Alt-Tab hover card keeps the theme's border for a Border it inherits from
// no style (themeBorder).
const EDITOR_FIELDS = Object.freeze({barPadding: 'padding', themeBorder: 'border'});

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
        // A bar draws the Transparency of its Background through keys of its
        // own (PANEL_TRANSPARENCY_KEYS), not its entries; without the row
        // the opacity could only hide in the colour (fix list F24).
        if (Object.values(PANEL_TRANSPARENCY_KEYS).some(keys => [keys.place, keys.touched].includes(placeId)))
            fields.add('transparency');
        // A setting a style overrides takes Icon Dominant only where it says
        // what that means.
        if (place?.overrides.length && !place.overrides.some(entry => entry.includes('dominantSource')))
            fields.add('noDominant');
    }
    // Each axis of the text alignment has a row of its own, which a part
    // can hide.
    if (fields.has('textAlign'))
        fields.add('textHalign').add('textValign');
    for (const field of [...entry?.part.hiddenFields ?? [], ...entry?.part.stateHiddenFields?.[entry.state] ?? []])
        fields.delete(field);
    return fields;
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
