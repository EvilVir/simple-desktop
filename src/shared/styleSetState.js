// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import GLib from 'gi://GLib';

import {emptiedSetRef, forgetEverywhere, leaveEmptiedSet} from './styleEverywhere.js';
import {SETTING_OVERRIDE_LOCKS} from './stylePlaces.js';
import {
    SET_THEME_KEY_NAMES,
    STYLE_ASSIGNMENTS_KEY,
    STYLE_LIBRARY_KEY,
    STYLE_PREVIEW_KEY,
    applySet,
    applySetTheme,
    captureSettings,
    isCarriedKey,
    isSetInUse,
    keepSizes,
    librarySet,
    parseAssignments,
    parseLibrary,
    putSet,
    readAssignments,
    restoreSet,
    sameValue,
    serializeLibrary,
    setAssignments,
    shownSizes,
    splitStyleRef,
    writeAssignments,
} from './styles.js';

// While the preferences show a set that is not in use, the desktop shows its
// styles and its theme. STYLE_PREVIEW_KEY holds that preview: the set shown,
// the styles the desktop had before and the user's own theme settings
// (themeValues), as JSON, or '' when there is none. Whoever ends the preview
// puts those back, also after the preferences were killed. A marker stored
// before previews showed the theme has no theme values; its end leaves the
// theme alone.
export {STYLE_PREVIEW_KEY};

const TRANSITION_KEY = 'panel-profile-transition';

const CAPTURE_DELAY = 500;

export function readPreview(settings) {
    const text = settings.get_string(STYLE_PREVIEW_KEY);
    if (!text)
        return null;
    try {
        const preview = JSON.parse(text);
        return typeof preview?.ref === 'string' && preview.restore && typeof preview.restore === 'object'
            ? preview : null;
    } catch {
        return null;
    }
}

// The user's own values of the theme settings a set names (styles.js:
// applySetTheme), each printed, or null where the user set none.
function themeValues(settings) {
    return Object.fromEntries(SET_THEME_KEY_NAMES.filter(key => settings.settings_schema.has_key(key))
        .map(key => [key, settings.get_user_value(key)?.print(true) ?? null]));
}

function parsedValue(settings, key, text) {
    try {
        return GLib.Variant.parse(new GLib.VariantType(settings.get_default_value(key).get_type_string()),
            text, null, null);
    } catch {
        return null;
    }
}

// Puts the user's theme settings back as themeValues read them, unset ones
// included. Under the Windows XP and macOS Dock looks the theme is the
// look's: a preview did not change it, and the look may have written its
// own since.
function restoreThemeValues(settings, values) {
    if (SETTING_OVERRIDE_LOCKS.some(key => settings.get_boolean(key)))
        return;
    for (const [key, text] of Object.entries(values)) {
        const value = text === null ? null : parsedValue(settings, key, text);
        if (value)
            settings.set_value(key, value);
        else if (settings.get_user_value(key))
            settings.reset(key);
    }
}

// The styles of the set in use, also while another set is previewed.
export function inUseAssignments(settings, library) {
    const preview = readPreview(settings);
    return preview ? parseAssignments(library, preview.restore) : readAssignments(settings, library);
}

// The set in use, {ref, set}, or null. All its places name the set, so the
// others need no look. A set that Change everywhere left without styles is
// still the one in use (styleEverywhere.js:emptiedSetRef).
export function setInUse(settings, library) {
    const assignments = inUseAssignments(settings, library);
    const emptied = emptiedSetRef(settings, assignments);
    const ref = emptied ?? splitStyleRef(Object.values(assignments)[0])?.setRef;
    const set = librarySet(library, ref);
    return set && (emptied || isSetInUse(ref, set, assignments)) ? {ref, set} : null;
}

// Shows the styles and the theme of a set on the desktop, the theme as
// Apply stores it (styles.js:applySetTheme). A preview replacing another one
// keeps the styles and the theme settings the desktop had before the first;
// a marker without theme values comes from before previews changed the
// theme, so the theme settings are still the user's. The sizes the set
// leaves out stay as the set in use shows them, as Apply keeps them
// (styles.js:keepSizes).
export function startPreview(settings, ref, set) {
    const preview = readPreview(settings);
    if (!preview)
        keepSizes(settings, shownSizes(settings));
    const restore = preview?.restore ?? settings.get_value(STYLE_ASSIGNMENTS_KEY).deepUnpack();
    const theme = preview?.theme ?? themeValues(settings);
    settings.set_string(STYLE_PREVIEW_KEY, JSON.stringify({ref, restore, theme}));
    applySetTheme(settings, set.theme);
    writeAssignments(settings, setAssignments(ref, set));
}

// Puts back the styles and the theme settings the desktop had before the
// preview. The marker goes first, so whoever reacts to the styles sees no
// preview.
export function endPreview(settings) {
    const preview = readPreview(settings);
    dropPreview(settings);
    if (!preview)
        return;
    if (isThemeRecord(preview.theme))
        restoreThemeValues(settings, preview.theme);
    writeAssignments(settings, preview.restore);
}

function isThemeRecord(theme) {
    return Boolean(theme) && typeof theme === 'object' &&
        Object.values(theme).every(value => value === null || typeof value === 'string');
}

