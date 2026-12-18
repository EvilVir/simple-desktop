// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The option pages of the "Start menu and Spotlight popups" group (see styleOptions.js for the shape of
// a page).

import {START_MENU_GRID_SPACING} from '../popupSpacing.js';
import {attentionPage} from './attention.js';
import {spacingOption} from './appPopups.js';

const N_ = text => text;

const THEMES = [['dark', N_('Dark')], ['light', N_('Light')], ['shell', N_('GNOME Shell')]];

export const PAGES = {
    'startMenu-popups': [
        {id: 'theme', title: N_('Theme'), groups: [
            {title: N_('Theme'), options: [
                {key: 'start-menu-follow-panel-theme', title: N_('Match Taskbar Theme'), kind: 'start-menu-theme',
                    subtitle: N_('Use the taskbar’s effective light or dark appearance'),
                    relatedKeys: [{key: 'start-menu-theme', valid: value => THEMES.some(([theme]) => theme === value)}],
                    valid: value => typeof value === 'boolean', choices: THEMES,
                    themeTitle: N_('Start Menu Theme'),
                    themeSubtitle: N_('Use a custom appearance or follow the GNOME Shell theme')},
                {key: 'start-menu-follow-panel-transparency', title: N_('Match Taskbar Transparency'),
                    kind: 'start-menu-transparency', valid: value => typeof value === 'boolean',
                    subtitle: N_('Use the taskbar’s configured transparency level')},
            ]},
        ]},
        {id: 'spacing', title: N_('Spacing'), groups: [
            {title: N_('Spacing'), options: [
                spacingOption(START_MENU_GRID_SPACING, N_('Start menu grid'),
                    N_('Space between the items of the Start menu grids'), 96, [5, 4],
                    {requires: ['windows-start-menu-enabled', true, N_('Needs Eleven Start Menu')]}),
            ]},
        ]},
    ],
    'startMenu-apps': [attentionPage('startMenuPinnedAttention')],
};
