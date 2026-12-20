// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {
    DEFAULT_DOCK_ITEM_ORDER,
    normalizeDockItemOrder,
    swapItemOrderNeighbour,
} from '../shared/panelItemOrder.js';
import {axisPanelPositions} from './panelPositionChoices.js';
import {addItemOrderGroups, connectItemMoveButtons, syncItemOrderRows, syncMoveButtons} from './panelItemOrderRows.js';
import {positionIsVertical} from '../shared/panelPositionUtils.js';
import {START_BUTTON_LOCATION_KEY, startButtonInPanel} from '../shared/panelModeSettings.js';
import {panelApplicationsVisible} from '../shared/panelApplicationVisibility.js';
import {startButtonVisible} from '../shared/startButtonLocation.js';
import {previewSizingSettings} from './barAppearancePreview.js';
import {createPanelOrderRow} from './preferencesWidgets.js';
import {addStartButtonOptionRows} from './panelItemOptionRows.js';
import {setUnavailableReason} from './availabilityNotices.js';

const ORDER_KEY = 'dock-item-order';

// The two items of the Dock: the Start menu button and the applications,
// each with what its switch shows or hides.
function dockItemDefinitions(settings, dockThemedSettings, connectSettings) {
    const startButtonVisibility = {
        get: () => settings.get_boolean('windows-start-menu-enabled') ||
            settings.get_boolean('gnome-start-button-visible'),
        set: visible => settings.set_boolean(
            'gnome-start-button-visible',
            visible
        ),
        changedKeys: [
            'windows-start-menu-enabled',
            'gnome-start-button-visible',
        ],
    };
    const applicationsVisibility = {
        get: () => !(settings.get_boolean('hide-pinned-taskbar-apps') &&
            settings.get_boolean('hide-unpinned-taskbar-apps')),
        set: visible => {
            const hidden = !visible;
            settings.set_boolean('hide-pinned-taskbar-apps', hidden);
            settings.set_boolean('hide-unpinned-taskbar-apps', hidden);
        },
        changedKeys: [
            'hide-pinned-taskbar-apps',
            'hide-unpinned-taskbar-apps',
        ],
    };

    return new Map([
        ['start-button', {
            key: 'start-button-position',
            title: _('Start Menu'),
            tooltip: _('Opens the Start menu or the GNOME app grid'),
            visibleState: startButtonVisibility,
            addOptions: rows => addStartButtonOptionRows(rows, dockThemedSettings ?? settings, connectSettings),
        }],
        ['applications', {
            key: 'app-alignment',
            title: _('Applications and Folders'),
            tooltip: _('Dock applications'),
            visibleState: applicationsVisibility,
        }],
    ]);
}

// The group of the Dock an item is in. Outside panel mode the Dock centres
// everything.
function dockItemPosition(settings, definitions, id) {
    if ((id === 'applications' || id === 'start-button') &&
        !settings.get_boolean('dock-panel-mode')) {
        return 'center';
    }
    if (id === 'start-button' &&
        settings.get_boolean('start-button-follow-app-alignment')) {
        return settings.get_boolean('dock-panel-mode')
            ? settings.get_string('app-alignment')
            : 'center';
    }
    return settings.get_string(definitions.get(id).key);
}

// The preview draws the items the Dock shows, in their groups.
function setDockPreviewItems(settings, previewTheme, itemPosition) {
    const dockSettings = previewSizingSettings(settings, true);
    const itemShown = id => id === 'start-button'
        ? startButtonVisible(dockSettings)
        : panelApplicationsVisible(dockSettings, false);
    previewTheme.setItems(() => {
        const items = {left: [], center: [], right: []};
        for (const id of normalizeDockItemOrder(settings.get_strv(ORDER_KEY))) {
            if (itemShown(id))
                items[itemPosition(id)].push(id);
        }
        return items;
    });
}

// The group titles and position choices of the Dock's axis.
function syncDockItemAxis(settings, {groups, rows, panelPositions, itemPosition}) {
    const dockPosition = settings.get_string('dock-position');
    const positions = axisPanelPositions(dockPosition, panelPositions);
    const groupTitles = positionIsVertical(dockPosition)
        ? [_('Top Items'), _('Middle Items'), _('Bottom Items')]
        : [_('Left Items'), _('Center Items'), _('Right Items')];
    for (const [index, position] of [
        'left',
        'center',
        'right',
    ].entries())
        groups.get(position).group.title = groupTitles[index];
    rows.get('start-button').setChoices(positions);
    rows.get('applications').setChoices(positions.slice(0, 2));
    for (const [id, controls] of rows)
        controls.syncPosition(itemPosition(id));
}

