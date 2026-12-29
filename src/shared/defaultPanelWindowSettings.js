// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {defaultPanelWindowsEnabled} from './panelApplicationVisibility.js';
import {APP_ICON_HOVER_ANIMATION_SETTINGS} from './applicationAnimations.js';
import {
    APP_HIGHLIGHT_SETTING_KEYS,
    HIGHLIGHT_APPEARANCE_SETTING_KEYS,
    HIGHLIGHT_BLUR_SETTINGS,
    HIGHLIGHT_SIZE_SETTING_KEYS,
} from './highlightSettings.js';
import {highlightStateKeys} from './highlightStyleScopes.js';
import {NOTIFICATION_BADGE_SETTINGS, NOTIFICATION_BADGE_SETTING_KEYS} from './iconOverlaySettings.js';
import {CachedSettings, RemappedSettings} from './remappedSettings.js';
import {
    RUNNING_INDICATOR_APPEARANCE_KEYS,
    RUNNING_INDICATOR_RESERVE_SETTING_KEYS,
} from './runningIndicatorSettings.js';
import {withThemedSiblings} from './themedKeys.js';

// The option families of the taskbar that the default panel windows keep a
// `default-panel-window-` copy of. Badges leave out the folder size, which
// the default panel windows share with the taskbar.
export const DEFAULT_PANEL_WINDOW_SETTING_KEYS = Object.freeze([
    'app-alignment',
    'icon-size',
    'normalize-icon-sizes',
    'icon-spacing',
    'icon-edge-padding',
    'group-apps-label-font-size',
    'group-apps-label-font-weight',
    'group-apps-label-font',
    'group-apps-label-text-align',
    'group-apps-label-theme-text-transparency',
    'group-apps-label-text-color-enabled',
    'group-apps-label-text-color-enabled-light',
    'group-apps-label-text-color',
    'group-apps-label-text-color-light',
    'group-apps-label-max-width',
    'group-apps-use-fixed-width',
    'combine-app-buttons-mode',
    ...RUNNING_INDICATOR_APPEARANCE_KEYS,
    ...RUNNING_INDICATOR_RESERVE_SETTING_KEYS,
    ...HIGHLIGHT_SIZE_SETTING_KEYS,
    ...APP_HIGHLIGHT_SETTING_KEYS,
    ...Object.values(HIGHLIGHT_BLUR_SETTINGS),
    ...withThemedSiblings(HIGHLIGHT_APPEARANCE_SETTING_KEYS),
    'highlight-color-source',
    'highlight-gradient-color-source',
    ...highlightStateKeys('highlight-'),
    'animate-appicon-hover-animation-type',
    ...Object.values(APP_ICON_HOVER_ANIMATION_SETTINGS),
    'application-click-animation',
    'application-click-action',
    'shift-click-action',
    'ctrl-click-action',
    'middle-click-action',
    'shift-middle-click-action',
    'scroll-icon-action',
    'scroll-icon-delay',
    'scroll-icon-follow-panel-delay',
    'application-hover-action',
    'show-window-previews-timeout',
    'leave-timeout',
    'peek-mode',
    'enter-peek-mode-timeout',
    'peek-mode-opacity',
    'preview-middle-click-close',
    'window-preview-media-controls-enabled',
    'window-preview-enhanced-style',
    'window-preview-offset-enabled',
    'window-preview-offset',
    'window-preview-animation',
    'window-preview-animation-duration',
    'show-notification-badges',
    ...NOTIFICATION_BADGE_SETTING_KEYS.filter(key => key !== NOTIFICATION_BADGE_SETTINGS.folderSize),
    'show-progress-bars',
    'progress-bar-follow-indicator-colors',
    'progress-bar-fill-icon-color',
    'progress-bar-fill-color-transparency',
    'progress-bar-color',
    'progress-bar-gradient-enabled',
    'progress-bar-gradient-color',
    'progress-bar-gradient-midpoint',
    'progress-bar-track-border-color',
    'progress-bar-track-border-width',
    'progress-bar-track-border-transparency',
    'progress-bar-fill-border-color',
    'progress-bar-fill-border-width',
    'progress-bar-fill-border-transparency',
    'progress-bar-automatic-thickness',
    'progress-bar-thickness',
    'progress-bar-length',
    'progress-bar-offset-y',
    'application-overflow-enabled',
    'application-overflow-style',
    'isolate-monitors',
    'isolate-workspaces',
]);

const WINDOW_SETTING_KEYS = new Set(DEFAULT_PANEL_WINDOW_SETTING_KEYS);

export function defaultPanelWindowSettingKey(key) {
    return WINDOW_SETTING_KEYS.has(key) ? `default-panel-window-${key}` : key;
}

export class DefaultPanelWindowSettings extends RemappedSettings {
    constructor(settings) {
        super(settings);
        this.isDefaultPanelWindows = true;
    }

    _settingKey(key) {
        return defaultPanelWindowSettingKey(key);
    }
}

class CachedDefaultPanelWindowSettings extends CachedSettings {
    constructor(settings) {
        super(settings);
        this.isDefaultPanelWindows = true;
    }

    _settingKey(key) {
        return defaultPanelWindowSettingKey(key);
    }
}

export function panelApplicationSettings(settings) {
    return !settings.isDock && defaultPanelWindowsEnabled(settings)
        ? new DefaultPanelWindowSettings(settings)
        : settings;
}

export function cachedPanelApplicationSettings(settings) {
    return defaultPanelWindowsEnabled(settings)
        ? new CachedDefaultPanelWindowSettings(settings)
        : new CachedSettings(settings);
}
