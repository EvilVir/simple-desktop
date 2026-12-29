// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import GLib from 'gi://GLib';
import Pango from 'gi://Pango';

import {defaultPanelWindowSettingKey} from './defaultPanelWindowSettings.js';
import {groupStyle} from './styleGroups.js';
import {SETTING_OVERRIDE_LOCKS, STYLE_PLACES} from './stylePlaces.js';
import {
    STYLE_ASSIGNMENTS_KEY,
    STYLE_LIBRARY_KEY,
    isEmptyStyle,
    librarySet,
    listSets,
    migratedSet,
    parseLibrary,
    putSet,
    serializeLibrary,
    splitStyleRef,
    styleRef,
    takeWholeBackgrounds,
    writeAssignments,
} from './styles.js';
import {parseColor} from './surfaceStyle.js';

// The running indicator and badge colors were settings of their own. They
// are parts of the style sets now, and the stored keys, which have no
// control left, draw their default (see styleKeyBackend.js). This moves the
// colors a desktop or a set still stores into part styles. The progress bar
// colors are options again, which styleOptionMigration.js moves.

const twins = key => [...new Set([key, defaultPanelWindowSettingKey(key)])];
const overridePlaces = STYLE_PLACES.filter(place => place.overrides.length);
const MOVED_KEYS = [...new Set(overridePlaces.flatMap(place =>
    place.overrides.map(([key]) => key)))];
const STORED_KEYS = [...new Set(MOVED_KEYS.flatMap(twins))];
const LOCKED_KEYS = new Set(overridePlaces.filter(place => place.locked)
    .flatMap(place => place.overrides.flatMap(([key]) => twins(key))));
const BADGE_KEYS = overridePlaces.find(place => place.id === 'notificationBadges')
    .overrides.map(([key]) => key);

function solid(text) {
    const color = parseColor(String(text));
    return color
        ? {source: 'custom', color: `rgb(${color[0]},${color[1]},${color[2]})`,
            transparency: Math.round((1 - color[3]) * 100)}
        : null;
}

// The color with its own alpha.
function picked(text) {
    return parseColor(String(text)) ? {source: 'custom', color: String(text)} : null;
}

function badgeFont(description, size) {
    const font = {family: null, size, weight: null, italic: false};
    if (description === null)
        return font;

    const parsed = Pango.FontDescription.from_string(description);
    const fields = parsed.get_set_fields();
    if (fields & Pango.FontMask.FAMILY)
        font.family = parsed.get_family();
    if (fields & Pango.FontMask.WEIGHT)
        font.weight = Math.min(900, Math.max(100, Math.round(parsed.get_weight() / 100) * 100));
    if (fields & Pango.FontMask.STYLE)
        font.italic = parsed.get_style() !== Pango.Style.NORMAL;
    return font;
}

// The part styles of stored values: value(key) reads a value or its
// default, and stored(key) tells whether it was set. A style has one look,
// so the indicators take the values of the panel theme in use.
function partStyles(value, stored, light) {
    const themed = key => light ? `${key}-light` : key;
    const styles = {};
    const indicatorKeys = ['custom-indicator-colors-enabled', 'focused-indicator-color',
        'unfocused-indicator-color'].map(themed);
    if ([...indicatorKeys, 'match-icon-color'].some(stored)) {
        if (value(themed('custom-indicator-colors-enabled'))) {
            const active = solid(value(themed('focused-indicator-color')));
            const running = solid(value(themed('unfocused-indicator-color')));
            if (active)
                styles['appButtons-indicators-active'] = {background: active};
            if (running)
                styles['appButtons-indicators-running'] = {background: running};
        } else if (value('match-icon-color')) {
            for (const state of ['active', 'running'])
                styles[`appButtons-indicators-${state}`] = {background: {source: 'dominant'}};
        }
    }

    const badge = name => value(`notification-badge-${name}`);
    const background = picked(badge('color'));
    if (BADGE_KEYS.some(stored) && background) {
        const gradient = picked(badge('gradient-color'));
        const border = picked(badge('border-color'));
        const text = picked(badge('text-color'));
        styles['appButtons-badges-normal'] = {
            background: {
                ...background,
                transparency: badge('transparency'),
                gradient: {
                    enabled: badge('gradient-enabled') && Boolean(gradient),
                    source: 'custom',
                    color: gradient?.color ?? background.color,
                    angle: badge('gradient-angle'),
                    midpoint: badge('gradient-midpoint'),
                },
            },
            blur: {enabled: badge('blur-enabled'), radius: badge('blur-radius'), mode: 'static'},
            border: badge('border-enabled') && border
                ? {...border, width: badge('border-width'), transparency: badge('border-transparency')} : {source: 'theme'},
            text: stored('notification-badge-text-color') && text ? text : {source: 'theme'},
            font: badgeFont(badge('custom-font-enabled') ? badge('font') : null,
                badge('custom-font-size-enabled') ? badge('font-size') : null),
        };
    }
    // The stored Transparency of a badge fades only its colour.
    takeWholeBackgrounds(styles);
    return styles;
}

