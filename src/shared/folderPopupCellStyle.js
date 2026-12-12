// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {plainStyleCss, plainStyleKeyDefaults, plainStyleKeys, plainStyleSurface} from './plainStyle.js';

// The look drawn behind each application in a folder popup, below its
// highlight. Without a style nothing is drawn there.
export const FOLDER_POPUP_CELL_PREFIX = 'app-folder-popup-cell';

export const FOLDER_POPUP_CELL_DEFAULTS = Object.freeze(plainStyleKeyDefaults(FOLDER_POPUP_CELL_PREFIX));

export const FOLDER_POPUP_CELL_KEYS = Object.freeze(plainStyleKeys(FOLDER_POPUP_CELL_PREFIX));

export function folderPopupCellSurface(settings) {
    return plainStyleSurface(settings, FOLDER_POPUP_CELL_PREFIX);
}

// Match the highlight's corner radius so the two layers share an outline.
export function folderPopupCellStyle(surface, radius, painted) {
    return surface ? `border-radius: ${radius}px; ${plainStyleCss(surface, {painted})}` : null;
}
