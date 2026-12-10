// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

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

// The type and value of each key while the place has no style. The keys are
// read only while a style is assigned.
const FIELD_DEFAULTS = Object.freeze({
    'style-override': ['b', false],
    'custom-color-enabled': ['b', false],
    'color': ['s', 'rgb(255,255,255)'],
    'gradient-enabled': ['b', false],
    'gradient-color': ['s', 'rgb(255,255,255)'],
    'gradient-direction': ['s', 'vertical'],
    'transparency': ['i', 0],
    'border-custom-color-enabled': ['b', false],
    'border-color': ['s', 'rgb(255,255,255)'],
    'border-transparency': ['i', 0],
    'border-width': ['i', 1],
    'text-color-enabled': ['b', false],
    'text-color': ['s', 'rgb(255,255,255)'],
    'font': ['s', ''],
});

export const MENU_ITEM_STYLE_DEFAULTS = Object.freeze(
    Object.values(MENU_ITEM_STYLE_SCOPES).flatMap(prefix =>
        Object.entries(FIELD_DEFAULTS).map(([field, value]) => [`${prefix}-${field}`, value]))
);

export const MENU_ITEM_STYLE_KEYS = Object.freeze(MENU_ITEM_STYLE_DEFAULTS.map(([key]) => key));

export function menuItemSurfaceKeys(prefix) {
    return Object.freeze({
        customEnabled: `${prefix}-custom-color-enabled`,
        color: `${prefix}-color`,
        gradientEnabled: `${prefix}-gradient-enabled`,
        gradientColor: `${prefix}-gradient-color`,
        direction: `${prefix}-gradient-direction`,
        transparency: `${prefix}-transparency`,
        borderCustomEnabled: `${prefix}-border-custom-color-enabled`,
        borderColor: `${prefix}-border-color`,
        borderTransparency: `${prefix}-border-transparency`,
        borderWidth: `${prefix}-border-width`,
        textEnabled: `${prefix}-text-color-enabled`,
        text: `${prefix}-text-color`,
        font: `${prefix}-font`,
    });
}
