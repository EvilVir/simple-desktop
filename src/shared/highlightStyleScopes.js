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
    'highlight-transparency': 'transparency',
    'highlight-border-custom-color-enabled': 'border-custom-color-enabled',
    'highlight-border-color': 'border-color',
    'highlight-border-transparency': 'border-transparency',
    'highlight-border-width': 'border-width',
    'highlight-blur-enabled': 'blur-enabled',
    'highlight-blur-radius': 'blur-radius',
});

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
    ];
}