function syncDockItemOrder(settings, {groups, rows, itemPosition}) {
    const positionOrders = syncItemOrderRows(settings, {
        key: ORDER_KEY,
        normalizeOrder: normalizeDockItemOrder,
        rows,
        groups,
        getPosition: itemPosition,
    });
    for (const positionOrder of positionOrders?.values() ?? [])
        syncMoveButtons(rows, positionOrder);
}

// The items can be edited only while the Dock is on, and moved or hidden
// only where the Dock lets them.
function syncDockItemSensitivity(settings, {groups, rows}) {
    const enabled = settings.get_boolean('dock-mode') &&
        !settings.get_boolean('windows-xp-theme-enabled');
    for (const {group} of groups.values())
        group.sensitive = enabled;
    setUnavailableReason(rows.get('start-button').row, startButtonInPanel(settings) ? _('Needs Location set to Dock') : '');
    rows.get('start-button').setPositionLocked(!(enabled &&
        settings.get_boolean('dock-panel-mode') &&
        !settings.get_boolean('start-button-follow-app-alignment')));
    rows.get('applications').setPositionLocked(!(enabled && settings.get_boolean('dock-panel-mode')));
    rows.get('start-button').setHideable(enabled && !settings.get_boolean('windows-start-menu-enabled'));
    rows.get('applications').setHideable(enabled);
}

function moveDockItem(settings, itemPosition, id, offset) {
    if (!settings.get_boolean('dock-mode') ||
        settings.get_boolean('windows-xp-theme-enabled')) {
        return;
    }

    const order = normalizeDockItemOrder(
        settings.get_strv(ORDER_KEY)
    );
    const position = itemPosition(id);
    const positionOrder = order.filter(
        candidate => itemPosition(candidate) === position
    );
    const swapped = swapItemOrderNeighbour(order, positionOrder, id, offset);
    if (swapped)
        settings.set_strv(ORDER_KEY, swapped);
}

export function addDockItemsPage({
    page,
    settings,
    dockThemedSettings,
    connectSettings,
    panelPositions,
    previewTheme,
}) {
    const groups = addItemOrderGroups(page);
    const definitions = dockItemDefinitions(settings, dockThemedSettings, connectSettings);
    const initialPositions = axisPanelPositions(
        settings.get_string('dock-position'),
        panelPositions
    );
    const rows = new Map();
    for (const id of DEFAULT_DOCK_ITEM_ORDER) {
        const definition = definitions.get(id);
        rows.set(id, createPanelOrderRow(
            settings,
            {
                ...definition,
                choices: id === 'applications'
                    ? initialPositions.slice(0, 2)
                    : initialPositions,
            },
            connectSettings
        ));
    }
    const itemPosition = id => dockItemPosition(settings, definitions, id);
    setDockPreviewItems(settings, previewTheme, itemPosition);

    const state = {groups, rows, panelPositions, itemPosition};
    connectItemMoveButtons(rows, (id, offset) => moveDockItem(settings, itemPosition, id, offset));
    connectSettings(settings, `changed::${ORDER_KEY}`, () => {
        syncDockItemOrder(settings, state);
        previewTheme.refresh();
    });
    for (const key of [
        'app-alignment',
        'dock-mode',
        'dock-panel-mode',
        'dock-position',
        'gnome-start-button-visible',
        'hide-pinned-taskbar-apps',
        'hide-unpinned-taskbar-apps',
        'panel-position',
        'start-button-follow-app-alignment',
        'start-button-position',
        'windows-start-menu-enabled',
        'windows-xp-theme-enabled',
        START_BUTTON_LOCATION_KEY,
    ]) {
        connectSettings(settings, `changed::${key}`, () => {
            syncDockItemAxis(settings, state);
            syncDockItemOrder(settings, state);
            syncDockItemSensitivity(settings, state);
            previewTheme.refresh();
        });
    }
    syncDockItemAxis(settings, state);
    syncDockItemOrder(settings, state);
    syncDockItemSensitivity(settings, state);
}
