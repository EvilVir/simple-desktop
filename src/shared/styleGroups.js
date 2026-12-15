// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {
    STYLE_ASSIGNMENTS_KEY,
    STYLE_LIBRARY_KEY,
    librarySet,
    newStyle,
    normalizeStyle,
    parseLibrary,
    serializeLibrary,
    setAssignments,
    splitStyleRef,
    writeAssignments,
} from './styles.js';
import {stylePlace} from './stylePlaces.js';

// The style groups of a set: what the style editor shows. A group is a kind
// of object on the desktop; a part is one kind of thing inside it; a state
// is how that part looks at rest, under the pointer and so on. Each state
// of a part has one style, and that style draws every place it names. The
// set keeps it as the style "<group>-<part>-<state>", and gives it to those
// places while it differs from a new style, so a state left alone keeps the
// look of the original extension.

const N_ = text => text;

export const STYLE_STATES = Object.freeze({
    normal: N_('Normal'),
    running: N_('Running'),
    hover: N_('Hover'),
    pressed: N_('Pressed'),
    active: N_('Active'),
    attention: N_('Attention'),
    touched: N_('Window touching'),
});

const appStates = (...prefixes) => ({
    normal: prefixes.map(prefix => `${prefix}RestIdle`),
    running: prefixes.map(prefix => `${prefix}RestRunning`),
    hover: prefixes.flatMap(prefix => [`${prefix}HoverIdle`, `${prefix}HoverRunning`]),
    pressed: prefixes.flatMap(prefix => [`${prefix}PressedIdle`, `${prefix}PressedRunning`]),
});

const pointerStates = (...prefixes) => ({
    normal: prefixes.map(prefix => `${prefix}Rest`),
    hover: prefixes.map(prefix => `${prefix}Hover`),
    pressed: prefixes.map(prefix => `${prefix}Pressed`),
});

// The highlight of a panel button with a menu. Its own look shows under the
// pointer while the hover state has no style; an open menu shows the pressed
// look.
const scopeHighlightStates = (...scopes) => ({
    hover: scopes.flatMap(scope => [`${scope}HighlightHover`, `${scope}Highlight`]),
    pressed: scopes.map(scope => `${scope}HighlightPressed`),
});

const openStates = prefix => ['Rest', 'Hover', 'Pressed'].map(pointer => `${prefix}Open${pointer}`);

function joinStates(...parts) {
    const states = {};
    for (const part of parts) {
        for (const [state, places] of Object.entries(part))
            states[state] = [...states[state] ?? [], ...places];
    }
    return states;
}

const startMenuApps = appStates('startMenuPinned', 'startMenuApp', 'spotlightResult');
const startMenuAppPrefixes = ['startMenuPinned', 'startMenuApp', 'spotlightResult'];

