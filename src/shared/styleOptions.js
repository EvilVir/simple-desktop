// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The options of a style: settings of a part that are not about its colors,
// such as its size, its spacing or the shape of the running indicators,
// kept in the style as {key: value} so each set has its own and the editor
// previews them live. A style that leaves an option out keeps the stored
// setting, which has no control of its own any more and so draws its
// default once styleOptionMigration.js moved it into the sets. The style
// backend lets an option win over the stored setting
// (styleKeyBackend.js:_resolveOverrides).
//
// The options of a part are on pages, one subpage of the style editor each,
// listed by '<group>-<part>' in the files of styleOptionPages/. A page is
//   {id, title, state = 'normal', bars = false, lead = false,
//    alwaysExpander = false, groups: [{title, options}]}
// and its options live in the style of that state of the part, whichever
// state the editor shows. With bars, the editor has a Taskbar | Dock switch
// and an option's dock field names the keys the dock uses instead. A lead
// page shows first, and only, while its state is edited. A page of one
// option shows that option in place of a section, unless alwaysExpander.
//
// Each option: its setting key, a title, an optional subtitle, and a kind:
// - choice: one of choices, each [value, label];
// - int: an integer from lower to upper;
// - color: '' for the automatic color, else a color; its transparency may name
//   an option of kind color-transparency listed after it, else the slider sets
//   the alpha of the color. automaticHidden: the automatic color draws nothing
//   the slider could fade;
// - plain-color: a color;
// - source-color: a color, used while the boolean option followKey is off;
// - color-source: like color, with the choices of the source of the color
//   in the setting of its first relatedKeys entry (the Spark color);
// - color-transparency: the slider of a color with a transparency in a key
//   of its own (sliderOption.js:colorTransparencyOption);
// - auto-int: automatic (the value of auto) or an integer from lower to
//   upper;
// - bool: on or off;
// - switch: on or off, with the options of children shown while on;
// - switch-int: an integer from lower to upper, used while the boolean
//   option enabledKey is on;
// - theme: System, Light or Dark: the string key holds 'light' or 'dark'
//   and the boolean followKey follows the system;
// - any other kind: a row of styleOptionRows.js's registered kinds, with a
//   valid(value) function of the option checking a value. A row can edit
//   relatedKeys ({key, valid} descriptors) alongside its main key.
// Optional fields: visible(value), whether the row shows, with the stored
// settings it reads that other pages change (visibleKeys); dock ({key, enabledKey, followKey} on a page with bars),
// bars (['taskbar'] or ['dock'] to show the option on one bar only),
// chosenKey, the key of the record of a size the fit of icons and bar
// changed (chosenSizes.js); it has no row and setSizeFit.js writes it.

import {validSizeRecord} from './chosenSizes.js';
import {STYLE_GROUPS} from './styleGroupData.js';
import {barOption, barShows} from './styleOptionBars.js';
import {PAGES as APP_BUTTON_PAGES} from './styleOptionPages/appButtons.js';
import {PAGES as APP_POPUP_PAGES} from './styleOptionPages/appPopups.js';
import {PAGES as OTHER_BUTTON_PAGES} from './styleOptionPages/otherButtons.js';
import {PAGES as START_MENU_PAGES} from './styleOptionPages/startMenu.js';
import {PAGES as TASKBAR_PAGES} from './styleOptionPages/taskbar.js';
import {PAGES as WINDOW_POPUP_PAGES} from './styleOptionPages/windowPopups.js';

export {FOLDER_ICON_STYLE_CHOICES} from './folderIconStyles.js';

const PART_PAGES = Object.freeze({
    ...TASKBAR_PAGES,
    ...APP_BUTTON_PAGES,
    ...OTHER_BUTTON_PAGES,
    ...APP_POPUP_PAGES,
    ...START_MENU_PAGES,
    ...WINDOW_POPUP_PAGES,
});

