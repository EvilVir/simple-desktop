// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The settings that became options of the styles (styleOptions.js) have no
// control of their own any more. This moves the values the desktop stores
// into the set in use, once for each setting, and gives the stored setting
// its default back. A set keeping them among its settings converts when it
// is read (styles.js:normalizeSet).

import {defaultPanelWindowSettingKey} from './defaultPanelWindowSettings.js';
import {OPTION_OVERRIDE_LOCKS} from './stylePlaces.js';
import {setInUse} from './stylePartMigration.js';
import {RETIRED_ATTENTION_SETTINGS} from './windowAttentionSettings.js';
import {ICON_SIZE_NORMAL_STYLE, RETIRED_ICON_SIZE_KEY, retiredIconSize} from './styleIconSize.js';
import {LEGACY_EFFECT_KEYS, LEGACY_EFFECT_SETTING_KEYS, legacyHighlightEffect} from './legacyHighlightEffect.js';
import {
    OPTION_KEYS,
    RETIRED_HIGHLIGHT_KEYS,
    STYLE_OPTIONS_MIGRATED_KEY,
    THEME_LOCKED_KEYS,
    validOptionValue,
} from './styleOptions.js';
import {
    FOLDER_HIGHLIGHT_KEY,
    STYLE_ASSIGNMENTS_KEY,
    STYLE_LIBRARY_KEY,
    fadeOnlyColors,
    giveOption,
    giveStatesEffect,
    hideFolderHighlights,
    layeredBackgrounds,
    librarySet,
    migrateAttentionValues,
    migratedSet,
    newStyle,
    parseLibrary,
    putSet,
    serializeLibrary,
    setAssignments,
    writeAssignments,
} from './styles.js';

// The retired Match Application Highlight switch: the other buttons of the
// panel follow the application highlight as by its default
// (panelButtonStateStyle.js:panelButtonsFollowAppHighlight).
const RETIRED_FOLLOW_HIGHLIGHT_KEYS = Object.freeze([
    'panel-buttons-follow-app-highlight',
    'default-panel-buttons-follow-app-highlight',
]);

export function migrateStyleOptions(settings) {
    migrateFolderHighlight(settings);
    for (const key of [...RETIRED_FOLLOW_HIGHLIGHT_KEYS, ...RETIRED_HIGHLIGHT_KEYS]) {
        if (settings.get_user_value(key))
            settings.reset(key);
    }
    const done = new Set(settings.get_strv(STYLE_OPTIONS_MIGRATED_KEY));
    migrateRetiredEffect(settings, done);
    migrateRetiredAttention(settings);
    migrateRetiredIconSize(settings);
    // Under the Windows XP, Windows 10 and macOS Dock modes their settings
    // are the mode's; they move once the mode is off.
    const locked = OPTION_OVERRIDE_LOCKS.some(key => settings.get_boolean(key));
    const keys = OPTION_KEYS.filter(key => !done.has(key) && !(locked && THEME_LOCKED_KEYS.has(key)));
    if (!keys.length)
        return;

    const moved = {};
    for (const key of keys) {
        const value = settings.get_user_value(key);
        if (!value || value.equal(settings.get_default_value(key)))
            continue;
        const unpacked = value.deepUnpack();
        if (validOptionValue(key, unpacked))
            moved[key] = unpacked;
    }

    if (Object.keys(moved).length) {
        editSetInUse(settings, styles => {
            for (const [key, value] of Object.entries(moved))
                giveOption(styles, key, value);
        });
    }

    for (const key of Object.keys(moved)) {
        for (const target of new Set([key, defaultPanelWindowSettingKey(key)]))
            settings.reset(target);
    }
    settings.set_strv(STYLE_OPTIONS_MIGRATED_KEY, [...done, ...keys]);
}

