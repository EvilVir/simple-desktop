// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The ranges of the size options, as the rows they replace kept them, and
// whether the sizes of a bar fit each other (setSizeFit.js). Each takes a
// settings view of the edited set (prefs/styleOptionRows.js:optionSettings):
// its get_* read the option of the set or else the stored setting, and the
// view of the dock has isDock.

import {dynamicTaskbarEnabled} from '../panelModeSettings.js';
import {
    defaultPanelWindowMaxIconSize,
    MAX_ICON_SIZE,
    MIN_PANEL_HEIGHT,
    standardMinimumPanelHeight,
} from '../panelSizing.js';

// Whether the thickness of a bar and its icon size fit each other, unless
// the bar follows its icons.
export function taskbarFits(settings) {
    return !settings.get_boolean('default-gnome-panel') &&
        !settings.get_boolean('windows-xp-theme-enabled') &&
        !dynamicTaskbarEnabled(settings);
}

export function dockFits(settings) {
    return settings.get_boolean('dock-mode');
}

export function thicknessRange(settings) {
    const fixed = settings.get_boolean('windows-xp-theme-enabled') ||
        settings.get_boolean('default-gnome-panel');
    return {lower: fixed ? MIN_PANEL_HEIGHT : standardMinimumPanelHeight(settings)};
}

export function dockThicknessRange(settings) {
    return {lower: standardMinimumPanelHeight(settings)};
}

// The icons of the default GNOME panel fit its thickness.
export function iconSizeRange(settings) {
    return {
        upper: settings.get_boolean('default-gnome-panel')
            ? Math.min(MAX_ICON_SIZE, defaultPanelWindowMaxIconSize(settings))
            : MAX_ICON_SIZE,
    };
}

export function minimumIconSizeRange(settings) {
    return {upper: settings.get_int('icon-size')};
}

// The minimum icon size counts for the bars of the extension.
export function minimumIconSizeShown(value) {
    return !value('windows-xp-theme-enabled') &&
        (!value('default-gnome-panel') || value('dock-mode'));
}
