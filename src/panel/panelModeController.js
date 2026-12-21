// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {
    initializePanelModeProfiles,
    synchronizePanelMode,
} from '../shared/panelModeProfiles.js';
import {fitIconSizeToPanelHeight, fitPanelHeightToIconSize} from '../shared/panelSizing.js';

// The settings the size corrections write through. A write to a setting a
// style sets is dropped: its stored value does not show, so the correction
// would only store a size that came back later, under a set that leaves
// the size out (styles.js:keepSizes).
function unstyledWrites(settings) {
    return new Proxy(settings, {
        get(target, name, receiver) {
            if (name === 'set_int')
                return (key, value) => !target.styled?.(key) && target.set_int(key, value);
            return Reflect.get(target, name, receiver);
        },
    });
}

export class PanelModeController {
    constructor(settings, windowsXpThemeController, {onDefaultPanelChanged, onWindowsXpModeChanged}) {
        this._settings = settings;
        this._sizingSettings = unstyledWrites(settings);
        this._windowsXpThemeController = windowsXpThemeController;
        this._onDefaultPanelChanged = onDefaultPanelChanged;
        this._onWindowsXpModeChanged = onWindowsXpModeChanged;
        // A style never writes a stored setting: the padding of the app
        // buttons fits inside the thickness (panelSizing.js:clampPaddingPair)
        // instead of raising panel-height, which a previewed set would leave
        // behind.
        this._sizingCorrections = {
            'icon-size': () => this._correctIconSize(),
            'icon-spacing': () => this._correctIconSpacing(),
            'icon-edge-padding': () => this._correctIconEdgePadding(),
            'panel-height': () => this._correctPanelHeight(),
        };
    }

    applyInitialSettings() {
        initializePanelModeProfiles(this._settings);
        this._applyMode();
    }

    enable() {
        this._settings.connectObject(
            'changed::windows-xp-theme-enabled', () => {
                synchronizePanelMode(this._settings);
                this._applyMode();
                this._onWindowsXpModeChanged();
            },
            'changed::default-gnome-panel', () => {
                synchronizePanelMode(this._settings);
                this._onDefaultPanelChanged();
            },
            'changed::windows-10-theme-enabled', () => synchronizePanelMode(this._settings),
            this
        );
    }

    destroy() {
        this._settings.disconnectObject(this);
        this._sizingCorrections = null;
        this._onDefaultPanelChanged = null;
        this._onWindowsXpModeChanged = null;
        this._windowsXpThemeController = null;
        this._sizingSettings = null;
        this._settings = null;
    }

    correctSizingSetting(key) {
        return this._sizingCorrections[key]();
    }

    _windowsXpEnabled() {
        return this._settings.get_boolean('windows-xp-theme-enabled');
    }

    _applyMode() {
        if (this._windowsXpEnabled())
            this._windowsXpThemeController.applySettings();
        else
            this._fitPanelHeightToIconSize();
    }

    _fitPanelHeightToIconSize() {
        if (!this._settings.get_boolean('default-gnome-panel') &&
            !this._settings.get_boolean('panel-height-follow-icon-size'))
            fitPanelHeightToIconSize(this._sizingSettings);
    }

    _correctIconSize() {
        if (this._windowsXpThemeController.enforceIntegerSetting('icon-size'))
            return true;

        if (!this._windowsXpEnabled())
            this._fitPanelHeightToIconSize();
        return false;
    }

    _correctIconSpacing() {
        if (this._windowsXpThemeController.enforceIntegerSetting('icon-spacing'))
            return true;

        if (this._windowsXpEnabled() || this._settings.get_int('icon-spacing') >= 0)
            return false;

        this._settings.set_int('icon-spacing', 0);
        return true;
    }

    _correctIconEdgePadding() {
        if (this._windowsXpEnabled())
            return true;

        this._fitPanelHeightToIconSize();
        return false;
    }

    _correctPanelHeight() {
        if (this._windowsXpThemeController.enforceIntegerSetting('panel-height'))
            return true;

        if (this._windowsXpEnabled() ||
            this._settings.get_boolean('default-gnome-panel') ||
            this._settings.get_boolean('panel-height-follow-icon-size'))
            return false;

        const panelHeight = this._settings.get_int('panel-height');
        fitIconSizeToPanelHeight(this._sizingSettings);
        return this._settings.get_int('panel-height') !== panelHeight;
    }
}