export const STYLE_GROUPS = Object.freeze([
    {id: 'taskbar', title: N_('Taskbar'), parts: [
        {id: 'bar', title: N_('Bar'), states: {
            normal: ['taskbar', 'dock'],
            touched: ['taskbarTouched', 'dockTouched'],
        }},
    ]},
    {id: 'appButtons', title: N_('Taskbar app, folder and Start menu buttons'), parts: [
        {id: 'buttons', title: N_('Buttons'), states: joinStates(
            appStates('icon', 'topPanelIcon'),
            {
                normal: ['startButtonRest', 'appLabels', 'defaultPanelAppLabels'],
                hover: ['highlightHover', 'defaultPanelHighlightHover', 'startButtonHighlightHover',
                    'startButtonHighlight'],
                pressed: ['highlightPressed', 'defaultPanelHighlightPressed', 'startButtonHighlightPressed'],
                // The open Start button keeps the look of its highlight, as
                // the original extension drew it.
                active: ['highlight', 'defaultPanelHighlight'],
            })},
        {id: 'folderIcons', title: N_('Folders'), states: {normal: ['folderIcon']}},
        {id: 'attention', title: N_('Attention'), states: {normal: ['attention']}},
        {id: 'indicators', title: N_('Indicators'), states: {
            running: ['indicatorRunning'],
            active: ['indicatorFocused'],
        }},
        {id: 'badges', title: N_('Badges'), states: {normal: ['notificationBadges']}},
        {id: 'progress', title: N_('Progress'), states: {normal: ['progressBars']}},
    ]},
    {id: 'otherButtons', title: N_('Taskbar other buttons'), parts: [
        {id: 'buttons', title: N_('Buttons'), states: joinStates(
            pointerStates('menuButton', 'plainButton'),
            {active: openStates('menuButton')},
            scopeHighlightStates('clock', 'system', 'tray', 'folderMenu'))},
    ]},
    {id: 'showDesktop', title: N_('Show desktop button'), parts: [
        {id: 'line', title: N_('Line'), states: {normal: ['showDesktop']}},
    ]},
    {id: 'appPopups', title: N_('Folder, overflow and tray popups'), parts: [
        {id: 'popups', title: N_('Popups'), states: {normal: ['folderPopupPopup', 'trayPopup']}},
        {id: 'titles', title: N_('Titles'), states: {normal: ['folderPopupTitle']}},
        {id: 'items', title: N_('Items'), states: joinStates(
            appStates('folderItem'),
            {
                normal: ['folderPopupIcon'],
                hover: ['folderPopupHighlightHover'],
                pressed: ['folderPopupHighlightPressed'],
                active: ['folderPopupHighlight'],
                attention: ['folderItemAttention'],
            })},
        // Tray items keep the look of the stylesheet while folder items
        // take a style, as in the original extension.
        {id: 'trayItems', title: N_('Tray items'), states: joinStates(
            pointerStates('trayItem'),
            {active: openStates('trayItem')})},
    ]},
    {id: 'startMenu', title: N_('Start menu and Spotlight popups'), parts: [
        {id: 'popups', title: N_('Popups'), states: {normal: ['startMenuPopup', 'spotlightPopup']}},
        {id: 'apps', title: N_('Applications'), states: joinStates(startMenuApps, {
            hover: startMenuAppPrefixes.map(prefix => `${prefix}HoverFocused`),
            pressed: startMenuAppPrefixes.map(prefix => `${prefix}PressedFocused`),
            active: startMenuAppPrefixes.map(prefix => `${prefix}RestFocused`),
            attention: startMenuAppPrefixes.map(prefix => `${prefix}Attention`),
        })},
        {id: 'buttons', title: N_('Buttons'),
            states: pointerStates('startMenuNav', 'startMenuFooter', 'startMenuCategory')},
        {id: 'search', title: N_('Search box'), states: {
            normal: ['startMenuSearchRest'],
            hover: ['startMenuSearchHover'],
            active: ['startMenuSearchFocused'],
        }},
        {id: 'headings', title: N_('Headings'), states: {normal: ['startMenuHeading']}},
    ]},
    {id: 'windowPopups', title: N_('Window popups'), parts: [
        {id: 'popups', title: N_('Popups'), states: {normal: ['previewPopup', 'gridAltTabPopup']}},
        {id: 'titles', title: N_('Titles'), states: {normal: ['previewTitle', 'altTabTitle']}},
        {id: 'cards', title: N_('Window cards'), states: {
            normal: ['previewItemRest', 'altTabItemRest'],
            hover: ['previewHighlight', 'gridAltTabHighlight'],
            pressed: ['previewItemPressed', 'altTabItemPressed'],
            attention: ['previewItemAttention', 'altTabItemAttention'],
        }},
    ]},
    {id: 'volume', title: N_('Volume popover'), parts: []},
    {id: 'tooltips', title: N_('Tooltips'), parts: [
        {id: 'tooltips', title: N_('Tooltips'), states: {normal: ['tooltipPopup']}},
    ]},
    {id: 'menus', title: N_('Menu popups'), parts: [
        {id: 'popups', title: N_('Popups'), states: {normal: ['folderMenuPopup', 'popups']}},
    ]},
    {id: 'separators', title: N_('Separators'), parts: []},
]);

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

// The fields of a style the places of a state draw with.
export function groupStyleFields(id) {
    const fields = new Set();
    for (const placeId of groupStyle(id)?.places ?? []) {
        const place = stylePlace(placeId);
        for (const [, field] of place?.entries ?? [])
            fields.add(field.startsWith('element:') ? field.slice('element:'.length) : field);
        for (const [, field, condition] of place?.overrides ?? [])
            fields.add(field).add(condition);
        // A setting a style overrides takes Icon Dominant only where it says
        // what that means.
        if (place?.overrides.length && !place.overrides.some(entry => entry.includes('dominantSource')))
            fields.add('noDominant');
    }
    return fields;
}

// Whether a style looks like a new one, whatever its name.
export function isEmptyStyle(style) {
    return JSON.stringify({...normalizeStyle(style), name: ''}) === JSON.stringify(newStyle(''));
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
    if (storedSets.some(set => !isGroupSet(set)))
        settings.set_string(STYLE_LIBRARY_KEY, serializeLibrary(library));

    const refs = Object.values(settings.get_value(STYLE_ASSIGNMENTS_KEY).deepUnpack())
        .map(splitStyleRef).filter(Boolean);
    if (refs.every(({styleId}) => groupStyle(styleId)))
        return;

    const counts = new Map();
    for (const {setRef} of refs)
        counts.set(setRef, (counts.get(setRef) ?? 0) + 1);
    const [setRef] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? [];
    const set = librarySet(library, setRef);
    writeAssignments(settings, set ? setAssignments(setRef, set) : {});
}
