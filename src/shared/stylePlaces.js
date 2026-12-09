// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {HIGHLIGHT_STYLE_SCOPES} from './highlightStyleScopes.js';
import {POPUP_STYLE_SCOPES} from './popupStyleSettings.js';

// The places that take a named style, and the setting keys each one draws
// with. The keys are no longer stored: their values come from the style the
// place uses (see styleKeyBackend.js), and from their defaults while it uses
// none. Each key entry is [key, field, theme]: the theme is 'dark' or
// 'light' for a value of that theme, null for a value of both themes and
// 'panel' for the theme of the panel the place belongs to.

const N_ = text => text;

function themed(dark, light, field) {
    return [[dark, field, 'dark'], [light, field, 'light']];
}

function sibling(key, field) {
    return themed(key, `${key}-light`, field);
}

// The fields of a background with an optional gradient and border.
function surfaceEntries(prefix, {lightOf = key => `${key}-light`} = {}) {
    const pair = (suffix, field) => themed(`${prefix}${suffix}`, lightOf(`${prefix}${suffix}`), field);
    return [
        ...pair('custom-color-enabled', 'hasBg'),
        ...pair('color', 'bg'),
        ...pair('gradient-enabled', 'hasGradient'),
        ...pair('gradient-color', 'gradient'),
        ...pair('gradient-direction', 'direction'),
        ...pair('transparency', 'transparency'),
        ...pair('border-custom-color-enabled', 'hasBorder'),
        ...pair('border-color', 'border'),
        ...pair('border-transparency', 'borderTransparency'),
    ];
}

function textEntries(prefix) {
    return [
        ...sibling(`${prefix}text-color-enabled`, 'hasText'),
        ...sibling(`${prefix}text-color`, 'text'),
        [`${prefix}font`, 'font', null],
    ];
}

function popupScopeEntries(scope) {
    return [
        [`${scope}-style-override`, 'assigned', null],
        ...surfaceEntries(`${scope}-`),
        ...textEntries(`${scope}-`),
        [`${scope}-blur-enabled`, 'blurEnabled', null],
        [`${scope}-blur-mode`, 'blurMode', null],
        [`${scope}-blur-radius`, 'blurRadius', null],
    ];
}

function highlightScopeEntries(scope) {
    return [
        [`${scope}-style-override`, 'assigned', null],
        ...surfaceEntries(`${scope}-`),
        [`${scope}-blur-enabled`, 'blurEnabled', null],
        [`${scope}-blur-radius`, 'blurRadius', null],
    ];
}

function iconHighlightEntries(prefix) {
    return [
        ...surfaceEntries(`${prefix}highlight-`),
        [`${prefix}highlight-blur-enabled`, 'blurEnabled', null],
        [`${prefix}highlight-blur-radius`, 'blurRadius', null],
    ];
}

function globalPopupEntries() {
    const scheme = (name, theme) => {
        const key = suffix => `popup-${name}-${suffix}`;
        return [
            [key('style-enabled'), 'assigned', theme],
            [key('color'), 'bg', theme],
            [key('gradient-enabled'), 'hasGradient', theme],
            [key('gradient-color'), 'gradient', theme],
            [key('gradient-direction'), 'direction', theme],
            [key('transparency'), 'transparency', theme],
            [key('border-color'), 'border', theme],
            [key('border-transparency'), 'borderTransparency', theme],
            [key('text-color-enabled'), 'hasText', theme],
            [key('text-color'), 'text', theme],
        ];
    };
    return [
        ...scheme('dark', 'dark'),
        ...scheme('light', 'light'),
        ['popup-font', 'font', null],
        ['popup-blur-enabled', 'blurEnabled', null],
        ['popup-blur-mode', 'blurMode', null],
        ['popup-blur-radius', 'blurRadius', null],
    ];
}

