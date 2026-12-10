// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

export const PROGRESS_BAR_SETTINGS = Object.freeze({
    automaticThickness: 'progress-bar-automatic-thickness',
    thickness: 'progress-bar-thickness',
});

export const PROGRESS_BAR_SETTING_KEYS = Object.freeze(
    Object.values(PROGRESS_BAR_SETTINGS)
);

// The look of the badge is its style, the element 'badge'.
export const NOTIFICATION_BADGE_SETTINGS = Object.freeze({
    size: 'notification-badge-size',
    position: 'notification-badge-position',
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
