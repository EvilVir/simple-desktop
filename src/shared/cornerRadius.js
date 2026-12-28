// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {stateShapeKeys} from './styleStateKeys.js';

// The corner radius of a style part is a style key of the place of its
// normal state (see stylePlaces.js); each other state has a key of its own
// (styleStateKeys.js). -1 keeps the corners of the normal state, and in the
// normal state the corners the part has without a style.

export const APP_BUTTON_RADIUS_KEY = 'app-button-corner-radius';
export const PANEL_BUTTON_RADIUS_KEY = 'panel-button-highlight-corner-radius';
export const FOLDER_ITEM_RADIUS_KEY = 'app-folder-popup-item-corner-radius';
export const SPOTLIGHT_RADIUS_KEY = 'spotlight-corner-radius';
export const START_MENU_APP_RADIUS_KEY = 'start-menu-app-corner-radius';
const START_MENU_BUTTON_RADIUS_KEY = 'start-menu-button-corner-radius';
const START_MENU_SEARCH_RADIUS_KEY = 'start-menu-search-corner-radius';
export const START_MENU_HEADING_RADIUS_KEY = 'start-menu-heading-corner-radius';
const START_MENU_FOOTER_RADIUS_KEY = 'start-menu-footer-corner-radius';
export const FOLDER_TITLE_RADIUS_KEY = 'folder-popup-title-corner-radius';
const WINDOW_TITLE_RADIUS_KEY = 'window-title-corner-radius';
const WINDOW_MINIATURE_RADIUS_KEY = 'window-miniature-corner-radius';
const WINDOW_CARD_RADIUS_KEY = 'window-card-corner-radius';
export const ALT_TAB_TITLE_RADIUS_KEY = 'alt-tab-title-corner-radius';
export const ALT_TAB_CARD_RADIUS_KEY = 'alt-tab-card-corner-radius';
export const ALT_TAB_MINIATURE_RADIUS_KEY = 'alt-tab-miniature-corner-radius';
const TRAY_ITEM_RADIUS_KEY = 'tray-item-corner-radius';
const SHOW_DESKTOP_RADIUS_KEY = 'show-desktop-corner-radius';
// The taskbar and the dock share the radius of the Bar style; without one
// each keeps its stored radius.
export const BAR_RADIUS_KEY = 'bar-corner-radius';
// The popups without a style of their own take this radius, as they take
// the global popup style.
export const POPUP_RADIUS_KEY = 'popup-corner-radius';

// The popup scopes of popupStyleSettings.js whose place has a radius, by
// the place id of the scope.
export const POPUP_RADIUS_SCOPES = Object.freeze({
    folderPopupPopup: 'app-folder-popup',
    trayPopup: 'tray-overflow',
    overflowPopup: 'app-overflow-popup',
    folderMenuPopup: 'folder-menu',
    startMenuPopup: 'start-menu',
    previewPopup: 'window-preview',
    tooltipPopup: 'tooltip',
    gridAltTabPopup: 'grid-alt-tab-popup',
});
const POPUP_RADIUS_PREFIXES = new Set(Object.values(POPUP_RADIUS_SCOPES));

// The radius key of a popup scope, or null for a scope without one.
export function popupRadiusKey(scope) {
    return POPUP_RADIUS_PREFIXES.has(scope) ? `${scope}-corner-radius` : null;
}

const NORMAL_RADIUS_KEYS = Object.freeze({
    taskbar: BAR_RADIUS_KEY,
    iconRestIdle: APP_BUTTON_RADIUS_KEY,
    menuButtonRest: PANEL_BUTTON_RADIUS_KEY,
    folderPopupIcon: FOLDER_ITEM_RADIUS_KEY,
    spotlightPopup: SPOTLIGHT_RADIUS_KEY,
    startMenuPinnedRestIdle: START_MENU_APP_RADIUS_KEY,
    startMenuNavRest: START_MENU_BUTTON_RADIUS_KEY,
    startMenuSearchRest: START_MENU_SEARCH_RADIUS_KEY,
    startMenuHeading: START_MENU_HEADING_RADIUS_KEY,
    startMenuFooterBar: START_MENU_FOOTER_RADIUS_KEY,
    folderPopupTitle: FOLDER_TITLE_RADIUS_KEY,
    previewTitle: WINDOW_TITLE_RADIUS_KEY,
    previewItemRest: WINDOW_CARD_RADIUS_KEY,
    previewMiniature: WINDOW_MINIATURE_RADIUS_KEY,
    altTabTitle: ALT_TAB_TITLE_RADIUS_KEY,
    altTabItemRest: ALT_TAB_CARD_RADIUS_KEY,
    altTabMiniature: ALT_TAB_MINIATURE_RADIUS_KEY,
    trayItemRest: TRAY_ITEM_RADIUS_KEY,
    showDesktopRest: SHOW_DESKTOP_RADIUS_KEY,
    popups: POPUP_RADIUS_KEY,
    ...Object.fromEntries(Object.entries(POPUP_RADIUS_SCOPES)
        .map(([placeId, scope]) => [placeId, popupRadiusKey(scope)])),
});

const RADIUS_KEYS = stateShapeKeys(NORMAL_RADIUS_KEYS);

// The radius keys the places feed from their styles.
export const CORNER_RADIUS_KEYS = RADIUS_KEYS.feed;

// The key of a part and the keys of its states, for change handlers.
export const radiusKeysOf = RADIUS_KEYS.keysOf;

// The radius key of the part a place belongs to, or null.
export function partRadiusKey(placeId) {
    return RADIUS_KEYS.base[placeId] ?? null;
}

// The radius a place draws: that of its state, else that of the normal state
// of its part, else the given radius the part has without a style.
export function placeRadius(settings, placeId, radius) {
    for (const key of [RADIUS_KEYS.place[placeId], RADIUS_KEYS.base[placeId]]) {
        const styled = key ? settings.get_int(key) : -1;
        if (styled >= 0)
            return styled;
    }
    return radius;
}

// The radius a floating or fit-to-contents bar draws in a state: that of its
// style, else its stored radius.
export function barRadius(settings, {dock = false, touched = false} = {}) {
    return placeRadius(settings, touched ? 'taskbarTouched' : 'taskbar',
        settings.get_int(dock ? 'dock-corner-radius' : 'taskbar-corner-radius'));
}

// The radius of a place as CSS to append, or an empty string that keeps the
// corners of the stylesheet.
export function placeRadiusCss(settings, placeId) {
    const radius = placeRadius(settings, placeId, -1);
    return radius >= 0 ? `border-radius: ${radius}px; ` : '';
}

// The radius of a style key, or the radius the part has without a style.
export function styledRadius(settings, key, radius) {
    const styled = settings.get_int(key);
    return styled >= 0 ? styled : radius;
}

// The radius of a style key as CSS to append, or an empty string that keeps
// the corners of the stylesheet.
export function radiusCss(settings, key) {
    const radius = settings.get_int(key);
    return radius >= 0 ? `border-radius: ${radius}px; ` : '';
}
