// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {defineCategory, gsettingsChoice, gsettingsToggle, N_} from './api.js';

export default defineCategory({
    id: 'windows-workspaces',
    title: N_('Windows & workspaces'),
    prefsTitle: N_('Windows & Workspaces'),
    icon: 'preferences-desktop-multitasking-symbolic',
    controls: [
        gsettingsToggle({
            id: 'hot-corner',
            title: N_('Hot corner'),
            prefsTitle: N_('Hot Corner'),
            icon: 'view-app-grid-symbolic',
            schema: 'org.gnome.desktop.interface',
            key: 'enable-hot-corners',
        }),
        gsettingsChoice({
            id: 'focus-mode',
            title: N_('Focus mode'),
            prefsTitle: N_('Focus Mode'),
            icon: 'focus-windows-symbolic',
            schema: 'org.gnome.desktop.wm.preferences',
            key: 'focus-mode',
            choices: [
                {id: 'click', label: N_('Click to focus')},
                {id: 'sloppy', label: N_('Focus on hover')},
                {id: 'mouse', label: N_('Focus follows mouse')},
            ],
        }),
    ],
});
