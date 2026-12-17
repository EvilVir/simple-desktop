// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The option pages of the "Window previews" and "Alt-Tab" groups (see styleOptions.js for the shape of
// a page).

import {ALT_TAB_GRID_SPACING, POPUP_SPACING_KEYS} from '../popupSpacing.js';
import {spacingOption} from './appPopups.js';

const N_ = text => text;
const GRID_ALT_TAB = {requires: ['grid-alt-tab-enabled', true, N_('Needs Grid Alt-Tab')]};

export const WINDOW_MINIATURE_SIZE_KEY = 'window-preview-miniature-max-size';

export const PAGES = {
    'windowPopups-miniatures': [
        {id: 'size', title: N_('Size'), look: 'first', groups: [
            {title: N_('Size'), options: [
                {key: WINDOW_MINIATURE_SIZE_KEY, title: N_('Maximum size'), kind: 'auto-int',
                    subtitle: N_('Limit the longest edge while keeping each window’s shape'),
                    auto: 0, lower: 60, upper: 500, step: 10, unit: 'px'},
            ]},
        ]},
    ],
    'windowPopups-popups': [
        {id: 'previews', title: N_('Previews'), groups: [
            {title: N_('Previews'), options: [
                {key: 'window-preview-offset', enabledKey: 'window-preview-offset-enabled', kind: 'off-slider',
                    title: N_('Custom preview distance'),
                    subtitle: N_('Distance of the preview from the icon; negative values tuck it under the icons'),
                    lower: -64, upper: 64, unit: 'px'},
                {key: 'window-preview-enhanced-style', title: N_('Enhanced'), kind: 'bool',
                    subtitle: N_('Use a more spacious style for the preview box')},
                spacingOption(POPUP_SPACING_KEYS.preview, N_('Spacing'),
                    N_('Space between the window previews'), 40,
                    settings => settings.get_boolean('window-preview-enhanced-style') ? 11 : 8),
            ]},
        ]},
    ],
    'altTab-popups': [
        {id: 'alt-tab', title: N_('Alt-Tab'), groups: [
            {title: N_('Alt-Tab'), options: [
                {key: 'grid-alt-tab-max-card-size', title: N_('Alt-Tab preview size'), kind: 'popup-size',
                    subtitle: N_('Largest preview height in pixels; widths follow each window’s shape'),
                    lower: 120, upper: 500, step: 10, ...GRID_ALT_TAB,
                    valid: value => Number.isInteger(value) && value >= 120 && value <= 500},
                spacingOption(ALT_TAB_GRID_SPACING, N_('Alt-Tab grid'),
                    N_('Space between the window cards of the Alt-Tab grid'), 48, [12, 12], GRID_ALT_TAB),
            ]},
        ]},
    ],
};
