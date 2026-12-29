// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import St from 'gi://St';

import {usesWindowsXpStartMenu} from '../shared/startButtonLocation.js';
import {
    applyWindowsXpThemeAppearance,
    applyWindowsXpThemeSettings,
    WINDOWS_XP_COLOR_SCHEME_KEY,
    WINDOWS_XP_DEFAULT_COLOR_SCHEME,
    WINDOWS_XP_ICON_SPACING,
    WINDOWS_XP_ICON_SIZE,
    WINDOWS_XP_PANEL_HEIGHT,
} from '../shared/windowsXpTheme.js';

const LOCKED_SETTING_KEYS = [
    'panel-button-padding',
    'app-alignment',
    'start-button-position',
    'use-pinned-apps-as-launchers',
    'hide-unpinned-taskbar-apps',
    'show-pinned-app-separator',
    'focused-app-visible',
    'show-location-separator',
    'show-start-button-separator',
    'start-menu-running-indicators',
    'combine-app-buttons-mode',
    'application-overflow-enabled',
    'hide-app-labels',
    'animate-appicon-hover-animation-type',
    'custom-indicator-colors-enabled',
    'custom-indicator-colors-enabled-light',
    'match-icon-color',
    'custom-panel-color-enabled',
    'activities-button-position',
    'panel-border-enabled',
    'panel-border-light-enabled',
    'panel-position',
    'clock-position',
    'clock-visible',
    'system-menu-position',
    'transparency-enabled',
    'start-menu-follow-panel-transparency',
    'start-menu-super-key',
    'show-desktop-button-position',
    'windows-start-menu-enabled',
    'folder-menu-position',
    'panel-item-order',
];

const COLOR_SCHEME_SETTING_KEYS = [
    WINDOWS_XP_COLOR_SCHEME_KEY,
    'windows-xp-theme-enabled',
    'start-menu-style',
];

const LOCKED_INTEGER_SETTINGS = {
    'icon-size': WINDOWS_XP_ICON_SIZE,
    'icon-spacing': WINDOWS_XP_ICON_SPACING,
    'panel-height': WINDOWS_XP_PANEL_HEIGHT,
};

export class WindowsXpThemeController {
    constructor(settings, extensionDir) {
        this._settings = settings;
        this._extensionDir = extensionDir;
        this._colorScheme = WINDOWS_XP_DEFAULT_COLOR_SCHEME;
    }

    applySettings() {
        applyWindowsXpThemeAppearance(this._settings);
        applyWindowsXpThemeSettings(this._settings);
    }

    enable() {
        for (const key of LOCKED_SETTING_KEYS) {
            this._settings.connectObject(`changed::${key}`, () => {
                if (this._settings.get_boolean('windows-xp-theme-enabled'))
                    applyWindowsXpThemeSettings(this._settings);
            }, this);
        }
        for (const key of COLOR_SCHEME_SETTING_KEYS)
            this._settings.connectObject(`changed::${key}`, () => this._syncColorScheme(), this);
        this._syncColorScheme();
    }

    destroy() {
        this._settings.disconnectObject(this);
        this._setColorScheme(WINDOWS_XP_DEFAULT_COLOR_SCHEME);
        this._extensionDir = null;
        this._settings = null;
    }

    _syncColorScheme() {
        const used = this._settings.get_boolean('windows-xp-theme-enabled') ||
            usesWindowsXpStartMenu(this._settings);
        this._setColorScheme(used
            ? this._settings.get_string(WINDOWS_XP_COLOR_SCHEME_KEY)
            : WINDOWS_XP_DEFAULT_COLOR_SCHEME);
    }

    _setColorScheme(colorScheme) {
        if (this._colorScheme === colorScheme)
            return;

        const theme = St.ThemeContext.get_for_stage(global.stage).get_theme();
        if (this._colorScheme !== WINDOWS_XP_DEFAULT_COLOR_SCHEME)
            theme.unload_stylesheet(this._colorSchemeFile(this._colorScheme));
        this._colorScheme = colorScheme;
        if (colorScheme !== WINDOWS_XP_DEFAULT_COLOR_SCHEME)
            theme.load_stylesheet(this._colorSchemeFile(colorScheme));
    }

    _colorSchemeFile(colorScheme) {
        return this._extensionDir.resolve_relative_path(`themes/windows-xp/${colorScheme}/theme.css`);
    }

    enforceIntegerSetting(key) {
        if (!this._settings.get_boolean('windows-xp-theme-enabled'))
            return false;

        const value = LOCKED_INTEGER_SETTINGS[key];
        if (this._settings.get_int(key) === value)
            return false;

        this._settings.set_int(key, value);
        return true;
    }
}