function panelEntries(prefix) {
    return [
        [`${prefix}custom-panel-color-enabled`, 'anyBg', null],
        ...sibling(`${prefix}custom-panel-color`, 'bg'),
        ...sibling(`${prefix}custom-panel-gradient-enabled`, 'hasGradient'),
        ...sibling(`${prefix}custom-panel-gradient-color`, 'gradient'),
        ...sibling(`${prefix}custom-panel-gradient-direction`, 'direction'),
        [`${prefix}transparency-level`, 'transparency', 'panel'],
        ...themed(`${prefix}panel-border-enabled`, `${prefix}panel-border-light-enabled`, 'hasBorder'),
        ...themed(`${prefix}panel-border-color`, `${prefix}panel-border-light-color`, 'border'),
        ...themed(`${prefix}panel-border-transparency`, `${prefix}panel-border-light-transparency`,
            'borderTransparency'),
        [`${prefix}native-blur-enabled`, 'blurEnabled', null],
        [`${prefix}native-blur-mode`, 'blurMode', null],
        [`${prefix}native-blur-radius`, 'blurRadius', null],
    ];
}

function folderIconEntries() {
    const key = suffix => `app-folder-icon-${suffix}`;
    return [
        ...sibling(key('background-color'), 'bg'),
        ...sibling(key('background-transparency'), 'transparency'),
        ...sibling(key('gradient-enabled'), 'hasGradient'),
        ...sibling(key('gradient-color'), 'gradient'),
        ...sibling(key('gradient-direction'), 'direction'),
        ...sibling(key('border-color'), 'border'),
        ...sibling(key('border-transparency'), 'borderTransparency'),
    ];
}

function previewHighlightEntries() {
    const key = suffix => `window-preview-highlight-${suffix}`;
    return [
        ...sibling(key('custom-enabled'), 'assigned'),
        ...sibling(key('color'), 'bg'),
        ...sibling(key('gradient-enabled'), 'hasGradient'),
        ...sibling(key('gradient-color'), 'gradient'),
        ...sibling(key('gradient-direction'), 'direction'),
        ...sibling(key('transparency'), 'transparency'),
        ...sibling(key('border-custom-color-enabled'), 'hasBorder'),
        ...sibling(key('border-color'), 'border'),
        ...sibling(key('border-transparency'), 'borderTransparency'),
        [key('blur-enabled'), 'blurEnabled', null],
        [key('blur-radius'), 'blurRadius', null],
    ];
}

function appLabelEntries(prefix) {
    return [
        [`${prefix}group-apps-label-font-size`, 'none', null],
        [`${prefix}group-apps-label-font-weight`, 'none', null],
        ...textEntries(`${prefix}group-apps-label-`),
    ];
}

// What a place shows while it uses no style of its own.
export const PLACE_DEFAULT = Object.freeze({
    THEME: 'theme',
    POPUPS: 'popups',
    HIGHLIGHT: 'highlight',
});

function place(id, title, entries, {inherits = PLACE_DEFAULT.THEME, themeKey = 'panel-theme', text = false} = {}) {
    return Object.freeze({id, title, entries, inherits, themeKey, text});
}

const HIGHLIGHT_TITLES = {
    folderPopup: N_('Folder Popup Highlight'),
    startButton: N_('Start Button Highlight'),
    clock: N_('Clock Highlight'),
    system: N_('System Menu Highlight'),
    tray: N_('Tray Icon Arrow Highlight'),
    folderMenu: N_('Folder Menu Highlight'),
};

const POPUP_TITLES = {
    folderPopup: N_('Folder Popup'),
    clock: N_('Clock Menu'),
    system: N_('System Menu'),
    tray: N_('Tray Icon Menu'),
    folderMenu: N_('Folder Menu'),
    startMenu: N_('Start Menu'),
    preview: N_('Window Previews'),
};

export function highlightPlaceId(scope) {
    return `${scope}Highlight`;
}

export function popupPlaceId(scope) {
    return `${scope}Popup`;
}

