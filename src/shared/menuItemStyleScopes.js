// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {plainStyleKeyDefaults, plainStyleKeys} from './plainStyle.js';

// The items inside the system menu and the clock menu that take a style of
// their own: the place of each and the prefix of its keys. A highlight
// place styles the hovered, focused, pressed and checked items.
export const MENU_ITEM_STYLE_SCOPES = Object.freeze({
    systemButtons: 'system-menu-buttons',
    systemButtonsHighlight: 'system-menu-buttons-highlight',
    systemSliders: 'system-menu-sliders',
    systemSlidersHighlight: 'system-menu-sliders-highlight',
    clockWidgets: 'clock-menu-widgets',
    clockWidgetsHighlight: 'clock-menu-widgets-highlight',
    clockNotifications: 'clock-menu-notifications',
    clockNotificationsHighlight: 'clock-menu-notifications-highlight',
});

export const SYSTEM_MENU_ITEM_PLACES = Object.freeze([
    'systemButtons', 'systemButtonsHighlight', 'systemSliders', 'systemSlidersHighlight',
]);

export const CLOCK_MENU_ITEM_PLACES = Object.freeze([
    'clockWidgets', 'clockWidgetsHighlight', 'clockNotifications', 'clockNotificationsHighlight',
]);

export const MENU_ITEM_STYLE_DEFAULTS = Object.freeze(
    Object.values(MENU_ITEM_STYLE_SCOPES).flatMap(plainStyleKeyDefaults)
);

export const MENU_ITEM_STYLE_KEYS = Object.freeze(
    Object.values(MENU_ITEM_STYLE_SCOPES).flatMap(plainStyleKeys)
);
