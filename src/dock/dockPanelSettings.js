// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {
    dockFloatingPanelReserve,
    dockPanelModeHeight,
} from '../shared/panelSizing.js';
import {AUTO_HIDE_SETTINGS, DOCK_AUTO_HIDE_SETTINGS} from '../shared/autoHideSettings.js';
import {CachedSettings} from '../shared/remappedSettings.js';
import {PANEL_LOOK_KEYS, touchedKey} from '../shared/panelTouchedKeys.js';
import {APP_BUTTON_PADDING_KEY} from '../shared/stylePadding.js';

// Dock keys named `dock-` and the key of the taskbar.
const DOCK_TWIN_KEYS = [
    'panel-height', 'panel-height-follow-icon-size', 'transparency-enabled', 'transparency-level',
    'transparency-on-unmaximized', 'transparency-dynamic-behavior', 'transparency-dynamic-distance',
    'transparency-dynamic-level', 'transparency-dynamic-animation-time', 'native-blur-enabled', 'native-blur-mode',
    'native-blur-radius', 'custom-panel-color-enabled', 'custom-panel-color', 'custom-panel-color-light',
    'panel-theme-follow-system', 'panel-theme', 'panel-border-enabled', 'panel-border-light-enabled',
    'panel-border-color', 'panel-border-width', 'panel-border-transparency', 'panel-border-light-color',
    'panel-border-light-transparency', 'edge-reveal-enabled', 'panel-group-spacing', 'locations-spacing',
    'multi-monitor-panels', 'workspace-scroll-action', 'workspace-scroll-delay', 'custom-panel-gradient-enabled',
    'custom-panel-gradient-enabled-light', 'custom-panel-gradient-color', 'custom-panel-gradient-color-light',
    'custom-panel-gradient-direction', 'custom-panel-gradient-direction-light',
];

// Dock keys that replace the `panel-` or `taskbar-` of the key with `dock-`.
const DOCK_RENAMED_KEYS = [
    'panel-position', 'panel-autohide-enabled', 'panel-show-in-overview', 'panel-show-in-app-grid',
    'taskbar-floating-gap', 'taskbar-floating-snap-to-edge', 'taskbar-floating-window-gap', 'taskbar-side-padding',
    'taskbar-full-width-side-padding', 'taskbar-highlight-edge-gap', 'taskbar-surface-effect', 'panel-item-order',
    'panel-dodge-windows-enabled', 'panel-stop-windows-enabled', 'panel-dodge-windows-mode',
    'panel-dodge-pointer-reveal-enabled',
];

const DOCK_SETTING_KEYS = new Map([
    ...DOCK_TWIN_KEYS.map(key => [key, `dock-${key}`]),
    ...DOCK_RENAMED_KEYS.map(key => [key, key.replace(/^(panel|taskbar)-/, 'dock-')]),
    ...Object.keys(AUTO_HIDE_SETTINGS).map(name =>
        [AUTO_HIDE_SETTINGS[name], DOCK_AUTO_HIDE_SETTINGS[name]]),
    ...PANEL_LOOK_KEYS.filter(key => /gradient-(angle|midpoint)/.test(key))
        .map(key => [key, `dock-${key}`]),
    ...PANEL_LOOK_KEYS.map(key => [touchedKey(key), `dock-${touchedKey(key)}`]),
]);

const DOCK_COMPUTED_SETTING_KEYS = new Map([
    [
        'panel-height',
        [
            'dock-panel-height',
            'dock-panel-height-follow-icon-size',
            'icon-edge-padding',
            APP_BUTTON_PADDING_KEY,
            'dock-highlight-edge-gap',
        ],
    ],
]);

export class DockPanelSettings extends CachedSettings {
    constructor(settings) {
        super(settings);
        this._runtimeIconSize = null;
        this.isDock = true;
    }

    _settingKey(key) {
        return DOCK_SETTING_KEYS.get(key) ?? key;
    }

    _settingSignals(signal) {
        if (!signal.startsWith('changed::'))
            return [signal];

        const sourceKeys = DOCK_COMPUTED_SETTING_KEYS.get(
            signal.slice('changed::'.length)
        );
        if (!sourceKeys)
            return [this._settingSignal(signal)];

        return sourceKeys.map(sourceKey => `changed::${sourceKey}`);
    }

    getConfiguredIconSize() {
        return this._settings.get_int('icon-size');
    }

    setRuntimeIconSize(iconSize) {
        this._runtimeIconSize = iconSize;
        this._cache.clear();
    }

    get_boolean(key) {
        if (key === 'default-gnome-panel') {
            return false;
        }
        return super.get_boolean(key);
    }

    get_string(key) {
        if ((key === 'app-alignment' ||
            key === 'start-button-position') &&
            !this.get_boolean('dock-panel-mode')) {
            return 'center';
        }

        return super.get_string(key);
    }

    get_int(key) {
        if (key === 'icon-size' && this._runtimeIconSize !== null)
            return this._runtimeIconSize;

        return super.get_int(key);
    }

    _computeInt(key) {
        if (key === 'panel-height') {
            const iconSize = this.get_int('icon-size');
            if (!this._settings.get_boolean('dock-panel-mode'))
                return iconSize + dockFloatingPanelReserve(this);

            return dockPanelModeHeight(this._settings, iconSize);
        }

        return super._computeInt(key);
    }
}
