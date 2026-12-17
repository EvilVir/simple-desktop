// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The option pages of the "Folder, overflow and tray popups" group (see styleOptions.js for the shape of
// a page).

import {POPUP_SPACING_KEYS} from '../popupSpacing.js';

const N_ = text => text;

export function spacingOption({spacing, vertical}, title, subtitle, upper, initial, extra = {}) {
    const valid = value => Number.isInteger(value) && value >= -1 && value <= upper;
    return {
        key: spacing, title, subtitle, upper, initial, valid, ...extra,
        kind: vertical ? 'grid-spacing' : 'popup-spacing',
        relatedKeys: vertical ? [{key: vertical, valid}] : [],
    };
}

export const PAGES = {
    'appPopups-popups': [
        {id: 'folder-popup', title: N_('Folder popup'), groups: [
            {title: N_('Folder popup'), options: [
                {key: 'app-folder-popup-layout', title: N_('Layout'), kind: 'choice',
                    subtitle: N_('How applications are arranged in the folder popup'),
                    choices: [['grid', N_('Grid')], ['list', N_('List')]]},
                {key: 'app-folder-popup-columns', title: N_('Grid Columns'), kind: 'popup-size',
                    subtitle: N_('Number of columns in the grid layout, 0 for automatic'),
                    lower: 0, upper: 12, unit: '', defaultLabel: N_('Automatic'),
                    requires: ['app-folder-popup-layout', 'grid'],
                    valid: value => Number.isInteger(value) && value >= 0 && value <= 12},
                {key: 'app-folder-popup-icon-size', title: N_('Icon Size'), kind: 'int',
                    subtitle: N_('Size of the applications compared to the panel icons'),
                    lower: 50, upper: 200, unit: '%'},
                {key: 'app-folder-popup-gap', title: N_('Distance From Icon'), kind: 'int',
                    subtitle: N_('Space between the folder icon and its popup'), lower: -48, upper: 48, unit: 'px'},
                {key: 'app-folder-popup-show-app-names', title: N_('Show App Names'), kind: 'bool',
                    subtitle: N_('Show the application names next to their icons')},
                {key: 'app-folder-popup-show-folder-name', title: N_('Show Folder Name'), kind: 'bool',
                    subtitle: N_('Show the folder name at the top of the popup')},
                spacingOption(POPUP_SPACING_KEYS.folderPopup, N_('Spacing'),
                    N_('Space between the applications of a folder popup'), 40, [2, 2]),
            ]},
        ]},
        {id: 'tray-menu', title: N_('Tray menu'), groups: [
            {title: N_('Tray menu'), options: [
                spacingOption(POPUP_SPACING_KEYS.tray, N_('Spacing'),
                    N_('Space between the icons of the tray icon arrow menu'), 48, [16, 16]),
                {key: 'tray-overflow-menu-icon-size', title: N_('Icon Size'), kind: 'popup-size',
                    subtitle: N_('Size of the icons in the tray icon arrow menu'), lower: 0, upper: 64,
                    defaultLabel: N_('Default'),
                    valid: value => Number.isInteger(value) && value >= 0 && value <= 64},
            ]},
        ]},
    ],
    'appPopups-items': [
        {id: 'folder-popup', title: N_('Folder popup'), groups: [
            {title: N_('Folder popup'), options: [
                {key: 'app-folder-popup-highlight-enabled', title: N_('Highlight Items'), kind: 'bool',
                    subtitle: N_('Show the hover and focus highlight on apps in the popup')},
            ]},
        ]},
    ],
};
