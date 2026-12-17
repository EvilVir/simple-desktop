// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The settings that became options of the styles (styleOptions.js) have no
// control of their own any more. This moves the values the desktop stores
// into the set in use, once for each setting, and gives the stored setting
// its default back. A set keeping them among its settings converts when it
// is read (styles.js:normalizeSet).

import {defaultPanelWindowSettingKey} from './defaultPanelWindowSettings.js';
import {SETTING_OVERRIDE_LOCKS} from './stylePlaces.js';
import {setInUse} from './stylePartMigration.js';
import {OPTION_KEYS, THEME_LOCKED_KEYS, optionStyleId, validOptionValue} from './styleOptions.js';
import {
    FOLDER_HIGHLIGHT_KEY,
    STYLE_ASSIGNMENTS_KEY,
    STYLE_LIBRARY_KEY,
    addSet,
    hideFolderHighlights,
    librarySet,
    newStyle,
    parseLibrary,
    putSet,
    serializeLibrary,
    setAssignments,
    writeAssignments,
} from './styles.js';

export const STYLE_OPTIONS_MIGRATED_KEY = 'style-options-migrated';

export function migrateStyleOptions(settings) {
    migrateFolderHighlight(settings);
    const done = new Set(settings.get_strv(STYLE_OPTIONS_MIGRATED_KEY));
    // Under the Windows XP and macOS Dock themes their settings are the
    // theme's; they move once the theme is off.
    const locked = SETTING_OVERRIDE_LOCKS.some(key => settings.get_boolean(key));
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
            for (const [key, value] of Object.entries(moved)) {
                const id = optionStyleId(key);
                const style = styles[id] ?? newStyle('');
                if (!(key in style.options))
                    styles[id] = {...style, options: {...style.options, [key]: value}};
            }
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
        const created = addSet(library, {name: 'My look'});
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
