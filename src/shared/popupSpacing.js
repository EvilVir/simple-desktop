// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The padding and spacing of the popups. At its lowest value a key keeps the
// space of the stylesheet or the theme.
export const POPUP_SPACING_KEYS = Object.freeze({
    preview: Object.freeze({padding: 'window-preview-padding', spacing: 'window-preview-spacing'}),
    folderPopup: Object.freeze({padding: 'app-folder-popup-padding', spacing: 'app-folder-popup-spacing',
        vertical: 'app-folder-popup-spacing-vertical'}),
    tray: Object.freeze({padding: 'tray-overflow-menu-padding', spacing: 'tray-overflow-menu-spacing',
        vertical: 'tray-overflow-menu-spacing-vertical'}),
    folderMenu: Object.freeze({padding: 'folder-menu-padding', spacing: 'folder-menu-spacing'}),
});

export const START_MENU_GRID_SPACING = Object.freeze({
    spacing: 'start-menu-grid-spacing',
    vertical: 'start-menu-grid-spacing-vertical',
});

export const ALT_TAB_GRID_SPACING = Object.freeze({
    spacing: 'grid-alt-tab-spacing',
    vertical: 'grid-alt-tab-spacing-vertical',
});

// The length the user set, in pixels, or null.
export function popupLength(settings, key) {
    const value = settings.get_int(key);
    return value >= 0 ? value : null;
}

// A declaration of the length the user set, or nothing.
export function popupLengthStyle(settings, key, property, offset = 0) {
    const value = popupLength(settings, key);
    return value === null ? '' : `${property}: ${Math.max(0, value - offset)}px; `;
}

// The vertical axis inherits the horizontal override. If both are automatic,
// each axis keeps its own stylesheet spacing.
export function gridSpacing(settings, {spacing, vertical}) {
    const horizontal = popupLength(settings, spacing);
    return {
        horizontal,
        vertical: popupLength(settings, vertical) ?? horizontal,
    };
}

export function spacingStyle(spacing) {
    return spacing === null ? null : `spacing: ${spacing}px;`;
}
