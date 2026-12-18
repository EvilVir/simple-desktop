// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {defaultPanelWindowsEnabled} from './panelApplicationVisibility.js';
import {highlightStateKeys} from './highlightStyleScopes.js';
import {CachedSettings, RemappedSettings} from './remappedSettings.js';
import {RUNNING_INDICATOR_APPEARANCE_KEYS} from './runningIndicatorSettings.js';

export const DEFAULT_PANEL_WINDOW_SETTING_KEYS = Object.freeze([
    'app-alignment',
    'icon-size',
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
    'running-indicator-reserve-enabled',
    'running-indicator-reserve-symmetrical',
    'running-indicator-reserve-size',
    'taskbar-highlight-style',
    'taskbar-highlight-size-follow-icon',
    'taskbar-highlight-size-enabled',
    'taskbar-highlight-size',
    'classic-highlight-appicon-hover',
    'classic-highlight-appicon-hover-background-color',
    'classic-highlight-appicon-pressed-background-color',
    'classic-highlight-appicon-hover-border-radius',
    'classic-highlight-appicon-hover-opacity',
    'classic-highlight-appicon-pressed-opacity',
    'highlight-blur-enabled',
    'highlight-blur-radius',
    'classic-focus-highlight',
    'classic-focus-highlight-dominant',
    'classic-focus-highlight-color',
    'highlight-custom-color-enabled',
    'highlight-custom-color-enabled-light',
    'highlight-color',
    'highlight-color-light',
    'highlight-gradient-enabled',
    'highlight-gradient-enabled-light',
    'highlight-gradient-color',
    'highlight-gradient-color-light',
    'highlight-gradient-direction',
    'highlight-gradient-angle',
    'highlight-gradient-midpoint',
    'highlight-gradient-direction-light',
    'highlight-gradient-angle-light',
    'highlight-gradient-midpoint-light',
    'highlight-transparency',
    'highlight-transparency-light',
    'highlight-border-custom-color-enabled',
    'highlight-border-custom-color-enabled-light',
    'highlight-border-color',
    'highlight-border-color-light',
    'highlight-border-transparency',
    'highlight-border-transparency-light',
    'highlight-border-width',
    'highlight-color-source',
    'highlight-gradient-color-source',
    'classic-focus-highlight-opacity',
    'glass-focus-highlight-opacity',
    ...highlightStateKeys('highlight-'),
    'animate-appicon-hover-animation-type',
    'animate-appicon-hover-animation-duration',
    'animate-appicon-hover-animation-rotation',
    'animate-appicon-hover-animation-travel',
    'animate-appicon-hover-animation-zoom',
    'animate-appicon-hover-animation-convexity',
    'animate-appicon-hover-animation-extent',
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
    'notification-badge-size',
    'notification-badge-position',
    'notification-badge-offset-x',
    'notification-badge-offset-y',
    'notification-badge-color',
    'notification-badge-gradient-enabled',
    'notification-badge-gradient-color',
    'notification-badge-gradient-angle',
    'notification-badge-gradient-midpoint',
    'notification-badge-transparency',
    'notification-badge-blur-enabled',
    'notification-badge-blur-radius',
    'notification-badge-border-enabled',
    'notification-badge-border-color',
    'notification-badge-border-width',
    'notification-badge-border-transparency',
    'notification-badge-text-color',
    'notification-badge-custom-font-enabled',
    'notification-badge-font',
    'notification-badge-custom-font-size-enabled',
    'notification-badge-font-size',
    'show-progress-bars',
    'progress-bar-follow-indicator-colors',
    'progress-bar-color',
    'progress-bar-track-border-color',
    'progress-bar-track-border-width',
    'progress-bar-track-border-transparency',
    'progress-bar-fill-border-color',
    'progress-bar-fill-border-width',
    'progress-bar-fill-border-transparency',
    'progress-bar-automatic-thickness',
    'progress-bar-thickness',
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
