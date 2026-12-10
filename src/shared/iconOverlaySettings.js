// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

export const PROGRESS_BAR_SETTINGS = Object.freeze({
    followIndicatorColors: 'progress-bar-follow-indicator-colors',
    color: 'progress-bar-color',
    automaticThickness: 'progress-bar-automatic-thickness',
    thickness: 'progress-bar-thickness',
});

export const PROGRESS_BAR_SETTING_KEYS = Object.freeze(
    Object.values(PROGRESS_BAR_SETTINGS)
);

export const NOTIFICATION_BADGE_SETTINGS = Object.freeze({
    size: 'notification-badge-size',
    position: 'notification-badge-position',
    color: 'notification-badge-color',
    gradientEnabled: 'notification-badge-gradient-enabled',
    gradientColor: 'notification-badge-gradient-color',
    gradientDirection: 'notification-badge-gradient-direction',
    transparency: 'notification-badge-transparency',
    blurEnabled: 'notification-badge-blur-enabled',
    blurRadius: 'notification-badge-blur-radius',
    borderEnabled: 'notification-badge-border-enabled',
    borderColor: 'notification-badge-border-color',
    textColor: 'notification-badge-text-color',
    customFontEnabled: 'notification-badge-custom-font-enabled',
    font: 'notification-badge-font',
    customFontSizeEnabled: 'notification-badge-custom-font-size-enabled',
    fontSize: 'notification-badge-font-size',
});

export const NOTIFICATION_BADGE_HIDDEN_APPS_KEY = 'notification-badge-hidden-apps';

export const NOTIFICATION_BADGE_SETTING_KEYS = Object.freeze(
    Object.values(NOTIFICATION_BADGE_SETTINGS)
);

export const NOTIFICATION_BADGE_POSITION = Object.freeze({
    TOP_RIGHT: 'top-right',
    TOP_LEFT: 'top-left',
    TOP_CENTER: 'top-center',
    BOTTOM_RIGHT: 'bottom-right',
    BOTTOM_LEFT: 'bottom-left',
    BOTTOM_CENTER: 'bottom-center',
});
