// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {gradientGeometryKey} from './gradientAngle.js';
import {HIGHLIGHT_STYLE_SCOPES, highlightScopeBlocks} from './highlightStyleScopes.js';
import {POPUP_STYLE_SCOPES} from './popupStyleSettings.js';

// A setting whose look depends on the theme keeps one value per theme. The
// original key holds the dark value and a sibling key holds the light value.

const BORDER_FIELDS = ['enabled', 'color', 'transparency'];

const POPUP_FIELDS = [
    'style-enabled',
    'color',
    'gradient-enabled',
    'gradient-color',
    'gradient-direction',
    'transparency',
    'border-color',
    'border-transparency',
    'text-color-enabled',
    'text-color',
];

// These pairs had a dark and a light key before the other settings got a
// light sibling, so their two values were already independent.
const EXISTING_PAIRS = [
    ...['', 'dock-'].flatMap(prefix => BORDER_FIELDS.map(field =>
        [`${prefix}panel-border-${field}`, `${prefix}panel-border-light-${field}`])),
    ...POPUP_FIELDS.map(field => [`popup-dark-${field}`, `popup-light-${field}`]),
];

function scopeBlocks(scope) {
    const keys = fields => fields.map(field => `${scope}-${field}`);
    return [
        {keys: keys([
            'custom-color-enabled',
            'color',
            'gradient-enabled',
            'gradient-color',
            'gradient-direction',
        ])},
        {keys: keys(['transparency'])},
        {keys: keys(['border-custom-color-enabled', 'border-color', 'border-transparency'])},
        {keys: keys(['text-color-enabled', 'text-color'])},
    ];
}

// The application settings of the default panel have twins of their own.
function applicationBlocks(prefix) {
    const keys = names => names.map(name => `${prefix}${name}`);
    return [
        {keys: keys([
            'custom-indicator-colors-enabled',
            'focused-indicator-color',
            'unfocused-indicator-color',
        ])},
        {keys: keys([
            'highlight-custom-color-enabled',
            'highlight-color',
            'highlight-gradient-enabled',
            'highlight-gradient-color',
            'highlight-gradient-direction',
            'highlight-transparency',
        ])},
        {keys: keys([
            'highlight-border-custom-color-enabled',
            'highlight-border-color',
            'highlight-border-transparency',
        ])},
        {keys: keys([
            'group-apps-label-text-color-enabled',
            'group-apps-label-text-color',
        ])},
    ];
}

// The custom background color of the taskbar and the Dock has one switch
// for both themes, because the theme then only sets the text color.
function panelColorBlock(prefix) {
    return {
        keys: [
            'custom-panel-color',
            'custom-panel-gradient-enabled',
            'custom-panel-gradient-color',
            'custom-panel-gradient-direction',
        ].map(name => `${prefix}${name}`),
        triggers: [`${prefix}custom-panel-color-enabled`],
    };
}

const WINDOW_PREVIEW_HIGHLIGHT_BLOCK = {keys: [
    'window-preview-highlight-custom-enabled',
    'window-preview-highlight-color',
    'window-preview-highlight-gradient-enabled',
    'window-preview-highlight-gradient-color',
    'window-preview-highlight-gradient-direction',
    'window-preview-highlight-transparency',
]};

const WINDOW_PREVIEW_HIGHLIGHT_BORDER_BLOCK = {keys: [
    'window-preview-highlight-border-custom-color-enabled',
    'window-preview-highlight-border-color',
    'window-preview-highlight-border-transparency',
]};

const FOLDER_ICON_BLOCK = {keys: [
    'app-folder-icon-background-color',
    'app-folder-icon-background-transparency',
    'app-folder-icon-gradient-enabled',
    'app-folder-icon-gradient-color',
    'app-folder-icon-gradient-direction',
    'app-folder-icon-border-color',
    'app-folder-icon-border-transparency',
]};

// The keys whose light sibling is the key name followed by -light, grouped
// by the part of a surface they draw together. Before the siblings existed
// one value was drawn in both themes. The triggers are shared keys that
// decide whether a block is drawn.
const SIBLING_BLOCKS = Object.freeze([
    ...Object.values(POPUP_STYLE_SCOPES).flatMap(scopeBlocks),
    ...Object.values(HIGHLIGHT_STYLE_SCOPES).flatMap(highlightScopeBlocks),
    ...applicationBlocks(''),
    ...applicationBlocks('default-panel-window-'),
    {keys: [
        'show-desktop-button-custom-line-color-enabled',
        'show-desktop-button-custom-line-color',
    ]},
    WINDOW_PREVIEW_HIGHLIGHT_BLOCK,
    WINDOW_PREVIEW_HIGHLIGHT_BORDER_BLOCK,
    FOLDER_ICON_BLOCK,
    {keys: ['grid-alt-tab-highlight-gradient-direction']},
    panelColorBlock(''),
    panelColorBlock('dock-'),
].map(({keys, triggers = []}) => Object.freeze({keys, triggers})));

const DARK_TO_LIGHT = new Map([
    ...EXISTING_PAIRS,
    ...SIBLING_BLOCKS.flatMap(block => block.keys.map(key => [key, `${key}-light`])),
]);
for (const [dark, light] of [...DARK_TO_LIGHT]) {
    if (!dark.endsWith('gradient-direction'))
        continue;

    for (const field of ['angle', 'midpoint'])
        DARK_TO_LIGHT.set(gradientGeometryKey(dark, field), gradientGeometryKey(light, field));
}

const LIGHT_TO_DARK = new Map([...DARK_TO_LIGHT].map(([dark, light]) => [light, dark]));

export const THEMED_VALUES_MIGRATED_KEY = 'themed-values-migrated';

