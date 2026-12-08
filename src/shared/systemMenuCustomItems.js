// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import GLib from 'gi://GLib';

export const CUSTOM_ITEMS_KEY = 'system-menu-custom-items';
export const CUSTOM_BUTTON = 'button';
export const CUSTOM_SLIDER = 'slider';
export const VALUE_PLACEHOLDER = '{value}';

const CUSTOM_TYPES = [CUSTOM_BUTTON, CUSTOM_SLIDER];
const TOKEN_PATTERN = /^[A-Za-z0-9-]+$/;

export function newCustomItemToken() {
    return GLib.uuid_string_random().slice(0, 8);
}

function text(value) {
    return typeof value === 'string' ? value : '';
}

function integer(value, fallback) {
    return Number.isFinite(value) ? Math.round(value) : fallback;
}

// The custom items of the key. An entry that can't be read, such as one
// written by another version, is skipped.
export function parseCustomItems(values) {
    const items = [];
    const ids = new Set();
    for (const value of values) {
        let item;
        try {
            item = JSON.parse(value);
        } catch {
            continue;
        }
        if (!item || !TOKEN_PATTERN.test(item.id ?? '') || !CUSTOM_TYPES.includes(item.type) ||
            ids.has(item.id))
            continue;

        ids.add(item.id);
        items.push({
            id: item.id,
            type: item.type,
            name: text(item.name),
            icon: text(item.icon),
            command: text(item.command),
            getCommand: text(item.getCommand),
            setCommand: text(item.setCommand),
            shell: item.shell === true,
            min: integer(item.min, 0),
            max: integer(item.max, 100),
        });
    }
    return items;
}

export function encodeCustomItem(item) {
    const fields = item.type === CUSTOM_SLIDER
        ? ['id', 'type', 'name', 'icon', 'getCommand', 'setCommand', 'shell', 'min', 'max']
        : ['id', 'type', 'name', 'icon', 'command', 'shell'];
    return JSON.stringify(Object.fromEntries(fields.map(field => [field, item[field]])));
}

export function newCustomItem(type) {
    return {
        id: newCustomItemToken(),
        type,
        name: '',
        icon: '',
        command: '',
        getCommand: '',
        setCommand: '',
        shell: false,
        min: 0,
        max: 100,
    };
}

// Why the item can't be shown, or null when it is complete: 'name',
// 'icon', 'command', 'get-command', 'set-command', 'value' (the Set
// command has no {value}) or 'range'.
export function customItemProblem(item) {
    if (!item.name.trim())
        return 'name';
    if (!item.icon)
        return 'icon';
    if (item.type === CUSTOM_BUTTON)
        return item.command.trim() ? null : 'command';
    if (!item.getCommand.trim())
        return 'get-command';
    if (!item.setCommand.trim())
        return 'set-command';
    if (!item.setCommand.includes(VALUE_PLACEHOLDER))
        return 'value';
    if (item.max <= item.min)
        return 'range';
    return null;
}
