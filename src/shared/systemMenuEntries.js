// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import GLib from 'gi://GLib';

import {controlAvailableForShell, controlKey} from '../integration/systemMenuControls/api.js';
import {CONTROL_CATEGORIES} from '../integration/systemMenuControls/index.js';
import {normalizeQuickSettingsItemOrder} from './panelItemOrder.js';
import {QUICK_SETTINGS_ITEMS} from './quickSettingsItems.js';
import {
    CUSTOM_ITEMS_KEY,
    CUSTOM_SLIDER,
    parseCustomItems,
} from './systemMenuCustomItems.js';

export const ITEM_ORDER_KEY = 'system-menu-item-order';
export const CONTROLS_KEY = 'system-menu-controls';
export const SEPARATE_CATEGORIES_KEY = 'system-menu-separate-categories';
export const CONTROL_STATE_KEY = 'system-menu-control-state';

// The System menu layout keys that the user sets, for the panel mode
// profiles and the dialog's reset. The control state is not a setting.
export const SYSTEM_MENU_ADDED_ITEM_KEYS = Object.freeze([
    CONTROLS_KEY,
    SEPARATE_CATEGORIES_KEY,
    CUSTOM_ITEMS_KEY,
]);

const CATEGORY_PREFIX = 'category:';
const CUSTOM_PREFIX = 'custom:';
const SEPARATOR_PATTERN = /^separator:(full|toggles):[A-Za-z0-9-]+$/;

export function categoryItemId(categoryId) {
    return `${CATEGORY_PREFIX}${categoryId}`;
}

export function customItemId(token) {
    return `${CUSTOM_PREFIX}${token}`;
}

export function newSeparatorItemId(section) {
    return `separator:${section}:${GLib.uuid_string_random().slice(0, 8)}`;
}

export function isSeparatorItem(id) {
    return SEPARATOR_PATTERN.test(id);
}

// The controls the user shows, per category, in the order of the catalog.
// Only categories with at least one such control are listed.
export function shownCategoryControls(enabledIds, shellVersion) {
    const enabled = new Set(enabledIds);
    const shown = new Map();
    for (const category of CONTROL_CATEGORIES) {
        const controls = category.controls.filter(control =>
            enabled.has(controlKey(category, control)) &&
            controlAvailableForShell(control, shellVersion));
        if (controls.length > 0)
            shown.set(category, controls);
    }
    return shown;
}

// The menu items the user added, by order id: control categories with a
// shown control, separators and custom controls. Each one is
// {section, kind} plus its category and controls, or its custom item.
export function addedSystemMenuItems(settings, shellVersion) {
    const added = new Map();
    for (const [category, controls] of shownCategoryControls(
        settings.get_strv(CONTROLS_KEY), shellVersion)) {
        added.set(categoryItemId(category.id), {
            section: 'toggles',
            kind: 'category',
            category,
            controls,
        });
    }
    for (const id of settings.get_strv(ITEM_ORDER_KEY)) {
        if (isSeparatorItem(id) && !added.has(id))
            added.set(id, {section: id.split(':')[1], kind: 'separator'});
    }
    for (const item of parseCustomItems(settings.get_strv(CUSTOM_ITEMS_KEY))) {
        added.set(customItemId(item.id), {
            section: item.type === CUSTOM_SLIDER ? 'full' : 'toggles',
            kind: 'custom',
            item,
        });
    }
    return added;
}

// The stored order with GNOME's items and the added ones. An added item
// that isn't in the stored order yet goes to the end.
export function systemMenuItemOrder(settings, added) {
    return normalizeQuickSettingsItemOrder(
        settings.get_strv(ITEM_ORDER_KEY), [...added.keys()]);
}

const STATIC_SECTIONS = new Map(QUICK_SETTINGS_ITEMS.map(item => [item.id, item.section]));

export function systemMenuItemSection(id, added) {
    return STATIC_SECTIONS.get(id) ?? added.get(id)?.section;
}
