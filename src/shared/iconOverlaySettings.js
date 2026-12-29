// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {directionAngle} from './gradientAngle.js';

export const PROGRESS_BAR_SETTINGS = Object.freeze({
    followIndicatorColors: 'progress-bar-follow-indicator-colors',
    fillIconColor: 'progress-bar-fill-icon-color',
    fillColorTransparency: 'progress-bar-fill-color-transparency',
    color: 'progress-bar-color',
    gradientEnabled: 'progress-bar-gradient-enabled',
    gradientColor: 'progress-bar-gradient-color',
    gradientMidpoint: 'progress-bar-gradient-midpoint',
    trackColor: 'progress-bar-track-color',
    trackBorderColor: 'progress-bar-track-border-color',
    trackBorderWidth: 'progress-bar-track-border-width',
    trackBorderTransparency: 'progress-bar-track-border-transparency',
    fillBorderColor: 'progress-bar-fill-border-color',
    fillBorderWidth: 'progress-bar-fill-border-width',
    fillBorderTransparency: 'progress-bar-fill-border-transparency',
    cornerRadius: 'progress-bar-corner-radius',
    automaticThickness: 'progress-bar-automatic-thickness',
    thickness: 'progress-bar-thickness',
    folderThickness: 'progress-bar-folder-thickness',
    folderAutomaticThickness: 'progress-bar-folder-automatic-thickness',
    length: 'progress-bar-length',
    offsetY: 'progress-bar-offset-y',
});

export const PROGRESS_BAR_SETTING_KEYS = Object.freeze(
    Object.values(PROGRESS_BAR_SETTINGS)
);

export const INHERIT_NOTIFICATION_BADGE_SIZE = 49;

export const NOTIFICATION_BADGE_SETTINGS = Object.freeze({
    size: 'notification-badge-size',
    folderSize: 'notification-badge-folder-size',
    position: 'notification-badge-position',
    offsetX: 'notification-badge-offset-x',
    offsetY: 'notification-badge-offset-y',
    color: 'notification-badge-color',
    gradientEnabled: 'notification-badge-gradient-enabled',
    gradientColor: 'notification-badge-gradient-color',
    gradientAngle: 'notification-badge-gradient-angle',
    gradientMidpoint: 'notification-badge-gradient-midpoint',
    transparency: 'notification-badge-transparency',
    blurEnabled: 'notification-badge-blur-enabled',
    blurRadius: 'notification-badge-blur-radius',
    borderEnabled: 'notification-badge-border-enabled',
    borderColor: 'notification-badge-border-color',
    borderWidth: 'notification-badge-border-width',
    borderTransparency: 'notification-badge-border-transparency',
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

// Consume the old setting once so a later reset of Angle keeps its new default.
export function migrateNotificationBadgeGradient(settings) {
    for (const prefix of ['', 'default-panel-window-']) {
        const oldKey = `${prefix}notification-badge-gradient-direction`;
        const key = prefix + NOTIFICATION_BADGE_SETTINGS.gradientAngle;
        const direction = settings.get_user_value(oldKey);
        if (!direction)
            continue;

        if (!direction.equal(settings.get_default_value(oldKey)) &&
            !settings.get_user_value(key) &&
            !settings.set_int(key, directionAngle(direction.unpack())))
            continue;

        settings.reset(oldKey);
    }
}