// Saved profiles carry this marker once they hold light values of their own.
export const THEMED_VALUES_VERSION_KEY = 'themed-values-version';
export const THEMED_VALUES_VERSION = 1;

// The key that holds the value of the theme, given either key of a pair.
// Keys without a theme are returned as they are.
export function themedKey(key, light) {
    return (light ? DARK_TO_LIGHT : LIGHT_TO_DARK).get(key) ?? key;
}

export function isThemedKey(key) {
    return DARK_TO_LIGHT.has(key) || LIGHT_TO_DARK.has(key);
}

// Every key that holds a value of the theme.
export function themedSettingKeys(light) {
    return [...(light ? DARK_TO_LIGHT.values() : DARK_TO_LIGHT.keys())];
}

// The Dock sections of the preferences show the keys of the Dock and these
// shared keys. The taskbar sections show every key but those of the Dock.
const DOCK_SECTION_SHARED_KEYS = new Set([
    ...POPUP_FIELDS.map(field => `popup-dark-${field}`),
    ...[
        ...[
            POPUP_STYLE_SCOPES.folderPopup,
            POPUP_STYLE_SCOPES.preview,
            POPUP_STYLE_SCOPES.startMenu,
        ].flatMap(scopeBlocks),
        ...highlightScopeBlocks(HIGHLIGHT_STYLE_SCOPES.folderPopup),
        ...applicationBlocks(''),
        WINDOW_PREVIEW_HIGHLIGHT_BLOCK,
        WINDOW_PREVIEW_HIGHLIGHT_BORDER_BLOCK,
        FOLDER_ICON_BLOCK,
    ].flatMap(block => block.keys),
]);

const START_MENU_KEYS = new Set(scopeBlocks(POPUP_STYLE_SCOPES.startMenu).flatMap(block => block.keys));

// The dark keys whose values the taskbar or the Dock sections of the
// preferences show, each telling whether the Start menu theme of the
// section shows it.
export function themedSectionKeys(dock) {
    return themedSettingKeys(false)
        .filter(key => key.startsWith('dock-') ? dock : !dock || DOCK_SECTION_SHARED_KEYS.has(key))
        .map(key => ({key, startMenu: START_MENU_KEYS.has(key)}));
}

// The keys with the keys of both themes, for lists of change signals.
export function withThemedSiblings(keys) {
    return [...new Set(keys.flatMap(key => {
        const siblings = [key, themedKey(key, false), themedKey(key, true)];
        return /-gradient-direction(?:-light)?$/.test(key)
            ? siblings.flatMap(key => [key, gradientGeometryKey(key, 'angle'), gradientGeometryKey(key, 'midpoint')])
            : siblings;
    }))];
}

// The light values a block takes over from its dark values: all of them,
// once any of its keys was set, so the light look stays as it was drawn
// with the one value. A block that was never set keeps its light defaults.
function lightSiblingCopies(isSet, darkValue) {
    return SIBLING_BLOCKS
        .filter(block => [...block.keys, ...block.triggers].some(isSet))
        .flatMap(block => block.keys.map(key => [`${key}-light`, darkValue(key)]));
}

// The stored value of a key. A style may override what get_value reads,
// and that must not be copied into stored keys.
function storedValue(settings, key) {
    return settings.get_user_value(key) ?? settings.get_default_value(key);
}

// Runs once. The flag is kept by Reset All, so a dark value set later is
// never copied.
export function migrateThemedValues(settings) {
    if (settings.get_boolean(THEMED_VALUES_MIGRATED_KEY))
        return;

    const copies = lightSiblingCopies(
        key => settings.get_user_value(key) !== null,
        key => settings.get_user_value(key)
    );
    for (const [key, value] of copies) {
        if (settings.get_user_value(key) === null)
            settings.set_value(key, value);
    }
    settings.set_boolean(THEMED_VALUES_MIGRATED_KEY, true);
}

// The values of a saved profile that holds only set values. A profile
// without the marker was saved before the light siblings existed. A key
// missing from the profile returns to its default, unless keptLive says
// that its restore keeps the current value. A block the profile lacks makes
// no copy, so a kept block keeps its values in both themes.
export function withThemedProfileValues(settings, values, keptLive = () => false) {
    if (values[THEMED_VALUES_VERSION_KEY])
        return values;

    const copies = lightSiblingCopies(
        key => Boolean(values[key]),
        key => values[key] ?? (keptLive(key) ? storedValue(settings, key) : settings.get_default_value(key))
    );
    return {
        ...values,
        ...Object.fromEntries(copies.filter(([key]) => !values[key])),
    };
}

// The values of an exported profile, which holds every key it knew of. In
// a profile exported before the light siblings existed, a block counts as
// set once a value differs from its default, or a key it lacks keeps a set
// value. The light values of the other blocks return to their defaults. A
// block the profile lacks keeps its values in both themes.
export function withThemedImportValues(settings, values) {
    const imported = new Map(values);
    const isSet = key => {
        if (!imported.has(key))
            return settings.get_user_value(key) !== null;

        const value = imported.get(key);
        return Boolean(value) && !value.equal(settings.get_default_value(key));
    };
    const copies = new Map(lightSiblingCopies(
        isSet,
        key => imported.has(key)
            ? imported.get(key) ?? settings.get_default_value(key)
            : storedValue(settings, key)
    ));
    const lightKeys = SIBLING_BLOCKS
        .filter(block => block.keys.some(key => imported.has(key)))
        .flatMap(block => block.keys.map(key => `${key}-light`));
    return [
        ...values,
        ...lightKeys.filter(key => !imported.has(key)).map(key => [key, copies.get(key) ?? null]),
    ];
}
