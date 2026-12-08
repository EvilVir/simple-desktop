// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {POPUP_STYLE_FIELDS, POPUP_STYLE_SCOPES} from './popupStyleSettings.js';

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

// The folder popup was the only popup with appearance settings. A folder
// popup the user styled keeps its look by overriding the Menus and Popups
// style, once, so the override can be turned off for good.
export function migrateAppFolderPopupStyleOverride(settings) {
    if (settings.get_boolean('popup-style-migrated'))
        return;

    // Without a styled folder popup there is nothing to carry over, and a
    // fresh install keeps an empty dconf. An override the user already set
    // is kept as it is.
    const scope = POPUP_STYLE_SCOPES.folderPopup;
    const overrideSet = settings.get_user_value(`${scope}-style-override`) !== null;
    if (!overrideSet &&
        !POPUP_STYLE_FIELDS.some(field => settings.get_user_value(`${scope}-${field}`) !== null))
        return;

    if (!overrideSet)
        settings.set_boolean(`${scope}-style-override`, true);
    settings.set_boolean('popup-style-migrated', true);
}
