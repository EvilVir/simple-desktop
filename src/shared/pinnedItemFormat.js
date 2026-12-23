// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {FOLDER_ICON_POSITION_LIMIT, FOLDER_ICON_STYLE_CHOICES} from './folderIconStyles.js';
import {FOLDER_FALLBACK} from './interactionActions.js';

export const PINNED_FOLDER_PREFIX = 'simple-taskbar-folder:';

const APP_FOLDER_ICON_STYLES = Object.freeze(FOLDER_ICON_STYLE_CHOICES.map(([value]) => value));

// An unknown style, such as one written by another version, is ignored by
// the readers rather than making the whole folder invalid.
export function knownFolderStyle(style) {
    return APP_FOLDER_ICON_STYLES.includes(style) ? style : '';
}

// An unknown value reads as no override, like an unknown style.
export function knownFolderFallback(fallback) {
    return Object.values(FOLDER_FALLBACK).includes(fallback) ? fallback : '';
}

// The folder's own icon position (optional field iconPosition), or null to
// follow the style. pinnedFolderIsValid does not check the field, so a value
// another version wrote, or a bad one, leaves the folder valid.
export function knownFolderIconPosition(position) {
    return Number.isInteger(position) && Math.abs(position) <= FOLDER_ICON_POSITION_LIMIT
        ? position : null;
}

const APP_FOLDER_POPUP_LAYOUTS = Object.freeze(['grid', 'list']);

// A folder without a known layout uses the popup layout of the settings.
export function knownFolderLayout(layout) {
    return APP_FOLDER_POPUP_LAYOUTS.includes(layout) ? layout : '';
}

// The names a folder popup can show, by the optional folder field that
// overrides the setting of the style for that folder.
export const FOLDER_POPUP_NAME_KEYS = Object.freeze({
    showAppNames: 'app-folder-popup-show-app-names',
    showFolderName: 'app-folder-popup-show-folder-name',
});

// Whether the popup of a folder shows the names of a field. A folder without
// a boolean in the field, or with any other value, follows the setting.
export function folderPopupShows(folder, field, settings) {
    const own = folder?.[field];
    return typeof own === 'boolean' ? own : settings.get_boolean(FOLDER_POPUP_NAME_KEYS[field]);
}

// Mirrors the layouts of taskbarAppFolderIcon.js whose icons overlap.
export function appFolderStyleOverlaps(style) {
    return ['stack', 'fan', 'fan-pair', 'duo', 'center',
        'row', 'column', 'corner-peek', 'diamond', 'five', 'carousel', 'smile', 'crown'].includes(style);
}

export function decodePinnedFolder(value) {
    return JSON.parse(value.slice(PINNED_FOLDER_PREFIX.length));
}

// Optional fields such as the icon style and the fallback are kept after the required ones,
// so entries written by other versions survive a decode and encode.
export function encodePinnedFolder(id, name, apps, fields = {}) {
    return PINNED_FOLDER_PREFIX + JSON.stringify({id, name, apps, ...fields});
}

export function pinnedFolderIsValid(value) {
    let folder;
    try {
        folder = decodePinnedFolder(value);
    } catch {
        return false;
    }

    return Boolean(folder) &&
        typeof folder.id === 'string' &&
        typeof folder.name === 'string' &&
        Array.isArray(folder.apps) &&
        folder.apps.every(appId => typeof appId === 'string') &&
        (folder.style === undefined || typeof folder.style === 'string') &&
        (folder.fallback === undefined || typeof folder.fallback === 'string') &&
        (folder.layout === undefined || typeof folder.layout === 'string') &&
        (folder.icon === undefined || typeof folder.icon === 'string');
}

export function pinnedItemIsValid(value) {
    return typeof value === 'string' &&
        (!value.startsWith(PINNED_FOLDER_PREFIX) ||
            pinnedFolderIsValid(value));
}