// The settings the Windows XP, Windows 10 and macOS Dock modes write: while
// one of them is on (stylePlaces.js:OPTION_OVERRIDE_LOCKS) its values win
// over the options of a style.
export const THEME_LOCKED_KEYS = new Set([
    'activities-button-position', 'animate-appicon-hover-animation-type', 'app-alignment',
    'clock-position', 'combine-app-buttons-mode', 'dock-floating', 'dock-panel-mode', 'dock-panel-theme',
    'dock-panel-theme-follow-system', 'dock-position', 'focused-app-visible', 'hide-app-labels',
    'icon-edge-padding', 'icon-size', 'icon-spacing', 'panel-button-padding', 'panel-height',
    'panel-height-follow-icon-size', 'panel-position', 'panel-theme', 'panel-theme-follow-system',
    'running-indicator-position', 'running-indicator-size', 'running-indicator-style',
    'show-desktop-button-position', 'show-location-separator', 'show-pinned-app-separator',
    'show-start-button-separator', 'start-button-custom-icon', 'start-button-padding', 'start-button-position',
    'start-menu-follow-panel-transparency',
]);

export {barOption, barShows};

// The option keys moved into the styles once (styleOptionMigration.js). One
// list for every mode: a mode profile that held it brought back an older
// list, or a new mode reset it, and the next settings moved what the mode
// had stored (Windows 10's Start logo, icon size and spacing) into the set
// in use (N38).
export const STYLE_OPTIONS_MIGRATED_KEY = 'style-options-migrated';

function partOf(groupId, partId) {
    return STYLE_GROUPS.find(group => group.id === groupId)?.parts.find(part => part.id === partId) ?? null;
}

// The option pages of a part, each with its state filled in.
export function partOptionPages(groupId, partId) {
    return (PART_PAGES[`${groupId}-${partId}`] ?? []).map(page => ({state: 'normal', bars: false, ...page}));
}

// The option pages a state of a part shows after its look: only those of
// that state, as the style of the state holds what their rows write, so
// its Reset to Defaults undoes them all. A page of Normal on the other
// states wrote into Normal from there (fix list F46).
export function stateOptionPages(groupId, partId, state) {
    return partOptionPages(groupId, partId).filter(page => !page.lead && page.state === state);
}

// The place whose style holds the options of a state of a part: the first
// place of the state.
function optionPlace(groupId, partId, state) {
    return partOf(groupId, partId)?.states[state]?.[0] ?? null;
}

// Every option of a list, with its dock variant and its children.
function flatOptions(options) {
    return options.flatMap(option => [
        option,
        ...option.dock ? [barOption(option, 'dock')] : [],
        ...flatOptions(option.children ?? []),
    ]);
}

const PAGE_LIST = Object.entries(PART_PAGES).flatMap(([id, pages]) => {
    const [groupId, partId] = id.split('-');
    return pages.map(page => ({groupId, partId, state: page.state ?? 'normal', page}));
});

// The places that hold options, each with the keys of its options.
const PLACE_KEYS = new Map();

// Each option by key, with the switch of a switch-int and the follow switch
// of a theme as bool options.
const OPTIONS = new Map();

for (const {groupId, partId, state, page} of PAGE_LIST) {
    const place = optionPlace(groupId, partId, state);
    if (!place)
        throw new Error(`No place for the options of ${groupId}-${partId}-${state}`);
    const keys = PLACE_KEYS.get(place) ?? new Set();
    PLACE_KEYS.set(place, keys);
    for (const option of flatOptions(page.groups.flatMap(group => group.options))) {
        const entries = [[option.key, option], ...(option.relatedKeys ?? []).map(related => [related.key, related])];
        if (option.enabledKey)
            entries.push([option.enabledKey, {key: option.enabledKey, kind: 'bool'}]);
        if (option.followKey)
            entries.push([option.followKey, {key: option.followKey, kind: 'bool'}]);
        if (option.chosenKey)
            entries.push([option.chosenKey, {key: option.chosenKey, kind: 'size-record'}]);
        for (const [key, entry] of entries) {
            if (OPTIONS.has(key))
                throw new Error(`The option ${key} is on two pages`);
            OPTIONS.set(key, entry);
            keys.add(key);
        }
    }
}

// The style of a set that holds each option key: '<group>-<part>-<state>'.
const KEY_STYLE_IDS = new Map();
for (const {groupId, partId, state} of PAGE_LIST) {
    for (const key of PLACE_KEYS.get(optionPlace(groupId, partId, state)))
        KEY_STYLE_IDS.set(key, `${groupId}-${partId}-${state}`);
}

