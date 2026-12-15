// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The ranges and fits of the size options, as the rows they replace kept
// them. Each takes a settings view of the edited set
// (prefs/styleOptionRows.js:optionSettings): its get_* read the option of
// the set or else the stored setting, set_int writes the option into the
// set, and the view of the dock has isDock.

import {dynamicTaskbarEnabled} from '../panelModeSettings.js';
import {
    defaultPanelWindowMaxIconSize,
    fitIconSizeToPanelHeight,
    fitPanelHeightToIconSize,
    MAX_ICON_SIZE,
    MIN_PANEL_HEIGHT,
    standardMinimumPanelHeight,
} from '../panelSizing.js';

// Whether the thickness of the taskbar and its icon size fit each other.
function taskbarFits(settings) {
    return !settings.get_boolean('default-gnome-panel') &&
        !settings.get_boolean('windows-xp-theme-enabled') &&
        !dynamicTaskbarEnabled(settings) &&
        !settings.get_boolean('panel-height-follow-icon-size');
}

function dockFits(settings) {
    return settings.get_boolean('dock-mode') &&
        !settings.get_boolean('dock-panel-height-follow-icon-size');
}

export function thicknessRange(settings) {
    const fixed = settings.get_boolean('windows-xp-theme-enabled') ||
        settings.get_boolean('default-gnome-panel');
    return {lower: fixed ? MIN_PANEL_HEIGHT : standardMinimumPanelHeight(settings)};
}

export function dockThicknessRange(settings) {
    return {lower: standardMinimumPanelHeight(settings)};
}

// A thinner bar shrinks the icons, and a bar that stops following its
// icons grows to fit them.
export function fitThickness(settings, changedKeys) {
    if (!taskbarFits(settings))
        return;
    if (changedKeys.includes('panel-height'))
        fitIconSizeToPanelHeight(settings);
    else
        fitPanelHeightToIconSize(settings);
}

export function fitDockThickness(settings, changedKeys) {
    if (!dockFits(settings))
        return;
    if (changedKeys.includes('dock-panel-height'))
        fitIconSizeToPanelHeight(settings, 'dock-panel-height');
    else
        fitPanelHeightToIconSize(settings, 'dock-panel-height');
}

// Larger icons grow the bars that do not follow them.
export function fitIconSize(settings) {
    if (taskbarFits(settings.taskbar))
        fitPanelHeightToIconSize(settings.taskbar);
    if (dockFits(settings.dock))
        fitPanelHeightToIconSize(settings.dock, 'dock-panel-height');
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
