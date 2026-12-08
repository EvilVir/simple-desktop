// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {normalizeItemOrder} from './panelItemOrder.js';

export const CLOCK_MENU_COLUMN_ITEMS = Object.freeze([
    'today',
    'calendar',
    'displays',
]);

export const CLOCK_MENU_DISPLAY_ITEMS = Object.freeze([
    'events',
    'world-clocks',
    'weather',
]);

export const DEFAULT_CLOCK_MENU_ORDER = Object.freeze([
    ...CLOCK_MENU_COLUMN_ITEMS,
    ...CLOCK_MENU_DISPLAY_ITEMS,
]);

export function clockMenuItemGroup(id) {
    return CLOCK_MENU_DISPLAY_ITEMS.includes(id) ? 'displays' : 'column';
}

export function normalizeClockMenuOrder(order) {
    return normalizeItemOrder(order, DEFAULT_CLOCK_MENU_ORDER);
}

// These only follow the settings. GNOME may still hide a shown part itself,
// for example World Clocks without the Clocks app, and the shell then shows
// the notifications instead.
function clockMenuShowsColumn(hidden) {
    return !hidden.has('today') || !hidden.has('calendar') ||
        !hidden.has('displays') && CLOCK_MENU_DISPLAY_ITEMS.some(id => !hidden.has(id));
}

export function clockMenuIsEmpty(hidden) {
    return hidden.has('notifications') && !clockMenuShowsColumn(hidden);
}
