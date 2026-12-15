// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {POPUP_RADIUS_SCOPES} from './cornerRadius.js';
import {stateShapeKeys} from './styleStateKeys.js';

// The padding of a style part is a style key of the place of its normal
// state (see stylePlaces.js), like its corner radius. The key holds the four
// sides as "top right bottom left" in pixels; an empty string keeps the
// padding the part has without a style. Only parts whose padding is plain
// box padding have a key: the padding of the taskbar buttons sets the size
// of their icons, so they keep their own.

export const MAX_PADDING = 40;

export const SPOTLIGHT_PADDING_KEY = 'spotlight-style-padding';
export const START_MENU_APP_PADDING_KEY = 'start-menu-app-style-padding';
export const START_MENU_BUTTON_PADDING_KEY = 'start-menu-button-style-padding';
export const START_MENU_SEARCH_PADDING_KEY = 'start-menu-search-style-padding';
export const START_MENU_HEADING_PADDING_KEY = 'start-menu-heading-style-padding';
export const FOLDER_TITLE_PADDING_KEY = 'folder-popup-title-style-padding';
export const WINDOW_TITLE_PADDING_KEY = 'window-title-style-padding';
export const WINDOW_CARD_PADDING_KEY = 'window-card-style-padding';
export const TRAY_ITEM_PADDING_KEY = 'tray-item-style-padding';
// The popups without a style of their own take this padding, as they take
// the global popup style.
export const POPUP_PADDING_KEY = 'popup-style-padding';

const POPUP_PADDING_PREFIXES = new Set(Object.values(POPUP_RADIUS_SCOPES));

// The padding key of a popup scope, or null for a scope without one.
export function popupPaddingKey(scope) {
    return POPUP_PADDING_PREFIXES.has(scope) ? `${scope}-style-padding` : null;
}

const NORMAL_PADDING_KEYS = Object.freeze({
    spotlightPopup: SPOTLIGHT_PADDING_KEY,
    startMenuPinnedRestIdle: START_MENU_APP_PADDING_KEY,
    startMenuNavRest: START_MENU_BUTTON_PADDING_KEY,
    startMenuSearchRest: START_MENU_SEARCH_PADDING_KEY,
    startMenuHeading: START_MENU_HEADING_PADDING_KEY,
    folderPopupTitle: FOLDER_TITLE_PADDING_KEY,
    previewTitle: WINDOW_TITLE_PADDING_KEY,
    previewItemRest: WINDOW_CARD_PADDING_KEY,
    trayItemRest: TRAY_ITEM_PADDING_KEY,
    popups: POPUP_PADDING_KEY,
    ...Object.fromEntries(Object.entries(POPUP_RADIUS_SCOPES)
        .map(([placeId, scope]) => [placeId, popupPaddingKey(scope)])),
});

const SHAPE_KEYS = stateShapeKeys(NORMAL_PADDING_KEYS);

// The padding keys the places feed from their styles; each state of a part
// has its own (styleStateKeys.js), '' keeping the padding of the normal
// state.
export const PADDING_KEYS = SHAPE_KEYS.feed;

// The key of a part and the keys of its states, for change handlers.
export const paddingKeysOf = SHAPE_KEYS.keysOf;

const SIDES = ['top', 'right', 'bottom', 'left'];

// The value of a padding key for the padding of a style.
export function paddingText(padding) {
    return padding ? SIDES.map(side => padding[side]).join(' ') : '';
}

// The padding a key holds, or null.
export function readPadding(settings, key) {
    const values = settings.get_string(key).trim().split(/\s+/).map(Number);
    if (values.length !== SIDES.length || !values.every(value => Number.isInteger(value) && value >= 0))
        return null;
    return Object.fromEntries(SIDES.map((side, index) => [side, values[index]]));
}

// The padding as CSS to append, or an empty string.
export function paddingCss(padding, important = false) {
    if (!padding)
        return '';
    const sides = SIDES.map(side => `${padding[side]}px`).join(' ');
    return `padding: ${sides}${important ? ' !important' : ''}; `;
}

// The padding a place draws: that of its state, else that of the normal
// state of its part, or null.
export function placePadding(settings, placeId) {
    for (const key of [SHAPE_KEYS.place[placeId], SHAPE_KEYS.base[placeId]]) {
        const padding = key ? readPadding(settings, key) : null;
        if (padding)
            return padding;
    }
    return null;
}

export function placePaddingCss(settings, placeId) {
    return paddingCss(placePadding(settings, placeId));
}

export function stylePaddingCss(settings, key) {
    return paddingCss(readPadding(settings, key));
}
