// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {POPUP_RADIUS_KEY, popupRadiusKey} from './cornerRadius.js';
import {POPUP_PADDING_KEY, popupPaddingKey} from './stylePadding.js';
import {POPUP_EFFECT_FIELDS, popupEffectKey} from './styleEffects.js';
import {SURFACE_EFFECT_KEYS} from './surfaceEffectPlaces.js';

export const POPUP_STYLE_SCOPES = Object.freeze({
    folderPopup: 'app-folder-popup',
    clock: 'clock-menu',
    system: 'system-menu',
    tray: 'tray-overflow',
    overflow: 'app-overflow-popup',
    folderMenu: 'folder-menu',
    startMenu: 'start-menu',
    preview: 'window-preview',
    tooltip: 'tooltip',
    gridAltTab: 'grid-alt-tab-popup',
});

// Popups of GNOME Shell itself, which keep the system look unless they have a
// style of their own.
export const SYSTEM_POPUP_SCOPES = Object.freeze(['clock', 'system']);
// The popups whose text is the popup itself, so a style aligns it
// (textAlign.js); the labels of other popups take their own parts.
export const TEXT_ALIGN_SCOPES = Object.freeze(['tooltip']);
const TEXT_ALIGN_PREFIXES = new Set(TEXT_ALIGN_SCOPES.map(scope => POPUP_STYLE_SCOPES[scope]));

export const SYSTEM_POPUP_PREFIXES = new Set(SYSTEM_POPUP_SCOPES.map(scope => POPUP_STYLE_SCOPES[scope]));

const POPUP_STYLE_FIELDS = Object.freeze([
    'custom-color-enabled',
    'color',
    'gradient-enabled',
    'gradient-color',
    'gradient-direction',
    'gradient-angle',
    'gradient-midpoint',
    'transparency',
    'border-custom-color-enabled',
    'border-color',
    'border-transparency',
    'border-width',
    'blur-enabled',
    'blur-mode',
    'blur-radius',
    'blur-opacity',
    'text-color-enabled',
    'text-color',
    'theme-text-transparency',
    'font',
]);

export function popupStyleOverrideKeys(scope) {
    return [
        `${scope}-style-override`,
        ...POPUP_STYLE_FIELDS.map(field => `${scope}-${field}`),
        ...TEXT_ALIGN_PREFIXES.has(scope) ? [`${scope}-text-align`] : [],
        ...popupShapeKeys(scope),
    ];
}

// The corner and padding keys a popup of the scope reads (see
// popupShapeCss).
function popupShapeKeys(scope) {
    if (SYSTEM_POPUP_PREFIXES.has(scope))
        return [];
    const effectKeys = scope => POPUP_EFFECT_FIELDS.map(field => popupEffectKey(scope, field));
    return [popupRadiusKey(scope), popupPaddingKey(scope), POPUP_RADIUS_KEY, POPUP_PADDING_KEY,
        ...(popupRadiusKey(scope) ? effectKeys(scope) : []), ...effectKeys(null),
        SURFACE_EFFECT_KEYS[POPUP_SCOPE_PLACES[scope]]].filter(Boolean);
}

// The style place of each popup scope (stylePlaces.js:popupPlaceId), by
// the prefix of its keys.
export const POPUP_SCOPE_PLACES = Object.freeze(Object.fromEntries(
    Object.entries(POPUP_STYLE_SCOPES).map(([name, prefix]) => [prefix, `${name}Popup`])));

export function popupScopeSurfaceKeys(scope) {
    return Object.freeze({
        customEnabled: `${scope}-custom-color-enabled`,
        color: `${scope}-color`,
        gradientEnabled: `${scope}-gradient-enabled`,
        gradientColor: `${scope}-gradient-color`,
        direction: `${scope}-gradient-direction`,
        transparency: `${scope}-transparency`,
        borderCustomEnabled: `${scope}-border-custom-color-enabled`,
        borderColor: `${scope}-border-color`,
        borderTransparency: `${scope}-border-transparency`,
        borderWidth: `${scope}-border-width`,
        blurEnabled: `${scope}-blur-enabled`,
        blurMode: `${scope}-blur-mode`,
        blurRadius: `${scope}-blur-radius`,
        blurOpacity: `${scope}-blur-opacity`,
        textEnabled: `${scope}-text-color-enabled`,
        text: `${scope}-text-color`,
        themeTextTransparency: `${scope}-theme-text-transparency`,
        font: `${scope}-font`,
        textAlign: TEXT_ALIGN_PREFIXES.has(scope) ? `${scope}-text-align` : null,
    });
}

// A global style is read only while its switch is on, so the switch also
// stands for the custom colour and custom border switches of a scope.
function globalSurfaceKeys(scheme) {
    const prefix = `popup-${scheme}`;
    return Object.freeze({
        customEnabled: `${prefix}-style-enabled`,
        color: `${prefix}-color`,
        gradientEnabled: `${prefix}-gradient-enabled`,
        gradientColor: `${prefix}-gradient-color`,
        direction: `${prefix}-gradient-direction`,
        transparency: `${prefix}-transparency`,
        borderCustomEnabled: `${prefix}-style-enabled`,
        borderColor: `${prefix}-border-color`,
        borderTransparency: `${prefix}-border-transparency`,
        borderWidth: 'popup-border-width',
        blurEnabled: 'popup-blur-enabled',
        blurMode: 'popup-blur-mode',
        blurRadius: 'popup-blur-radius',
        blurOpacity: 'popup-blur-opacity',
        textEnabled: `${prefix}-text-color-enabled`,
        text: `${prefix}-text-color`,
        themeTextTransparency: `${prefix}-theme-text-transparency`,
        font: 'popup-font',
    });
}

const GLOBAL_POPUP_SURFACE_KEYS = Object.freeze({
    dark: globalSurfaceKeys('dark'),
    light: globalSurfaceKeys('light'),
});

export const GLOBAL_POPUP_STYLE_KEYS = Object.freeze([...new Set([
    ...Object.values(GLOBAL_POPUP_SURFACE_KEYS.dark),
    ...Object.values(GLOBAL_POPUP_SURFACE_KEYS.light),
    ...['dark', 'light'].flatMap(scheme => [
        `popup-${scheme}-gradient-angle`, `popup-${scheme}-gradient-midpoint`,
    ]),
    POPUP_RADIUS_KEY,
    POPUP_PADDING_KEY,
    ...POPUP_EFFECT_FIELDS.map(field => popupEffectKey(null, field)),
])]);

// The override of the scope wins over the global style of the scheme the
// popup is shown with. Null means neither is on and the popup keeps its own
// built-in look.
export function popupStyleSurfaceKeys(settings, scope, light) {
    if (scope && settings.get_boolean(`${scope}-style-override`))
        return popupScopeSurfaceKeys(scope);
    if (SYSTEM_POPUP_PREFIXES.has(scope))
        return null;

    const keys = GLOBAL_POPUP_SURFACE_KEYS[light ? 'light' : 'dark'];
    return settings.get_boolean(keys.customEnabled) ? keys : null;
}

// Reads the schema defaults through the same getters, for a popup whose
// built-in look is its own keys at their default values.
export function settingsDefaults(settings) {
    const read = key => settings.get_default_value(key).unpack();
    return {
        get_boolean: read,
        get_int: read,
        get_string: read,
    };
}