// The preview follows the set page the preferences show
// (stylesPage.js:syncPreview): a set not in use is previewed, and the
// preview ends on any other page or once the set is in use.
export function showSetPreview(settings, ref) {
    const library = parseLibrary(settings.get_string(STYLE_LIBRARY_KEY));
    const set = ref ? librarySet(library, ref) : null;
    if (!set || isSetInUse(ref, set, inUseAssignments(settings, library))) {
        endPreview(settings);
        return;
    }
    if (readPreview(settings)?.ref !== ref)
        startPreview(settings, ref, set);
}

// The Apply button of a previewed set: a built-in set without the user's
// changes. A change made just before goes into the set in use first, while
// the preview still names it (the Shell stores one only a moment after the
// last, StyleSetCapture). The marker goes last, once the whole set is
// written: dropped first, the previewed set, whose styles the preview had
// already written, counted as the set in use while its settings were still
// arriving, and the Shell stored half of them into it (N44, see
// StyleSetCapture.capture).
export function applyPreviewedSet(settings, ref, builtin) {
    captureSetInUse(settings);
    leaveEmptiedSet(settings, ref);
    let library = parseLibrary(settings.get_string(STYLE_LIBRARY_KEY));
    if (builtin) {
        forgetEverywhere(settings, ref);
        library = restoreSet(library, ref);
        settings.set_string(STYLE_LIBRARY_KEY, serializeLibrary(library));
    }
    applySet(settings, ref, librarySet(library, ref));
    dropPreview(settings);
}

// Ends the preview without putting anything back: the previewed set is
// about to be the one in use.
export function dropPreview(settings) {
    if (settings.get_string(STYLE_PREVIEW_KEY))
        settings.set_string(STYLE_PREVIEW_KEY, '');
}

// Gives a built-in set its original styles and settings back, and the
// desktop too when the set is in use. The sizes the original leaves out
// stay as they were shown before (styles.js:keepSizes).
export function restoreOriginalSet(settings, ref) {
    forgetEverywhere(settings, ref);
    const library = parseLibrary(settings.get_string(STYLE_LIBRARY_KEY));
    const inUse = isSetInUse(ref, librarySet(library, ref), inUseAssignments(settings, library));
    const sizes = shownSizes(settings);
    const next = restoreSet(library, ref);
    settings.set_string(STYLE_LIBRARY_KEY, serializeLibrary(next));
    if (inUse)
        applySet(settings, ref, librarySet(next, ref), sizes);
}

// Stores every carried setting in the set in use, when they differ from
// what the set holds.
export function captureSetInUse(settings) {
    // The Windows XP and macOS Dock looks write settings of their own; the
    // set keeps those of the mode it was used in, and takes them again
    // after the return (N38). Before, the macOS Dock indicator colours went
    // into the set and from there into its indicator styles
    // (stylePartMigration.js:migrateStyleParts).
    if (SETTING_OVERRIDE_LOCKS.some(key => settings.get_boolean(key)))
        return;
    const library = parseLibrary(settings.get_string(STYLE_LIBRARY_KEY));
    const entry = setInUse(settings, library);
    if (!entry)
        return;
    const values = captureSettings(settings);
    if (sameValue(values, entry.set.settings))
        return;
    const next = putSet(library, entry.ref, {...entry.set, settings: values});
    settings.set_string(STYLE_LIBRARY_KEY, serializeLibrary(next));
}

// Stores every carried setting in the set in use, so the set always holds
// the look the desktop has. Changes are gathered for a moment and written
// only when they differ from what the set holds. The theme settings a
// preview changes are options of the bar style, not carried
// (styles.js:isCarriedKey), so the set in use never takes a previewed
// theme.
export class StyleSetCapture {
    constructor(settings) {
        this._settings = settings;
        this._timeoutId = 0;
        this._changedId = settings.connect('changed', (_settings, key) => {
            if (isCarriedKey(key) || key === TRANSITION_KEY)
                this._queue();
        });
        // Changes made while it was off are caught up once.
        this._queue();
    }

    _queue() {
        if (this._timeoutId)
            GLib.Source.remove(this._timeoutId);
        // Default priority, not idle: while the desktop redraws every frame
        // (a loaded machine, an animated effect) idle sources below the
        // redraw can wait without end, and the change never reaches the set.
        this._timeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, CAPTURE_DELAY, () => {
            this._timeoutId = 0;
            this.capture();
            return GLib.SOURCE_REMOVE;
        });
    }

    // A change written in parts (settingsUtils.js:writeChanges, an Apply or
    // a mode card) keeps the profile transition on from its first part to
    // its last. The Shell can be busy for longer than the delay between two
    // parts (a rebuild of the bar), and a store then put half of the new
    // settings into the set in use (N44); it waits for the end of the
    // transition, whose change queues it again.
    capture() {
        if (this._settings.get_boolean(TRANSITION_KEY))
            return;
        captureSetInUse(this._settings);
    }

    destroy() {
        if (this._timeoutId)
            GLib.Source.remove(this._timeoutId);
        this._timeoutId = 0;
        this._settings.disconnect(this._changedId);
    }
}
