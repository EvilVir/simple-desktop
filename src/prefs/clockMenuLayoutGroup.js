// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {connectItemMoveButtons, syncItemOrderRows, syncMoveButtons} from './panelItemOrderRows.js';
import {
    addToggleChoiceRow,
    createItemMoveButtons,
    createOrderedSwitchRow,
    createSwitchExpanderRow,
} from './preferencesWidgets.js';
import {
    clockMenuIsEmpty,
    clockMenuItemGroup,
    DEFAULT_CLOCK_MENU_ORDER,
    normalizeClockMenuOrder,
} from '../shared/clockMenuItems.js';
import {swapItemOrderNeighbour} from '../shared/panelItemOrder.js';

const ORDER_KEY = 'clock-menu-order';
const HIDDEN_KEY = 'clock-menu-hidden';

// The visibility of the parts of the menu. A part cannot hide while it is
// the last one shown.
function clockMenuVisibility(settings) {
    const hiddenItems = () => new Set(settings.get_strv(HIDDEN_KEY));
    const setHidden = (id, hide) => {
        const hidden = hiddenItems();
        if (hide)
            hidden.add(id);
        else
            hidden.delete(id);
        if (!clockMenuIsEmpty(hidden))
            settings.set_strv(HIDDEN_KEY, [...hidden]);
    };
    const visibleState = id => ({
        get: () => !hiddenItems().has(id),
        set: visible => setHidden(id, !visible),
        changedKeys: [HIDDEN_KEY],
    });
    return {hiddenItems, visibleState};
}

// The Notifications row, which stays first: its column and the parts of the
// notification list.
function addNotificationsRow(group, settings, connectSettings, visibleState) {
    const notificationsRow = createSwitchExpanderRow(settings, {
        title: _('Notifications'),
        subtitle: _('Notification list and media controls'),
        state: visibleState('notifications'),
    }, connectSettings);
    group.add(notificationsRow);
    const notificationsRows = {add: row => notificationsRow.add_row(row)};
    const rtl = Gtk.Widget.get_default_direction() === Gtk.TextDirection.RTL;
    addToggleChoiceRow(notificationsRows, settings, {
        key: 'clock-menu-notifications-position',
        title: _('Column'),
        choices: [
            {value: 'start', label: rtl ? _('Right') : _('Left')},
            {value: 'end', label: rtl ? _('Left') : _('Right')},
        ],
    }, connectSettings);
    for (const {id, title, subtitle} of [
        {
            id: 'media',
            title: _('Media Controls'),
            subtitle: _('Music and video players in the notification list'),
        },
        {
            id: 'message-footer',
            title: _('Clear Button'),
            subtitle: _('On GNOME 48 this also hides Do Not Disturb'),
        },
    ]) {
        const row = new Adw.SwitchRow({title, subtitle});
        const state = visibleState(id);
        const sync = () => {
            if (row.active !== state.get())
                row.active = state.get();
        };
        row.connect('notify::active', () => {
            if (row.active !== state.get())
                state.set(row.active);
        });
        connectSettings(settings, `changed::${HIDDEN_KEY}`, sync);
        sync();
        notificationsRows.add(row);
    }
}

// The rows of the ordered parts by id. The Events, World Clocks and Weather
// row unfolds the parts it holds.
function createOrderRows(settings, connectSettings, visibleState) {
    const displaysRow = createSwitchExpanderRow(settings, {
        title: _('Events, World Clocks and Weather'),
        state: visibleState('displays'),
    }, connectSettings);
    const displaysMoveButtons = createItemMoveButtons();
    displaysRow.add_prefix(displaysMoveButtons.moveBox);

    const definitions = new Map([
        ['today', {
            title: _('Today'),
            subtitle: _('Weekday and date'),
        }],
        ['calendar', {
            title: _('Calendar'),
        }],
        ['events', {
            title: _('Events'),
        }],
        ['world-clocks', {
            title: _('World Clocks'),
        }],
        ['weather', {
            title: _('Weather'),
        }],
    ]);
    const rows = new Map();
    for (const id of DEFAULT_CLOCK_MENU_ORDER) {
        if (id === 'displays') {
            rows.set(id, {
                row: displaysRow,
                upButton: displaysMoveButtons.upButton,
                downButton: displaysMoveButtons.downButton,
                visibleSwitch: null,
                group: null,
            });
            continue;
        }
        rows.set(id, createOrderedSwitchRow(settings, {
            ...definitions.get(id),
            visibleState: visibleState(id),
        }, connectSettings));
    }
    return {rows, displaysRow};
}

// Keeps the rows in the stored order, and their move and hide controls
// usable only where they change something.
function connectOrderRows(settings, connectSettings, {rows, groups, hiddenItems}) {
    const syncOrder = () => {
        const positionOrders = syncItemOrderRows(settings, {
            key: ORDER_KEY,
            normalizeOrder: normalizeClockMenuOrder,
            rows,
            groups,
            getPosition: clockMenuItemGroup,
        });
        for (const positionOrder of positionOrders?.values() ?? [])
            syncMoveButtons(rows, positionOrder);
    };
    // A switch that would leave the menu empty cannot be turned off.
    const syncLastVisible = () => {
        const hidden = hiddenItems();
        for (const [id, controls] of rows) {
            if (!controls.visibleSwitch)
                continue;

            controls.visibleSwitch.sensitive = hidden.has(id) ||
                !clockMenuIsEmpty(new Set([...hidden, id]));
        }
    };
    const moveItem = (id, offset) => {
        const order = normalizeClockMenuOrder(settings.get_strv(ORDER_KEY));
        const position = clockMenuItemGroup(id);
        const positionOrder = order.filter(candidate => clockMenuItemGroup(candidate) === position);
        const swapped = swapItemOrderNeighbour(order, positionOrder, id, offset);
        if (swapped)
            settings.set_strv(ORDER_KEY, swapped);
    };
    connectItemMoveButtons(rows, moveItem);
    connectSettings(settings, `changed::${ORDER_KEY}`, syncOrder);
    connectSettings(settings, `changed::${HIDDEN_KEY}`, syncLastVisible);
    syncOrder();
    syncLastVisible();
}

export function addClockMenuLayoutGroup({settings, addGroup, connectSettings}) {
    const {hiddenItems, visibleState} = clockMenuVisibility(settings);
    const group = addGroup({
        title: _('Menu Layout'),
        description: _('Hide or reorder the parts of the clock menu. Parts that are not set up in GNOME stay hidden.'),
    });
    addNotificationsRow(group, settings, connectSettings, visibleState);
    const {rows, displaysRow} = createOrderRows(settings, connectSettings, visibleState);
    // The ordered rows follow the Notifications row, which stays first.
    const groups = new Map([
        ['column', group],
        ['displays', {
            add: row => displaysRow.add_row(row),
            remove: row => displaysRow.remove(row),
        }],
    ]);
    connectOrderRows(settings, connectSettings, {rows, groups, hiddenItems});
    return group;
}
