// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

export const SECONDARY_PANEL_ITEMS = Object.freeze([
    {id: 'left-box', key: 'hide-left-box-secondary-monitors'},
    {id: 'activities', key: 'hide-activities-secondary-monitors'},
    {id: 'focused-app', key: 'hide-focused-app-secondary-monitors'},
    {id: 'center-box', key: 'hide-center-box-secondary-monitors'},
    {id: 'start-button', key: 'hide-start-button-secondary-monitors'},
    {id: 'pinned-applications', key: 'hide-pinned-secondary-monitors'},
    {id: 'unpinned-applications', key: 'hide-unpinned-secondary-monitors'},
    {id: 'folder-menu', key: 'hide-folder-menu-secondary-monitors'},
    {id: 'tray-overflow', key: 'hide-tray-overflow-secondary-monitors'},
    {id: 'right-box', key: 'hide-right-box-secondary-monitors'},
    {id: 'system-menu', key: 'hide-system-menu-secondary-monitors'},
    {id: 'clock', key: 'hide-clock-secondary-monitors'},
    {id: 'show-desktop', key: 'hide-show-desktop-secondary-monitors'},
].map(Object.freeze));

export const SECONDARY_PANEL_ITEM_KEYS = Object.freeze(
    SECONDARY_PANEL_ITEMS.map(item => item.key)
);

const SECONDARY_PANEL_KEY_BY_ID = new Map(
    SECONDARY_PANEL_ITEMS.map(item => [item.id, item.key])
);

export function secondaryPanelItemHidden(settings, id) {
    const key = SECONDARY_PANEL_KEY_BY_ID.get(id);
    return Boolean(key && settings.get_boolean(key));
}
