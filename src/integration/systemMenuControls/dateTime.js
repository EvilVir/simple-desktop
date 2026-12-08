// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {defineCategory, gsettingsToggle, N_} from './api.js';

export default defineCategory({
    id: 'date-time',
    title: N_('Date & time'),
    prefsTitle: N_('Date & Time'),
    icon: 'preferences-system-time-symbolic',
    controls: [
        gsettingsToggle({
            id: 'automatic-time-zone',
            title: N_('Automatic time zone'),
            prefsTitle: N_('Automatic Time Zone'),
            icon: 'mark-location-symbolic',
            schema: 'org.gnome.desktop.datetime',
            key: 'automatic-timezone',
        }),
    ],
});
