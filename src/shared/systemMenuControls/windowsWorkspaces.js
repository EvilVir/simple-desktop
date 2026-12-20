// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {defineCategory, defineControl, gsettingsChoice, gsettingsToggle, N_} from './api.js';

const MUTTER_SCHEMA = 'org.gnome.mutter';

// The number of fixed workspaces. With dynamic workspaces the Shell adds and
// removes them itself, so the slider shows only while they are off.
const workspaceCount = defineControl({
    id: 'workspace-count',
    type: 'slider',
    title: N_('Number of workspaces'),
    prefsTitle: N_('Number of Workspaces'),
    icon: 'view-grid-symbolic',
    min: 1,
    max: 10,
    step: 1,
    create(ctx) {
        const settings = ctx.settings('org.gnome.desktop.wm.preferences', ['num-workspaces']);
        const mutter = ctx.settings(MUTTER_SCHEMA, ['dynamic-workspaces']);
        if (!settings || !mutter)
            return null;

        const sync = () => {
            ctx.setAvailable(!mutter.get_boolean('dynamic-workspaces'));
            ctx.setValue(Math.min(10, settings.get_int('num-workspaces')));
        };
        ctx.connect(settings, 'changed::num-workspaces', sync);
        ctx.connect(mutter, 'changed::dynamic-workspaces', sync);
        sync();
        return {set: value => settings.set_int('num-workspaces', Math.round(value))};
    },
});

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
        gsettingsToggle({
            id: 'edge-tiling',
            title: N_('Edge tiling'),
            prefsTitle: N_('Edge Tiling'),
            icon: 'view-dual-symbolic',
            schema: MUTTER_SCHEMA,
            key: 'edge-tiling',
        }),
        gsettingsToggle({
            id: 'dynamic-workspaces',
            title: N_('Dynamic workspaces'),
            prefsTitle: N_('Dynamic Workspaces'),
            icon: 'view-paged-symbolic',
            schema: MUTTER_SCHEMA,
            key: 'dynamic-workspaces',
        }),
        workspaceCount,
        gsettingsToggle({
            id: 'workspaces-only-on-primary',
            title: N_('Workspaces on primary display only'),
            prefsTitle: N_('Workspaces on Primary Display Only'),
            icon: 'video-display-symbolic',
            schema: MUTTER_SCHEMA,
            key: 'workspaces-only-on-primary',
        }),
        gsettingsToggle({
            id: 'center-new-windows',
            title: N_('Center new windows'),
            prefsTitle: N_('Center New Windows'),
            icon: 'format-justify-center-symbolic',
            schema: MUTTER_SCHEMA,
            key: 'center-new-windows',
        }),
    ],
});
