// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {plainStyleCss, plainStyleKeyDefaults, plainStyleKeys, plainStyleSurface} from './plainStyle.js';

// The look drawn behind each application in a folder popup, below its
// highlight. Without a style nothing is drawn there.
export const FOLDER_POPUP_CELL_PREFIX = 'app-folder-popup-cell';

export const FOLDER_POPUP_CELL_DEFAULTS = Object.freeze(plainStyleKeyDefaults(FOLDER_POPUP_CELL_PREFIX));

export const FOLDER_POPUP_CELL_KEYS = Object.freeze(plainStyleKeys(FOLDER_POPUP_CELL_PREFIX));

// The inline style of the cell, with the corner radius of the highlight, or
// null for none.
export function folderPopupCellStyle(settings, radius) {
    const surface = plainStyleSurface(settings, FOLDER_POPUP_CELL_PREFIX);
    return surface ? `border-radius: ${radius}px; ${plainStyleCss(surface)}` : null;
}
