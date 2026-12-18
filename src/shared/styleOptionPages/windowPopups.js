// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The option pages of the "Window previews" and "Alt-Tab" groups (see styleOptions.js for the shape of
// a page).

import {ALT_TAB_GRID_SPACING, POPUP_SPACING_KEYS} from '../popupSpacing.js';
import {attentionPage} from './attention.js';
import {spacingOption} from './appPopups.js';

const N_ = text => text;
const GRID_ALT_TAB = {requires: ['grid-alt-tab-enabled', true, N_('Needs Grid Alt-Tab')]};

export const WINDOW_MINIATURE_HEIGHT_KEY = 'window-preview-miniature-max-height';
export const WINDOW_MINIATURE_WIDTH_KEY = 'window-preview-miniature-max-width';
export const ALT_TAB_MAX_HEIGHT_KEY = 'grid-alt-tab-max-card-size';
export const ALT_TAB_MAX_WIDTH_KEY = 'grid-alt-tab-max-card-width';

// A size whose leftmost position (0) leaves it as the popup has it.
const maxSize = (key, title, subtitle, lower, upper, extra = {}) => ({
    key, title, subtitle, kind: 'popup-size', lower, upper, step: 10, defaultLabel: N_('No limit'),
    valid: value => Number.isInteger(value) && value >= lower && value <= upper, ...extra,
});

export const PAGES = {
    'windowPopups-miniatures': [
        {id: 'size', title: N_('Size'), look: 'first', groups: [
            {title: N_('Size'), options: [
                maxSize(WINDOW_MINIATURE_HEIGHT_KEY, N_('Maximum height'),
                    N_('Largest miniature height; each window keeps its shape'), 0, 1000),
                maxSize(WINDOW_MINIATURE_WIDTH_KEY, N_('Maximum width'),
                    N_('Largest miniature width; each window keeps its shape'), 0, 1000),
            ]},
        ]},
    ],
    'windowPopups-popups': [
        {id: 'previews', title: N_('Previews'), groups: [
            {title: N_('Previews'), options: [
                {key: 'window-preview-offset', enabledKey: 'window-preview-offset-enabled', kind: 'off-slider',
                    title: N_('Custom preview distance'),
                    subtitle: N_('Distance of the preview from the icon; negative values tuck it under the icons'),
                    lower: -128, upper: 128, unit: 'px'},
                {key: 'window-preview-enhanced-style', title: N_('Enhanced'), kind: 'bool',
                    subtitle: N_('Use a more spacious style for the preview box')},
                spacingOption(POPUP_SPACING_KEYS.preview, N_('Spacing'),
                    N_('Space between the window previews'), 80,
                    settings => settings.get_boolean('window-preview-enhanced-style') ? 11 : 8),
            ]},
        ]},
    ],
    'altTab-popups': [
        {id: 'preview-size', title: N_('Preview size'), groups: [
            {title: N_('Preview size'), options: [
                {key: ALT_TAB_MAX_HEIGHT_KEY, title: N_('Maximum height'), kind: 'popup-size',
                    subtitle: N_('Largest preview height in pixels; widths follow each window’s shape'),
                    lower: 60, upper: 1000, step: 10, ...GRID_ALT_TAB,
                    valid: value => Number.isInteger(value) && value >= 60 && value <= 1000},
                maxSize(ALT_TAB_MAX_WIDTH_KEY, N_('Maximum width'),
                    N_('Largest preview width in pixels; each window keeps its shape'), 0, 2000, GRID_ALT_TAB),
            ]},
        ]},
        {id: 'grid', title: N_('Alt-Tab grid'), groups: [
            {title: N_('Alt-Tab grid'), options: [
                spacingOption(ALT_TAB_GRID_SPACING, N_('Alt-Tab grid'),
                    N_('Space between the window cards of the Alt-Tab grid'), 96, [12, 12], GRID_ALT_TAB),
            ]},
        ]},
    ],
    'windowPopups-cards': [attentionPage('previewItemAttention')],
    'altTab-cards': [attentionPage('altTabItemAttention')],
};
