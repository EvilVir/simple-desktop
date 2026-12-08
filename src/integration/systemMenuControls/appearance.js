// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {defineCategory, gsettingsRange, N_} from './api.js';

export default defineCategory({
    id: 'appearance',
    title: N_('Appearance'),
    icon: 'preferences-desktop-appearance-symbolic',
    controls: [
        // Each step resizes the whole Shell, so the value is written when
        // the slider is released.
        gsettingsRange({
            id: 'text-size',
            title: N_('Text size'),
            prefsTitle: N_('Text Size'),
            icon: 'preferences-desktop-font-symbolic',
            schema: 'org.gnome.desktop.interface',
            key: 'text-scaling-factor',
            min: 0.5,
            max: 3,
            step: 0.05,
            applyOnRelease: true,
        }),
    ],
});
