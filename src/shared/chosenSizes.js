// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The icon size and the thickness of a bar fit each other (panelSizing.js:
// fitPanelHeightToIconSize, fitIconSizeToPanelHeight). A size the fit
// changed keeps a record beside it, in the setting or style option named
// here: [the size the fit wrote, the size the user chose], or only the
// first where the user chose none (the setting unset, the option not in the
// style). The fit starts from the chosen size every time, so its change
// goes once its cause does. A record counts only while the size is still
// the one the fit wrote: a size changed in any other way is the user's.

import GLib from 'gi://GLib';

import {setInteger} from './settingsUtils.js';

export const CHOSEN_SIZE_KEYS = Object.freeze({
    'icon-size': 'icon-size-chosen',
    'panel-height': 'panel-height-chosen',
    'dock-panel-height': 'dock-panel-height-chosen',
});

export function validSizeRecord(record) {
    return Array.isArray(record) && record.length <= 2 && record.every(Number.isInteger);
}

// The size the user chose: size itself unless record says the fit wrote it;
// unset is what draws where the user chose none.
export function recordedSize(record, size, unset) {
    return record.length && record[0] === size ? record[1] ?? unset : size;
}

function storedRecord(settings, key) {
    const recordKey = CHOSEN_SIZE_KEYS[key];
    return (settings.storedValue?.(recordKey) ?? settings.get_value(recordKey)).deepUnpack();
}

// The chosen size of a stored setting, also while a style sets the size.
export function storedChosenSize(settings, key) {
    const size = (settings.storedValue?.(key) ?? settings.get_value(key)).deepUnpack();
    return recordedSize(storedRecord(settings, key), size, settings.get_default_value(key).deepUnpack());
}

// The record of the size the desktop shows, from the style that sets it or
// else the stored setting; empty for a size the user chose.
export function shownSizeRecord(settings, key) {
    const size = settings.get_int(key);
    let chosen = storedChosenSize(settings, key);
    if (settings.styled?.(key)) {
        const recordKey = CHOSEN_SIZE_KEYS[key];
        chosen = recordedSize(settings.styled(recordKey) ? settings.get_value(recordKey).deepUnpack() : [],
            size, chosen);
    }
    return chosen === size ? [] : [size, chosen];
}

// The record goes before the size it belongs to, so whoever reacts to the
// new size finds it.
export function writeSizeRecord(settings, key, record) {
    const recordKey = CHOSEN_SIZE_KEYS[key];
    const current = storedRecord(settings, key);
    if (current.length === record.length && current.every((size, index) => size === record[index]))
        return;
    if (record.length)
        settings.set_value(recordKey, new GLib.Variant('ai', record));
    else
        settings.reset(recordKey);
}

// Drops the record of a stored size that was changed since the fit wrote it.
export function forgetStaleSizeRecord(settings, key) {
    const [fitted] = storedRecord(settings, key);
    if (fitted !== undefined && fitted !== (settings.storedValue?.(key) ?? settings.get_value(key)).deepUnpack())
        writeSizeRecord(settings, key, []);
}

// Stores the size a fit wants: the chosen one as it was, any other with
// its record.
export function storeFittedSize(settings, key, size) {
    const chosen = storedChosenSize(settings, key);
    const unset = settings.get_default_value(key).deepUnpack();
    if (size !== chosen) {
        writeSizeRecord(settings, key, chosen === unset ? [size] : [size, chosen]);
        setInteger(settings, key, size);
        return;
    }
    if (settings.get_int(key) !== size) {
        if (size === unset)
            settings.reset(key);
        else
            settings.set_int(key, size);
    }
    writeSizeRecord(settings, key, []);
}