export const STYLE_PLACES = Object.freeze([
    place('taskbar', N_('Taskbar'), panelEntries('')),
    place('dock', N_('Dock'), panelEntries('dock-'), {themeKey: 'dock-panel-theme'}),
    place('popups', N_('Menus and Popups'), globalPopupEntries(), {text: true}),
    ...Object.entries(POPUP_STYLE_SCOPES).map(([scope, prefix]) =>
        place(popupPlaceId(scope), POPUP_TITLES[scope], popupScopeEntries(prefix),
            {inherits: PLACE_DEFAULT.POPUPS, text: true})),
    place('highlight', N_('Application Icon Highlight'), iconHighlightEntries('')),
    place('defaultPanelHighlight', N_('Default Panel Application Highlight'),
        iconHighlightEntries('default-panel-window-')),
    ...Object.entries(HIGHLIGHT_STYLE_SCOPES).map(([scope, prefix]) =>
        place(highlightPlaceId(scope), HIGHLIGHT_TITLES[scope], highlightScopeEntries(prefix),
            {inherits: PLACE_DEFAULT.HIGHLIGHT})),
    place('previewHighlight', N_('Window Preview Highlight'), previewHighlightEntries()),
    place('folderIcon', N_('Folder Icon Background'), folderIconEntries()),
    place('appLabels', N_('Application Labels'), appLabelEntries(''), {text: true}),
    place('defaultPanelAppLabels', N_('Default Panel Application Labels'),
        appLabelEntries('default-panel-window-'), {text: true}),
]);

export const STYLE_PLACE_IDS = Object.freeze(STYLE_PLACES.map(entry => entry.id));

export function stylePlace(id) {
    return STYLE_PLACES.find(entry => entry.id === id) ?? null;
}

// Every key a place draws with, mapped to its place and entry.
export const STYLE_PLACE_KEYS = new Map(STYLE_PLACES.flatMap(entry =>
    entry.entries.map(([key, field, theme]) => [key, {place: entry, field, theme}])));

// The value of a field of a style, or the default when the style leaves it
// to the place. A missing style draws every key at its default.
export function styleFieldValue(style, field, theme, fallback) {
    if (!style || field === 'none')
        return fallback;

    const values = style[theme] ?? {};
    const hasBackground = typeof values.background === 'string';
    switch (field) {
    case 'assigned':
        return true;
    case 'hasBg':
        return hasBackground;
    case 'anyBg':
        return typeof style.dark?.background === 'string' ||
            typeof style.light?.background === 'string';
    case 'bg':
        return hasBackground ? values.background : fallback;
    case 'hasGradient':
        return hasBackground ? typeof values.gradient === 'string' : fallback;
    case 'gradient':
        return hasBackground && typeof values.gradient === 'string' ? values.gradient : fallback;
    case 'direction':
        return hasBackground && typeof values.gradient === 'string'
            ? values.direction ?? fallback
            : fallback;
    case 'transparency':
        return Number.isInteger(values.transparency) ? values.transparency : fallback;
    case 'hasBorder':
        return typeof values.border === 'string';
    case 'border':
        return typeof values.border === 'string' ? values.border : fallback;
    case 'borderTransparency':
        return typeof values.border === 'string' && Number.isInteger(values.borderTransparency)
            ? values.borderTransparency
            : fallback;
    case 'hasText':
        return typeof values.text === 'string';
    case 'text':
        return typeof values.text === 'string' ? values.text : fallback;
    case 'font':
        return typeof style.font === 'string' ? style.font : fallback;
    case 'blurEnabled':
        return Boolean(style.blur?.enabled);
    case 'blurRadius':
        return Number.isInteger(style.blur?.radius) ? style.blur.radius : fallback;
    case 'blurMode':
        return style.blur?.mode === 'dynamic' || style.blur?.mode === 'static'
            ? style.blur.mode
            : fallback;
    default:
        return fallback;
    }
}
