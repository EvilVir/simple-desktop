// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The padding and spacing of the popups. At its lowest value a key keeps the
// space of the stylesheet or the theme.
export const POPUP_SPACING_KEYS = Object.freeze({
    preview: Object.freeze({padding: 'window-preview-padding', spacing: 'window-preview-spacing'}),
    folderPopup: Object.freeze({padding: 'app-folder-popup-padding', spacing: 'app-folder-popup-spacing'}),
    tray: Object.freeze({padding: 'tray-overflow-menu-padding', spacing: 'tray-overflow-menu-spacing'}),
    folderMenu: Object.freeze({padding: 'folder-menu-padding', spacing: 'folder-menu-spacing'}),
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
