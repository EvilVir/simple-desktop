// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {extensionEnabled} from '../shared/settingsUtils.js';

import {
    BLUR_MY_SHELL_UUID,
    blurMyShellHasKey,
    getBlurMyShellChildSettings,
    getBlurMyShellSettings,
} from '../shared/blurMyShellUtils.js';
import {newSettings} from '../shared/settingsRegistry.js';

const GNOME_SHELL_SCHEMA = 'org.gnome.shell';

export function createBlurMyShellState(settings, connectSettings) {
    const shellSettings = newSettings({
        schema_id: GNOME_SHELL_SCHEMA,
    });
    const blurMyShellSettings = getBlurMyShellSettings();
    let blurMyShellPanelSettings = null;
    let blurMyShellPopupSettings = null;
    let blurMyShellDockSettings = null;
    if (blurMyShellSettings) {
        blurMyShellPanelSettings = getBlurMyShellChildSettings(
            blurMyShellSettings,
            'panel'
        );
        blurMyShellPopupSettings = getBlurMyShellChildSettings(
            blurMyShellSettings,
            'popup'
        );
        blurMyShellDockSettings = getBlurMyShellChildSettings(
            blurMyShellSettings,
            'dash-to-dock'
        );
    }
    const blurMyShellExtensionEnabled = () =>
        extensionEnabled(shellSettings, BLUR_MY_SHELL_UUID);
    const blurMyShellBlurEnabled = blurSettings => {
        if (!blurSettings ||
            !blurMyShellHasKey(blurSettings, 'blur') ||
            !blurMyShellExtensionEnabled())
            return false;
        return blurSettings.get_boolean('blur');
    };
    const blurMyShellPanelBlurEnabled = () =>
        blurMyShellBlurEnabled(blurMyShellPanelSettings);
    const blurMyShellPopupBlurEnabled = () =>
        blurMyShellBlurEnabled(blurMyShellPopupSettings);
    const blurMyShellDockBlurEnabled = () =>
        blurMyShellBlurEnabled(blurMyShellDockSettings);
    const dockBlurAvailable = () => {
        const mode = settings.get_string('blur-my-shell-dock-mode');
        if (mode === 'dock')
            return blurMyShellDockBlurEnabled();
        return mode === 'panel' && blurMyShellPanelBlurEnabled();
    };
    const dockBlurActive = () => settings.get_boolean('dock-panel-blur-enabled') && dockBlurAvailable();
    let syncPanelTransparencyControls = () => {};
    let syncDockTransparencyControls = () => {};
    let syncStartMenuTransparencyControl = () => {};
    const syncBlurMyShellTransparencyState = () => {
        syncPanelTransparencyControls();
        syncDockTransparencyControls();
        syncStartMenuTransparencyControl();
    };
    for (const childSettings of [
        blurMyShellPanelSettings,
        blurMyShellPopupSettings,
        blurMyShellDockSettings,
    ]) {
        if (blurMyShellHasKey(childSettings, 'blur')) {
            connectSettings(
                childSettings,
                'changed::blur',
                syncBlurMyShellTransparencyState
            );
        }
    }
    for (const key of ['override-background', 'override-background-dynamically', 'override-background-dynamically-mode']) {
        if (blurMyShellHasKey(blurMyShellPanelSettings, key))
            connectSettings(blurMyShellPanelSettings, `changed::${key}`, syncBlurMyShellTransparencyState);
    }
    for (const key of [
        'enabled-extensions',
        'disabled-extensions',
    ]) {
        connectSettings(
            shellSettings,
            `changed::${key}`,
            syncBlurMyShellTransparencyState
        );
    }

    return {
        blurMyShellPanelBlurEnabled,
        blurMyShellPopupBlurEnabled,
        dockBlurAvailable,
        dockBlurActive,
        setStartMenuSync(syncTransparency) {
            syncStartMenuTransparencyControl = syncTransparency;
        },
        setPanelSync(syncTransparency) {
            syncPanelTransparencyControls = syncTransparency;
        },
        setDockPanelSync(syncTransparency) {
            syncDockTransparencyControls = syncTransparency;
        },
    };
}
