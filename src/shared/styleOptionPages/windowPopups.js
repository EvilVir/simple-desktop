// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The option pages of the "Window popups" group (see styleOptions.js for the shape of
// a page).

import {ALT_TAB_GRID_SPACING, POPUP_SPACING_KEYS} from '../popupSpacing.js';
import {spacingOption} from './appPopups.js';

const N_ = text => text;
const GRID_ALT_TAB = {requires: ['grid-alt-tab-enabled', true, N_('Needs Grid Alt-Tab')]};

export const PAGES = {
    'windowPopups-popups': [
        {id: 'previews', title: N_('Previews'), groups: [
            {title: N_('Previews'), options: [
                {key: 'window-preview-offset-enabled', title: N_('Custom Preview Distance'), kind: 'switch',
                    subtitle: N_('Measure the distance of the preview from the icon'), children: [
                        {key: 'window-preview-offset', title: N_('Distance From Icon'), kind: 'int',
                            subtitle: N_('Negative values tuck the preview under the icons'), lower: -64, upper: 64, unit: 'px'},
                    ]},
                {key: 'window-preview-enhanced-style', title: N_('Enhanced'), kind: 'bool',
                    subtitle: N_('Use a more spacious style for the preview box')},
                spacingOption(POPUP_SPACING_KEYS.preview, N_('Window previews'),
                    N_('Space between the window previews'), 40,
                    settings => settings.get_boolean('window-preview-enhanced-style') ? 11 : 8),
            ]},
        ]},
    ],
    'windowPopups-altTabPopups': [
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
