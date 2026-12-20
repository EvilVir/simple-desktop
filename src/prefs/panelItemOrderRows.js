// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {addCardGroup} from './panelShapeRows.js';
import {connectRowDragReorder} from './rowDragReorder.js';

export function addItemOrderGroups(page) {
    return new Map([
        ['left', addCardGroup(page, {title: _('Left Items')})],
        ['center', addCardGroup(page, {title: _('Center Items')})],
        ['right', addCardGroup(page, {title: _('Right Items')})],
    ]);
}

// Each row of an order (ids, first first) moves only where it has a
// neighbour to swap with.
export function syncMoveButtons(rows, ids) {
    for (const [index, id] of ids.entries()) {
        const controls = rows.get(id);
        controls.upButton.sensitive = index > 0;
        controls.downButton.sensitive = index < ids.length - 1;
    }
}

export function connectItemMoveButtons(rows, moveItem) {
    for (const [id, controls] of rows) {
        controls.upButton.connect('clicked', () => moveItem(id, -1));
        controls.downButton.connect('clicked', () => moveItem(id, 1));
        connectRowDragReorder(id, controls, moveItem);
    }
}

export function syncItemOrderRows(settings, {
    key,
    normalizeOrder,
    rows,
    groups,
    getPosition,
    syncPosition = () => {},
}) {
    const stored = settings.get_strv(key);
    const order = normalizeOrder(stored);
    if (stored.length !== order.length ||
        stored.some((id, index) => id !== order[index])) {
        settings.set_strv(key, order);
        return null;
    }

    for (const controls of rows.values()) {
        if (controls.group) {
            controls.group.remove(controls.row);
            controls.group = null;
        }
    }

    const positionOrders = new Map([...groups.keys()].map(position => [position, []]));
    for (const id of order) {
        const controls = rows.get(id);
        const position = getPosition(id);
        const group = groups.get(position);
        syncPosition(controls, position);
        group.add(controls.row);
        controls.group = group;
        positionOrders.get(position).push(id);
    }
    // Groups made of a plain row list, like an expander row's rows, have no
    // widget of their own to hide.
    for (const [position, group] of groups) {
        if (group.group)
            group.group.visible = positionOrders.get(position).length > 0;
    }
    return positionOrders;
}
