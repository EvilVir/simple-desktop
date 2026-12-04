// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

export const PINNED_FOLDER_PREFIX = 'simple-taskbar-folder:';

export const APP_FOLDER_ICON_STYLES = Object.freeze([
    'grid',
    'stack',
    'fan',
    'fan-pair',
    'duo',
    'center',
    'lead',
    'first',
]);

// An unknown style, such as one written by another version, is ignored by
// the readers rather than making the whole folder invalid.
export function knownFolderStyle(style) {
    return APP_FOLDER_ICON_STYLES.includes(style) ? style : '';
}

// Mirrors the layouts of taskbarAppFolderIcon.js whose icons overlap.
export function appFolderStyleOverlaps(style) {
    return ['stack', 'fan', 'fan-pair', 'duo', 'center'].includes(style);
}

export function decodePinnedFolder(value) {
    return JSON.parse(value.slice(PINNED_FOLDER_PREFIX.length));
}

// Optional fields such as the icon style are kept after the required ones,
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
        (folder.style === undefined || typeof folder.style === 'string');
}

export function pinnedItemIsValid(value) {
    return typeof value === 'string' &&
        (!value.startsWith(PINNED_FOLDER_PREFIX) ||
            pinnedFolderIsValid(value));
}