export function optionStyleId(key) {
    return KEY_STYLE_IDS.get(key) ?? null;
}

// The places that hold options.
export const OPTION_PLACE_IDS = Object.freeze([...PLACE_KEYS.keys()]);

// Whether a place holds options.
export function placeOptions(placeId) {
    return PLACE_KEYS.has(placeId);
}

// The keys of the options a place holds.
export function placeOptionKeys(placeId) {
    return [...PLACE_KEYS.get(placeId) ?? []];
}

// Every option key, for the backend.
export const OPTION_KEYS = Object.freeze([...OPTIONS.keys()]);
const OPTION_KEY_SET = new Set(OPTION_KEYS);

export function isOptionKey(key) {
    return OPTION_KEY_SET.has(key);
}

// The keys an option writes together.
export function optionKeys(option) {
    return [option.key, option.enabledKey, option.followKey, ...(option.relatedKeys ?? []).map(related => related.key)]
        .filter(Boolean);
}

const COLOR_PATTERN = /^(rgba?\([\d\s.,]+\)|#[\da-fA-F]{3,8})$/;

function validOption(option, value) {
    if (option.valid)
        return option.valid(value);
    switch (option.kind) {
    case 'choice':
        return option.choices.some(([choice]) => choice === value);
    case 'int':
    case 'color-transparency':
    case 'switch-int':
    case 'off-slider':
        return Number.isInteger(value) && value >= option.lower && value <= option.upper;
    case 'bool':
    case 'switch':
        return typeof value === 'boolean';
    case 'auto-int':
        return value === option.auto ||
            (Number.isInteger(value) && value >= option.lower && value <= option.upper);
    case 'color':
    case 'color-source':
        return value === '' || (typeof value === 'string' && COLOR_PATTERN.test(value));
    case 'plain-color':
    case 'source-color':
        return typeof value === 'string' && COLOR_PATTERN.test(value);
    case 'theme':
        return value === 'light' || value === 'dark';
    case 'size-record':
        return validSizeRecord(value) && value.length > 0;
    default:
        return false;
    }
}

// Options that became others: the value of the old key goes to each new
// key the style does not hold yet. The miniature's longest edge limit
// became a height and a width limit.
const SPLIT_OPTIONS = Object.freeze({
    'window-preview-miniature-max-size': ['window-preview-miniature-max-height', 'window-preview-miniature-max-width'],
});

// The highlight strengths of the retired Classic effect, hover and pressed
// (None drew with them too), the Classic focus opacity, the Focus Highlight
// Strength and the Classic hover, pressed and focus colours, with their
// default-panel twins. The transparency and colours of the styles replaced
// them (user decisions 2026-12-19), so highlights draw at 100 %. The schemas keep them
// only so that styleOptionMigration.js can reset a stored value; sets drop
// them (styles.js:UNCARRIED_KEYS, normalizeOptions keeps known options only).
export const RETIRED_HIGHLIGHT_KEYS = Object.freeze([
    'classic-highlight-appicon-hover-opacity',
    'classic-highlight-appicon-pressed-opacity',
    'classic-focus-highlight-opacity',
    'glass-focus-highlight-opacity',
    'classic-highlight-appicon-hover-background-color',
    'classic-highlight-appicon-pressed-background-color',
    'classic-focus-highlight-color',
].flatMap(key => [key, `default-panel-window-${key}`]));

// A copy of the options of a style holding only known, valid values.
export function normalizeOptions(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw))
        return {};
    raw = {...raw};
    for (const [from, keys] of Object.entries(SPLIT_OPTIONS)) {
        if (!(from in raw))
            continue;
        for (const key of keys)
            raw[key] ??= raw[from];
        delete raw[from];
    }
    return Object.fromEntries(Object.entries(raw).filter(([key, value]) =>
        OPTIONS.has(key) && validOption(OPTIONS.get(key), value)));
}

// Whether a value suits an option key.
export function validOptionValue(key, value) {
    return OPTIONS.has(key) && validOption(OPTIONS.get(key), value);
}
