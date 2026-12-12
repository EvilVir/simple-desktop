// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {
    defineCategory,
    defineControl,
    gsettingsRange,
    gsettingsToggle,
    N_,
} from './api.js';

const APPLICATIONS_SCHEMA = 'org.gnome.desktop.a11y.applications';
const A11Y_KEYBOARD_SCHEMA = 'org.gnome.desktop.a11y.keyboard';

// The text scale that Large text turns on, as in the Shell's own
// accessibility menu.
const LARGE_TEXT_FACTOR = 1.25;

const largeText = defineControl({
    id: 'large-text',
    type: 'toggle',
    title: N_('Large text'),
    prefsTitle: N_('Large Text'),
    icon: 'preferences-desktop-font-symbolic',
    create(ctx) {
        const settings = ctx.settings('org.gnome.desktop.interface', ['text-scaling-factor']);
        if (!settings)
            return null;

        const sync = () => ctx.setValue(settings.get_double('text-scaling-factor') > 1);
        ctx.connect(settings, 'changed::text-scaling-factor', sync);
        sync();
        return {
            set: on => {
                if (on)
                    settings.set_double('text-scaling-factor', LARGE_TEXT_FACTOR);
                else
                    settings.reset('text-scaling-factor');
            },
        };
    },
});

export default defineCategory({
    id: 'accessibility',
    title: N_('Accessibility'),
    icon: 'preferences-desktop-accessibility-symbolic',
    controls: [
        gsettingsToggle({
            id: 'high-contrast',
            title: N_('High contrast'),
            prefsTitle: N_('High Contrast'),
            icon: 'display-brightness-symbolic',
            schema: 'org.gnome.desktop.a11y.interface',
            key: 'high-contrast',
        }),
        largeText,
        gsettingsToggle({
            id: 'screen-reader',
            title: N_('Screen reader'),
            prefsTitle: N_('Screen Reader'),
            icon: 'audio-speakers-symbolic',
            schema: APPLICATIONS_SCHEMA,
            key: 'screen-reader-enabled',
        }),
        gsettingsToggle({
            id: 'screen-keyboard',
            title: N_('Screen keyboard'),
            prefsTitle: N_('Screen Keyboard'),
            icon: 'input-keyboard-symbolic',
            schema: APPLICATIONS_SCHEMA,
            key: 'screen-keyboard-enabled',
        }),
        gsettingsToggle({
            id: 'magnifier',
            title: N_('Magnifier'),
            icon: 'zoom-in-symbolic',
            schema: APPLICATIONS_SCHEMA,
            key: 'screen-magnifier-enabled',
        }),
        gsettingsRange({
            id: 'magnifier-zoom',
            title: N_('Magnifier zoom'),
            prefsTitle: N_('Magnifier Zoom'),
            icon: 'zoom-in-symbolic',
            schema: 'org.gnome.desktop.a11y.magnifier',
            key: 'mag-factor',
            min: 1,
            max: 20,
            step: 0.25,
        }),
        gsettingsToggle({
            id: 'sticky-keys',
            title: N_('Sticky keys'),
            prefsTitle: N_('Sticky Keys'),
            icon: 'preferences-desktop-keyboard-symbolic',
            schema: A11Y_KEYBOARD_SCHEMA,
            key: 'stickykeys-enable',
        }),
        gsettingsToggle({
            id: 'slow-keys',
            title: N_('Slow keys'),
            prefsTitle: N_('Slow Keys'),
            icon: 'preferences-desktop-keyboard-symbolic',
            schema: A11Y_KEYBOARD_SCHEMA,
            key: 'slowkeys-enable',
        }),
        gsettingsToggle({
            id: 'bounce-keys',
            title: N_('Bounce keys'),
            prefsTitle: N_('Bounce Keys'),
            icon: 'preferences-desktop-keyboard-symbolic',
            schema: A11Y_KEYBOARD_SCHEMA,
            key: 'bouncekeys-enable',
        }),
        gsettingsToggle({
            id: 'mouse-keys',
            title: N_('Mouse keys'),
            prefsTitle: N_('Mouse Keys'),
            icon: 'input-dialpad-symbolic',
            schema: A11Y_KEYBOARD_SCHEMA,
            key: 'mousekeys-enable',
        }),
        gsettingsToggle({
            id: 'visual-alerts',
            title: N_('Visual alerts'),
            prefsTitle: N_('Visual Alerts'),
            icon: 'dialog-warning-symbolic',
            schema: 'org.gnome.desktop.wm.preferences',
            key: 'visual-bell',
        }),
    ],
});
