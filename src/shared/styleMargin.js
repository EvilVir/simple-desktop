// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {paddingText, readSides} from './stylePadding.js';

// The outside space of a style part, side by side. Like padding, the key
// holds "top right bottom left" in pixels. An empty string keeps the margins
// the part has without a style. Only Normal sets margins so state changes
// cannot move a bar or card under the pointer.

export const MAX_MARGIN = 128;

export const WINDOW_POPUP_MARGIN_KEY = 'window-preview-style-margin';
export const WINDOW_CARD_MARGIN_KEY = 'window-card-style-margin';
export const WINDOW_MINIATURE_MARGIN_KEY = 'window-miniature-style-margin';
export const ALT_TAB_POPUP_MARGIN_KEY = 'alt-tab-popup-style-margin';
export const ALT_TAB_CARD_MARGIN_KEY = 'alt-tab-card-style-margin';
export const ALT_TAB_MINIATURE_MARGIN_KEY = 'alt-tab-miniature-style-margin';

export const BAR_MARGIN_KEY = 'bar-style-margin';
export const SHOW_DESKTOP_MARGIN_KEY = 'show-desktop-style-margin';

// The margin key of each place that feeds one.
export const MARGIN_KEYS = Object.freeze({
    taskbar: BAR_MARGIN_KEY,
    previewPopup: WINDOW_POPUP_MARGIN_KEY,
    previewItemRest: WINDOW_CARD_MARGIN_KEY,
    previewMiniature: WINDOW_MINIATURE_MARGIN_KEY,
    gridAltTabPopup: ALT_TAB_POPUP_MARGIN_KEY,
    altTabItemRest: ALT_TAB_CARD_MARGIN_KEY,
    altTabMiniature: ALT_TAB_MINIATURE_MARGIN_KEY,
    showDesktopRest: SHOW_DESKTOP_MARGIN_KEY,
});

export const marginText = paddingText;

// The margins a key holds, or null.
export function readMargin(settings, key) {
    return readSides(settings.get_string(key));
}

export function styleMarginCss(settings, key) {
    const margin = readMargin(settings, key);
    if (!margin)
        return '';
    const {top, right, bottom, left} = margin;
    return `margin: ${top}px ${right}px ${bottom}px ${left}px; `;
}
