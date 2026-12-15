// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The option pages of the "Menu popups" group (see styleOptions.js for the shape of
// a page).

import {POPUP_SPACING_KEYS} from '../popupSpacing.js';
import {spacingOption} from './appPopups.js';

const N_ = text => text;

export const PAGES = {
    'menus-popups': [
        {id: 'spacing', title: N_('Spacing'), groups: [
            {title: N_('Spacing'), options: [
                spacingOption(POPUP_SPACING_KEYS.folderMenu, N_('Folder menu'),
                    N_('Space between the items of the folder menu'), 24, 0),
            ]},
        ]},
    ],
};
