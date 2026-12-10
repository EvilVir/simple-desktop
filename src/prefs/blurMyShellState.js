// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Gio from 'gi://Gio';

import {extensionEnabled} from '../shared/settingsUtils.js';

import {
    BLUR_MY_SHELL_UUID,
    blurMyShellHasKey,
    getBlurMyShellChildSettings,
    getBlurMyShellSettings,
} from '../shared/blurMyShellUtils.js';

const GNOME_SHELL_SCHEMA = 'org.gnome.shell';

export function createBlurMyShellState(connectSettings) {
    const shellSettings = new Gio.Settings({
        schema_id: GNOME_SHELL_SCHEMA,
    });
    const blurMyShellSettings = getBlurMyShellSettings();
    let blurMyShellPanelSettings = null;
    let blurMyShellDockSettings = null;
    if (blurMyShellSettings) {
        blurMyShellPanelSettings = getBlurMyShellChildSettings(
            blurMyShellSettings,
            'panel'
        );
        blurMyShellDockSettings = getBlurMyShellChildSettings(
            blurMyShellSettings,
            'dash-to-dock'
        );
    }
    const blurMyShellExtensionEnabled = () =>
        extensionEnabled(shellSettings, BLUR_MY_SHELL_UUID);
    const blurMyShellBlurEnabled = settings => {
        if (!settings ||
            !blurMyShellHasKey(settings, 'blur') ||
            !blurMyShellExtensionEnabled())
            return false;
        return settings.get_boolean('blur');
    };
    const blurMyShellPanelBlurEnabled = () =>
        blurMyShellBlurEnabled(blurMyShellPanelSettings);
    const blurMyShellDockBlurEnabled = () =>
        blurMyShellBlurEnabled(blurMyShellDockSettings);
    let syncDockControls = () => {};
    const sync = () => syncDockControls();
    for (const childSettings of [blurMyShellPanelSettings, blurMyShellDockSettings]) {
        if (blurMyShellHasKey(childSettings, 'blur'))
            connectSettings(childSettings, 'changed::blur', sync);
    }
    for (const key of ['enabled-extensions', 'disabled-extensions'])
        connectSettings(shellSettings, `changed::${key}`, sync);

    return {
        blurMyShellPanelBlurEnabled,
        blurMyShellDockBlurEnabled,
        setDockSync(callback) {
            syncDockControls = callback;
        },
    };
}
