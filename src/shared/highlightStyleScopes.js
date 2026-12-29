// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The places whose highlight can override the application icon highlight.
export const HIGHLIGHT_STYLE_SCOPES = Object.freeze({
    folderPopup: 'app-folder-popup-highlight',
    startButton: 'start-button-highlight',
    clock: 'clock-highlight',
    system: 'system-menu-highlight',
    tray: 'tray-overflow-highlight',
    folderMenu: 'folder-menu-highlight',
});

// Each key of the application icon highlight and the field of a scope that
// replaces it while the scope overrides the highlight.
export const HIGHLIGHT_STYLE_FIELDS = Object.freeze({
    'highlight-custom-color-enabled': 'custom-color-enabled',
    'highlight-color': 'color',
    'highlight-gradient-enabled': 'gradient-enabled',
    'highlight-gradient-color': 'gradient-color',
    'highlight-gradient-direction': 'gradient-direction',
    'highlight-gradient-angle': 'gradient-angle',
    'highlight-gradient-midpoint': 'gradient-midpoint',
    'highlight-transparency': 'transparency',
    'highlight-border-custom-color-enabled': 'border-custom-color-enabled',
    'highlight-border-color': 'border-color',
    'highlight-border-transparency': 'border-transparency',
    'highlight-border-width': 'border-width',
    'highlight-blur-enabled': 'blur-enabled',
    'highlight-blur-radius': 'blur-radius',
    'highlight-blur-opacity': 'blur-opacity',
    // Whether a color comes from the icon: theme, custom, dominant or accent.
    'highlight-color-source': 'color-source',
    'highlight-gradient-color-source': 'gradient-color-source',
});

// A highlight can have a style of its own while its element is hovered,
// pressed, focused and hovered, and open (its menu shown). Each state has
// these keys, without a light sibling, after the prefix of its highlight:
// highlight- for the application icons, default-panel-window-highlight- for
// the default panel and the scope followed by - for a scope. Every
// highlight has the keys of every state, as a scope reads those of the
// application icons while it has no style of its own
// (highlightScopeSettings.js); stylePlaces.js:HIGHLIGHT_PLACE_STATES gives
// a place only to the states a highlight shows.
export const HIGHLIGHT_STATES = Object.freeze(['hover', 'pressed', 'focus-hover', 'open']);

export const HIGHLIGHT_STATE_FIELDS = Object.freeze([
    'style-override',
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
    // Whether the border is left to the theme (elementStylePlaces.js:
    // themeBorder).
    'theme-border',
    'color-source',
    'gradient-color-source',
    'border-color-source',
]);

export function highlightStateKey(prefix, state, field) {
    return `${prefix}${state}-${field}`;
}

// The state keys of a highlight.
export function highlightStateKeys(prefix) {
    return HIGHLIGHT_STATES.flatMap(state =>
        HIGHLIGHT_STATE_FIELDS.map(field => highlightStateKey(prefix, state, field)));
}

// The prefixes of every highlight that can have state styles.
export const HIGHLIGHT_STATE_PREFIXES = Object.freeze([
    'highlight-',
    'default-panel-window-highlight-',
    ...Object.values(HIGHLIGHT_STYLE_SCOPES).map(scope => `${scope}-`),
]);

export function highlightOverrideKey(scope) {
    return `${scope}-style-override`;
}

// The keys of a scope with a value for each theme, grouped like the keys of
// the application icon highlight.
export function highlightScopeBlocks(scope) {
    const keys = fields => fields.map(field => `${scope}-${field}`);
    return [
        {keys: keys([
            'custom-color-enabled',
            'color',
            'gradient-enabled',
            'gradient-color',
            'gradient-direction',
            'gradient-angle',
            'gradient-midpoint',
        ])},
        {keys: keys(['transparency'])},
        {keys: keys(['border-custom-color-enabled', 'border-color', 'border-transparency'])},
    ];
}

// The keys of a scope that hold a dark or theme-less value.
export function highlightScopeKeys(scope) {
    return [
        highlightOverrideKey(scope),
        ...Object.values(HIGHLIGHT_STYLE_FIELDS).map(field => `${scope}-${field}`),
        ...highlightStateKeys(`${scope}-`),
    ];
}
