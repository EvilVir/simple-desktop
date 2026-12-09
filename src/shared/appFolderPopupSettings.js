// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

const LEGACY_HOVER_KEY = 'app-folder-popup-hover-animation';

// The single hover animation choice was replaced by two independent switches.
// A stored 'lift' becomes lift only, any other stored value except 'zoom'
// (such as the removed 'highlight') becomes neither, and zoom is the default.
export function migrateAppFolderPopupHoverAnimation(settings) {
    if (settings.get_user_value(LEGACY_HOVER_KEY) === null)
        return;

    const value = settings.get_string(LEGACY_HOVER_KEY);
    if (value !== 'zoom') {
        settings.set_boolean('app-folder-popup-hover-zoom-enabled', false);
        settings.set_boolean('app-folder-popup-hover-lift-enabled', value === 'lift');
    }
    settings.reset(LEGACY_HOVER_KEY);
}
