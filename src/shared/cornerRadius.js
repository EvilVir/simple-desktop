// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The corner radius of a style part is a style key of the place of its
// normal state (see stylePlaces.js), so every state of the part draws the
// same corners. -1 keeps the corners the part has without a style.

export const APP_BUTTON_RADIUS_KEY = 'app-button-corner-radius';
export const PANEL_BUTTON_RADIUS_KEY = 'panel-button-highlight-corner-radius';
export const FOLDER_ITEM_RADIUS_KEY = 'app-folder-popup-item-corner-radius';

export const CORNER_RADIUS_KEYS = Object.freeze({
    iconRestIdle: APP_BUTTON_RADIUS_KEY,
    menuButtonRest: PANEL_BUTTON_RADIUS_KEY,
    folderPopupIcon: FOLDER_ITEM_RADIUS_KEY,
});

// The radius of a style key, or the radius the part has without a style.
export function styledRadius(settings, key, radius) {
    const styled = settings.get_int(key);
    return styled >= 0 ? styled : radius;
}
