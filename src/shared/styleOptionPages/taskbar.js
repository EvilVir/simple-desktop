// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The option pages of the "Taskbar and dock" group (see styleOptions.js for
// the shape of a page).

const N_ = text => text;

export const PAGES = {
    'taskbar-bar': [
        {id: 'theme', title: N_('Theme'), bars: true, groups: [
            {title: N_('Theme'), options: [
                {key: 'panel-theme', followKey: 'panel-theme-follow-system', title: N_('Theme'), kind: 'theme',
                    dock: {key: 'dock-panel-theme', followKey: 'dock-panel-theme-follow-system'}},
            ]},
        ]},
    ],
};