// The stored key a value comes from: the taskbar and the application buttons
// of the GNOME panel (defaultPanelWindowSettings.js) keep a copy each, and one
// style draws both, so the copy of the bar in use goes first.
function storedKey(key, has, defaultPanel) {
    const keys = twins(key).filter(has);
    return (defaultPanel ? keys.at(-1) : keys[0]) ?? key;
}

// A set with the part styles it lacks.
function withStyles(set, styles) {
    const added = Object.entries(styles).filter(([id]) => !set.styles[id] || isEmptyStyle(set.styles[id]));
    return added.length ? {set: {...set, styles: {...set.styles, ...Object.fromEntries(added)}}, added} : null;
}

// The set the desktop uses most styles of.
export function setInUse(settings) {
    const counts = new Map();
    for (const ref of Object.values(settings.get_value(STYLE_ASSIGNMENTS_KEY).deepUnpack())) {
        const setRef = splitStyleRef(ref)?.setRef;
        if (setRef)
            counts.set(setRef, (counts.get(setRef) ?? 0) + 1);
    }
    return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

// The part styles moved here, in the order of the card.
const PART_STYLE_IDS = ['appButtons-indicators-running', 'appButtons-indicators-active',
    'appButtons-badges-normal', 'appButtons-progress-normal'];

// The library with the colors its sets store among their settings moved into
// part styles; settings only gives the defaults. An imported set needs this too.
export function moveSetColors(library, settings) {
    for (const {ref, set, builtin, changed} of listSets(library)) {
        if (builtin && !changed)
            continue;

        const moved = STORED_KEYS.filter(key => key in set.settings);
        if (!moved.length)
            continue;

        const source = key => storedKey(key, copy => copy in set.settings, set.settings['default-gnome-panel'] === 'true');
        const value = key => source(key) in set.settings
            ? GLib.Variant.parse(settings.get_default_value(key).get_type(), set.settings[source(key)], null, null).deepUnpack()
            : settings.get_default_value(key).deepUnpack();
        const styles = partStyles(value, key => source(key) in set.settings, set.settings['panel-theme'] === "'light'");
        const next = withStyles(set, styles)?.set ?? set;
        const kept = Object.fromEntries(Object.entries(next.settings).filter(([key]) => !moved.includes(key)));
        library = putSet(library, ref, {...next, settings: kept});
    }
    return library;
}

export function migrateStyleParts(settings) {
    const before = settings.get_string(STYLE_LIBRARY_KEY);
    let library = parseLibrary(before);
    let setRef = setInUse(settings);

    // The colors the desktop stores go to the set in use, as they show now.
    // Under the Windows XP and macOS Dock themes the indicator colors are
    // the theme's.
    const locked = SETTING_OVERRIDE_LOCKS.some(key => settings.get_boolean(key));
    const defaultPanel = settings.get_boolean('default-gnome-panel');
    const source = key => storedKey(key, copy => settings.get_user_value(copy) !== null, defaultPanel);
    const isSet = key => {
        const value = settings.get_user_value(source(key));
        return value !== null && !value.equal(settings.get_default_value(key));
    };
    const stored = STORED_KEYS.filter(key =>
        (!locked || !LOCKED_KEYS.has(key)) && settings.get_user_value(key) !== null);
    const liveValue = key => (settings.get_user_value(source(key)) ?? settings.get_default_value(key)).deepUnpack();
    const liveStyles = stored.length
        ? partStyles(liveValue, key => stored.includes(source(key)) && isSet(key), settings.get_string('panel-theme') === 'light')
        : {};
    if (Object.keys(liveStyles).length) {
        if (!librarySet(library, setRef)) {
            const created = migratedSet(library, 'myColors', 'My colors');
            library = created.library;
            setRef = created.ref;
        }
        const result = withStyles(librarySet(library, setRef), liveStyles);
        if (result)
            library = putSet(library, setRef, result.set);
    }

    library = moveSetColors(library, settings);

    const text = serializeLibrary(library);
    if (text !== serializeLibrary(parseLibrary(before)))
        settings.set_string(STYLE_LIBRARY_KEY, text);

    // The places of the part styles of the set in use use them.
    const set = librarySet(library, setRef);
    if (set) {
        const assignments = settings.get_value(STYLE_ASSIGNMENTS_KEY).deepUnpack();
        const next = {...assignments};
        for (const id of PART_STYLE_IDS.filter(id => set.styles[id] && !isEmptyStyle(set.styles[id]))) {
            for (const place of groupStyle(id).places)
                next[place] ??= styleRef(setRef, id);
        }
        if (Object.keys(next).length !== Object.keys(assignments).length)
            writeAssignments(settings, next);
    }

    for (const key of stored)
        settings.reset(key);
}
