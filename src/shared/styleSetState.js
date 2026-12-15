// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import GLib from 'gi://GLib';

import {
    STYLE_ASSIGNMENTS_KEY,
    STYLE_LIBRARY_KEY,
    STYLE_PREVIEW_KEY,
    captureSettings,
    isCarriedKey,
    isSetInUse,
    listSets,
    parseAssignments,
    parseLibrary,
    putSet,
    readAssignments,
    sameValue,
    serializeLibrary,
    setAssignments,
    writeAssignments,
} from './styles.js';

// While the preferences show a set that is not in use, the desktop shows its
// styles. STYLE_PREVIEW_KEY holds that preview: the set shown and the styles
// the desktop had before, as JSON, or '' when there is none. Whoever ends the
// preview puts those styles back, also after the preferences were killed.
export {STYLE_PREVIEW_KEY};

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

// The styles of the set in use, also while another set is previewed.
export function inUseAssignments(settings, library) {
    const preview = readPreview(settings);
    return preview ? parseAssignments(library, preview.restore) : readAssignments(settings, library);
}

// The set in use, or null.
export function setInUse(settings, library) {
    const assignments = inUseAssignments(settings, library);
    return listSets(library).find(entry => isSetInUse(entry.ref, entry.set, assignments)) ?? null;
}

// Shows the styles of a set on the desktop. A preview replacing another one
// keeps the styles the desktop had before the first.
export function startPreview(settings, ref, set) {
    const restore = readPreview(settings)?.restore ??
        settings.get_value(STYLE_ASSIGNMENTS_KEY).deepUnpack();
    settings.set_string(STYLE_PREVIEW_KEY, JSON.stringify({ref, restore}));
    writeAssignments(settings, setAssignments(ref, set));
}

// Puts back the styles the desktop had before the preview.
// The marker goes first, so whoever reacts to the styles sees no preview.
export function endPreview(settings) {
    const preview = readPreview(settings);
    dropPreview(settings);
    if (preview)
        writeAssignments(settings, preview.restore);
}

// Ends the preview without putting anything back: the previewed set is
// about to be the one in use.
export function dropPreview(settings) {
    if (settings.get_string(STYLE_PREVIEW_KEY))
        settings.set_string(STYLE_PREVIEW_KEY, '');
}

// Stores every carried setting in the set in use, so the set always holds
// the look the desktop has. Changes are gathered for a moment and written
// only when they differ from what the set holds.
export class StyleSetCapture {
    constructor(settings) {
        this._settings = settings;
        this._timeoutId = 0;
        this._changedId = settings.connect('changed', (_settings, key) => {
            if (isCarriedKey(key))
                this._queue();
        });
        // Changes made while it was off are caught up once.
        this._queue();
    }

    _queue() {
        if (this._timeoutId)
            GLib.Source.remove(this._timeoutId);
        this._timeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT_IDLE, CAPTURE_DELAY, () => {
            this._timeoutId = 0;
            this.capture();
            return GLib.SOURCE_REMOVE;
        });
    }

    capture() {
        const library = parseLibrary(this._settings.get_string(STYLE_LIBRARY_KEY));
        const entry = setInUse(this._settings, library);
        if (!entry)
            return;
        const values = captureSettings(this._settings);
        if (sameValue(values, entry.set.settings))
            return;
        const next = putSet(library, entry.ref, {...entry.set, settings: values});
        this._settings.set_string(STYLE_LIBRARY_KEY, serializeLibrary(next));
    }

    destroy() {
        if (this._timeoutId)
            GLib.Source.remove(this._timeoutId);
        this._timeoutId = 0;
        this._settings.disconnect(this._changedId);
    }
}
