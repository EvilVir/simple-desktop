// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {POPUP_RADIUS_SCOPES} from './cornerRadius.js';
import {stateShapeKeys} from './styleStateKeys.js';

// The padding of a style part is a style key of the place of its normal
// state (see stylePlaces.js), like its corner radius. The key holds the four
// sides as "top right bottom left" in pixels; an empty string keeps the
// padding the part has without a style. The Alt-Tab grid layout sizes its
// cards with the largest padding of their states (gridAltTabPopup.js). The
// padding of the taskbar bar is
// the space inside its ends and edges (barShape.js); the padding of the
// application buttons is the space around their icons, across the bar the
// edge padding that sets the thickness of the bar (appButtonShape.js); that
// of the folder popup items is the space around the icon in the tile of an
// item (panelSizing.js:appFolderMemberMetrics).

export const MAX_PADDING = 80;

export const SPOTLIGHT_PADDING_KEY = 'spotlight-style-padding';
export const START_MENU_APP_PADDING_KEY = 'start-menu-app-style-padding';
const START_MENU_BUTTON_PADDING_KEY = 'start-menu-button-style-padding';
const START_MENU_SEARCH_PADDING_KEY = 'start-menu-search-style-padding';
export const START_MENU_HEADING_PADDING_KEY = 'start-menu-heading-style-padding';
const START_MENU_FOOTER_PADDING_KEY = 'start-menu-footer-style-padding';
export const FOLDER_TITLE_PADDING_KEY = 'folder-popup-title-style-padding';
export const WINDOW_TITLE_PADDING_KEY = 'window-title-style-padding';
const WINDOW_PREVIEW_ICON_PADDING_KEY = 'window-preview-icon-style-padding';
export const WINDOW_MINIATURE_PADDING_KEY = 'window-miniature-style-padding';
export const WINDOW_CARD_PADDING_KEY = 'window-card-style-padding';
export const ALT_TAB_TITLE_PADDING_KEY = 'alt-tab-title-style-padding';
export const ALT_TAB_CARD_PADDING_KEY = 'alt-tab-card-style-padding';
export const ALT_TAB_ICON_PADDING_KEY = 'alt-tab-icon-style-padding';
export const ALT_TAB_MINIATURE_PADDING_KEY = 'alt-tab-miniature-style-padding';
const TRAY_ITEM_PADDING_KEY = 'tray-item-style-padding';
const SHOW_DESKTOP_PADDING_KEY = 'show-desktop-style-padding';
export const BAR_PADDING_KEY = 'bar-style-padding';
export const APP_BUTTON_PADDING_KEY = 'app-button-style-padding';
export const OTHER_BUTTON_PADDING_KEY = 'other-button-style-padding';
export const FOLDER_ITEM_PADDING_KEY = 'folder-item-style-padding';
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
    startMenuFooterBar: START_MENU_FOOTER_PADDING_KEY,
    folderPopupTitle: FOLDER_TITLE_PADDING_KEY,
    previewTitle: WINDOW_TITLE_PADDING_KEY,
    previewIcon: WINDOW_PREVIEW_ICON_PADDING_KEY,
    previewItemRest: WINDOW_CARD_PADDING_KEY,
    previewMiniature: WINDOW_MINIATURE_PADDING_KEY,
    altTabTitle: ALT_TAB_TITLE_PADDING_KEY,
    altTabItemRest: ALT_TAB_CARD_PADDING_KEY,
    altTabIcon: ALT_TAB_ICON_PADDING_KEY,
    altTabMiniature: ALT_TAB_MINIATURE_PADDING_KEY,
    trayItemRest: TRAY_ITEM_PADDING_KEY,
    showDesktopRest: SHOW_DESKTOP_PADDING_KEY,
    taskbar: BAR_PADDING_KEY,
    iconRestIdle: APP_BUTTON_PADDING_KEY,
    menuButtonRest: OTHER_BUTTON_PADDING_KEY,
    folderItemRestIdle: FOLDER_ITEM_PADDING_KEY,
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