// Changes the styles of the set in use (a new set when there is none), and
// gives the places of the styles it added those styles.
function editSetInUse(settings, change) {
    let library = parseLibrary(settings.get_string(STYLE_LIBRARY_KEY));
    let setRef = setInUse(settings);
    if (!librarySet(library, setRef)) {
        const created = migratedSet(library, 'myLook', 'My look');
        library = created.library;
        setRef = created.ref;
    }
    const set = librarySet(library, setRef);
    const styles = {...set.styles};
    change(styles);
    library = putSet(library, setRef, {...set, styles});
    settings.set_string(STYLE_LIBRARY_KEY, serializeLibrary(library));
    const assignments = {...settings.get_value(STYLE_ASSIGNMENTS_KEY).deepUnpack()};
    for (const [place, ref] of Object.entries(setAssignments(setRef, librarySet(library, setRef))))
        assignments[place] ??= ref;
    writeAssignments(settings, assignments);
}

// The Hover and Focus Effect of before (legacyHighlightEffect.js) stored on
// the desktop: the value of the bar in use, with its options, goes to the
// states of the set in use that drew it; then every key of before is
// reset. A value that already moved into the set as an option of its bar
// (STYLE_OPTIONS_MIGRATED_KEY) is the set's, which converts when it is
// read (styles.js:normalizeSet), so the desktop key is only reset.
function migrateRetiredEffect(settings, done) {
    const keys = LEGACY_EFFECT_SETTING_KEYS
        .filter(key => settings.settings_schema.has_key(key) && settings.get_user_value(key));
    if (!keys.length)
        return;
    const moved = Object.values(LEGACY_EFFECT_KEYS).some(key => done.has(key));
    const bars = settings.get_boolean('dock-mode') ? ['dock', 'taskbar'] : ['taskbar', 'dock'];
    const effect = moved ? null
        : legacyHighlightEffect(key => keys.includes(key) ? settings.get_user_value(key).deepUnpack() : undefined, bars);
    if (effect)
        editSetInUse(settings, styles => {
            // The set was converted without the effect (styles.js:normalizeSet).
            const layered = layeredBackgrounds(styles);
            giveStatesEffect(styles, effect);
            fadeOnlyColors(styles, layered);
        });
    for (const key of keys)
        settings.reset(key);
}

// A desktop that turned the retired Highlight Items switch off before it
// moved into the styles gets item styles that draw no highlight.
function migrateFolderHighlight(settings) {
    const value = settings.get_user_value(FOLDER_HIGHLIGHT_KEY);
    if (!value)
        return;
    if (!value.deepUnpack())
        editSetInUse(settings, hideFolderHighlights);
    settings.reset(FOLDER_HIGHLIGHT_KEY);
}

// A desktop that kept the retired Mark the Icon settings or the animation of
// every icon gets them in the Attention styles of the set in use.
function migrateRetiredAttention(settings) {
    const values = {};
    for (const key of Object.values(RETIRED_ATTENTION_SETTINGS)) {
        const value = settings.get_user_value(key);
        if (value)
            values[key] = value.deepUnpack();
    }
    const keys = Object.keys(values);
    if (!keys.length)
        return;
    const probe = {};
    migrateAttentionValues(probe, key => values[key]);
    if (Object.keys(probe).length)
        editSetInUse(settings, styles => migrateAttentionValues(styles, key => values[key]));
    for (const key of keys)
        settings.reset(key);
}

// A desktop that kept the icon size of the other buttons as a setting gets
// it as the Normal icon size of the set in use (styleIconSize.js); 0, the
// theme's size, is the default there.
function migrateRetiredIconSize(settings) {
    const value = settings.get_user_value(RETIRED_ICON_SIZE_KEY);
    if (!value)
        return;
    const size = value.deepUnpack();
    if (size > 0) {
        editSetInUse(settings, styles => {
            styles[ICON_SIZE_NORMAL_STYLE] = {...styles[ICON_SIZE_NORMAL_STYLE] ?? newStyle(''),
                iconSize: retiredIconSize(size)};
        });
    }
    settings.reset(RETIRED_ICON_SIZE_KEY);
}
