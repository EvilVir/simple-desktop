// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

export const OVERVIEW_VISIBILITY_SETTINGS = Object.freeze({
    overview: 'panel-show-in-overview',
    appGrid: 'panel-show-in-app-grid',
});

export const DOCK_OVERVIEW_VISIBILITY_SETTINGS = Object.freeze({
    overview: 'dock-show-in-overview',
    appGrid: 'dock-show-in-app-grid',
});

export function overviewPanelVisibility(
    settings,
    value,
    keys = OVERVIEW_VISIBILITY_SETTINGS
) {
    const pickerVisibility = settings.get_boolean(keys.overview) ? 1 : 0;
    const appGridVisibility = settings.get_boolean(keys.appGrid) ? 1 : 0;
    const progress = Math.max(0, Math.min(2, value));
    if (progress <= 1)
        return 1 + (pickerVisibility - 1) * progress;

    return pickerVisibility +
        (appGridVisibility - pickerVisibility) * (progress - 1);
}