// Ends the value of a bar padding that turns with the bar
// (barShape.js:turnedPadding).
const TURNS_MARK = 'turns';

// The value of a padding or margin key for the sides of a style.
export function paddingText(padding) {
    return padding ? SIDES.map(side => padding[side]).join(' ') : '';
}

// The value of a padding key as one that turns with the bar.
export function turningPaddingText(text) {
    return text ? `${text} ${TURNS_MARK}` : text;
}

// The sides a padding or margin key holds, with turns set for a padding that
// turns with the bar, or null.
export function readSides(text) {
    const words = text.trim().split(/\s+/);
    const turns = words.at(-1) === TURNS_MARK;
    const values = (turns ? words.slice(0, -1) : words).map(Number);
    if (values.length !== SIDES.length || !values.every(value => Number.isInteger(value) && value >= 0))
        return null;
    return {...Object.fromEntries(SIDES.map((side, index) => [side, values[index]])), ...turns ? {turns} : {}};
}

// The padding a key holds, or null.
export function readPadding(settings, key) {
    return readSides(settings.get_string(key));
}

// The padding as CSS to append, or an empty string.
export function paddingCss(padding, important = false) {
    if (!padding)
        return '';
    const sides = SIDES.map(side => `${padding[side]}px`).join(' ');
    return `padding: ${sides}${important ? ' !important' : ''}; `;
}

// Some Padding rows style a second kind of element, whose padding in the
// stylesheet differs from the one the row shows (unstyledPadding.js): the
// application overflow beside the tray popup, the Recommended rows beside
// the application lists, the Spotlight search box and the tooltips of the
// Start menu. Such a kind keeps that difference (above and below, at both
// ends) at every value, so storing the value the row shows moves neither.
const KIND_DIFFERENCES = Object.freeze({
    overflowPopup: [-6, 0],
    recommendedApp: [1, -2],
    spotlightSearch: [0, -2],
    spotlightSearchXp: [0, 2],
    startMenuTooltip: [1, -2],
});

// The padding a second kind draws for a padding of its row, or null.
export function kindPadding(padding, kind) {
    if (!padding || !kind)
        return padding;
    const [across, along] = KIND_DIFFERENCES[kind];
    return {
        top: Math.max(0, padding.top + across),
        right: Math.max(0, padding.right + along),
        bottom: Math.max(0, padding.bottom + across),
        left: Math.max(0, padding.left + along),
    };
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

// The outside space of a style part, side by side. Like padding, the key
// holds "top right bottom left" in pixels. An empty string keeps the margins
// the part has without a style. Only Normal sets margins so state changes
// cannot move a bar or card under the pointer.

export const MAX_MARGIN = 128;

export const WINDOW_POPUP_MARGIN_KEY = 'window-preview-style-margin';
export const WINDOW_CARD_MARGIN_KEY = 'window-card-style-margin';
export const ALT_TAB_POPUP_MARGIN_KEY = 'alt-tab-popup-style-margin';
export const ALT_TAB_CARD_MARGIN_KEY = 'alt-tab-card-style-margin';

export const BAR_MARGIN_KEY = 'bar-style-margin';
export const SHOW_DESKTOP_MARGIN_KEY = 'show-desktop-style-margin';

// The margin key of each place that feeds one.
export const MARGIN_KEYS = Object.freeze({
    taskbar: BAR_MARGIN_KEY,
    previewPopup: WINDOW_POPUP_MARGIN_KEY,
    previewItemRest: WINDOW_CARD_MARGIN_KEY,
    gridAltTabPopup: ALT_TAB_POPUP_MARGIN_KEY,
    altTabItemRest: ALT_TAB_CARD_MARGIN_KEY,
    showDesktopRest: SHOW_DESKTOP_MARGIN_KEY,
});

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
