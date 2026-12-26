// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The fit of the icon size and the thickness of the bars (panelSizing.js)
// in a style set, where both are style options.

import {CHOSEN_SIZE_KEYS, recordedSize, storedChosenSize} from './chosenSizes.js';
import {fitIconSizeToPanelHeight, fitPanelHeightToIconSize, releaseIconSize} from './panelSizing.js';
import {dockFits, taskbarFits} from './styleOptionPages/sizeRules.js';
import {optionStyleId} from './styleOptions.js';
import {isEmptyStyle, newEditedStyle, normalizeStyle} from './styles.js';

const BARS = [
    {isDock: false, heightKey: 'panel-height', followKey: 'panel-height-follow-icon-size', fits: taskbarFits},
    {isDock: true, heightKey: 'dock-panel-height', followKey: 'dock-panel-height-follow-icon-size', fits: dockFits},
];

const optionsOf = (set, key) => set.styles[optionStyleId(key)]?.options ?? {};

// Gives the option a value, or takes it out of the set with null; a style
// left without anything goes too.
function setOption(set, key, value) {
    const id = optionStyleId(key);
    if (value === null && !(key in optionsOf(set, key)))
        return;
    const style = normalizeStyle(set.styles[id] ?? newEditedStyle(id));
    if (value === null)
        delete style.options[key];
    else
        style.options[key] = value;
    if (value === null && isEmptyStyle(style))
        delete set.styles[id];
    else
        set.styles[id] = style;
}

// The option of the set, or else the stored setting.
function setValue(settings, set, key) {
    return optionsOf(set, key)[key] ?? (settings.storedValue?.(key) ?? settings.get_value(key)).deepUnpack();
}

// The settings the fits read and write.
function setSettings(settings, set, isDock) {
    const value = key => setValue(settings, set, key);
    const record = key => optionsOf(set, key)[CHOSEN_SIZE_KEYS[key]] ?? [];
    const chosenSize = key => key in optionsOf(set, key)
        ? recordedSize(record(key), value(key), storedChosenSize(settings, key)) : storedChosenSize(settings, key);
    return {
        isDock,
        get_int: value,
        get_boolean: value,
        get_string: value,
        set_int: (key, size) => setOption(set, key, size),
        chosenSize,
        fitSize: (key, size) => {
            const own = key in optionsOf(set, key);
            const fitted = own && record(key)[0] === value(key);
            const chosen = chosenSize(key);
            // Whether the set itself holds the chosen size.
            const held = fitted ? record(key).length > 1 : own;
            if (size !== chosen) {
                setOption(set, key, size);
                setOption(set, CHOSEN_SIZE_KEYS[key], held ? [size, chosen] : [size]);
                return;
            }
            setOption(set, CHOSEN_SIZE_KEYS[key], null);
            if (fitted)
                setOption(set, key, held ? chosen : null);
        },
    };
}

// Fits the sizes of a set after an edit: before is the set as it was, set
// the edited one, which is changed. An icon size that changed fits the
// bars to it, a thickness that changed fits the icons, and a bar that
// stopped following its icons grows to hold them; one that follows them
// gives them their chosen size back. A size that changed is
// the user's own, so its record goes.
export function fitSetSizes(settings, before, set) {
    const changed = key => setValue(settings, before, key) !== setValue(settings, set, key);
    for (const [key, recordKey] of Object.entries(CHOSEN_SIZE_KEYS)) {
        // An open page may still hold a record that is gone from the set.
        if (changed(key) || !(key in optionsOf(set, key)) || !(recordKey in optionsOf(before, key)))
            setOption(set, recordKey, null);
        // The follow switch takes the stored thickness into the set along
        // with it, also one the Shell fitted.
        if (!changed(key) && key in optionsOf(set, key) && !(key in optionsOf(before, key)) &&
            storedChosenSize(settings, key) !== setValue(settings, set, key))
            setOption(set, recordKey, [setValue(settings, set, key)]);
    }
    for (const {isDock, heightKey, followKey, fits} of BARS) {
        const view = setSettings(settings, set, isDock);
        if (!fits(view))
            continue;
        if (view.get_boolean(followKey)) {
            if (changed(followKey) || changed(heightKey))
                releaseIconSize(view);
        } else if (changed(heightKey)) {
            fitIconSizeToPanelHeight(view, heightKey);
        } else if (changed('icon-size') || changed(followKey)) {
            fitPanelHeightToIconSize(view, heightKey);
        }
    }
}
