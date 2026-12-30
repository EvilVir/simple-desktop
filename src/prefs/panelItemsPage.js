// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {panelApplicationSettings} from '../shared/defaultPanelWindowSettings.js';
import {defaultPanelWindowsEnabled, panelApplicationsVisible} from '../shared/panelApplicationVisibility.js';

import {isDefaultPanelWithoutDock} from '../shared/panelModeProfiles.js';
import {startButtonVisible} from '../shared/startButtonLocation.js';
import {
    START_BUTTON_LOCATION_KEY,
    dynamicTaskbarEnabled,
    panelApplicationAlignment,
    startButtonAlignmentKey,
    startButtonFollowsApplications,
    startButtonInPanel,
} from '../shared/panelModeSettings.js';
import {
    DEFAULT_PANEL_ITEM_ORDER,
    normalizePanelItemOrder,
    swapItemOrderNeighbour,
} from '../shared/panelItemOrder.js';
import {selectFolderMenuLocation} from './preferencesDialogs.js';
import {panelIsVertical} from '../shared/panelPositionUtils.js';
import {axisPanelPositions} from './panelPositionChoices.js';
import {addItemOrderGroups, connectItemMoveButtons, syncItemOrderRows} from './panelItemOrderRows.js';
import {bindPanelLabels} from './panelLabels.js';
import {addCardGroup, addCardSwitch, addCardSwitchExpander, addIcon, expanderRows} from './panelShapeRows.js';
import {addPopupAnimationRows} from './popupAnimationRows.js';
import {addPopupHoverAnimationRow} from './hoverAnimationRows.js';
import {TRAY_HOVER_ANIMATION_SETTINGS, TRAY_HOVER_ANIMATION_TYPE_KEY} from '../shared/applicationAnimations.js';
import {addStyleBanner, setUnavailableReason} from './availabilityNotices.js';
import {
    addClockOptionRows,
    addFocusedAppOptionRows,
    addPanelMenuOptionRows,
    addShowDesktopOptionRows,
    addStartButtonOptionRows,
} from './panelItemOptionRows.js';
import {addPanelItemsPreview} from './panelItemsPreview.js';
import {addSystemMenuOptionRows} from './systemMenuOptionRows.js';
import {
    createPanelOrderRow,
    createSwitchRow,
} from './preferencesWidgets.js';

// The Buttons card, hidden under the Windows XP theme.
function addButtonsGroup(page, settings, connectSettings) {
    const panelGroup = addCardGroup(page, {title: _('Buttons')});

    const subtleScreenIndicatorsSwitch = createSwitchRow(settings, {
        key: 'subtle-screen-indicators',
        title: _('Subtle Screen Sharing Indicators'),
    }, connectSettings);
    subtleScreenIndicatorsSwitch.tooltip_text = _(
        'Show the screen sharing and recording indicators as coloured icons instead of a filled button'
    );
    panelGroup.add(addIcon(subtleScreenIndicatorsSwitch, 'screen-shared-symbolic'));
    const syncButtons = () => {
        panelGroup.group.visible = !settings.get_boolean('windows-xp-theme-enabled');
    };
    connectSettings(settings, 'changed::windows-xp-theme-enabled', syncButtons);
    syncButtons();
}

function moduleLabels() {
    return {
        'tray-overflow': {
            title: _('Tray Icon Arrow'),
            tooltip: _('Gather application tray icons behind a taskbar arrow'),
        },
        'focused-app': {
            title: _('Focused Application'),
            tooltip: _('Icon and name of the application in focus'),
        },
        'folder-menu': {
            title: _('Folder Menu'),
            tooltip: _('Selected folder shortcuts'),
        },
    };
}

// The Modules card. Returns the rows other cards follow.
function addModulesGroup(page, settings, connectSettings, window, labels) {
    const modules = addCardGroup(page, {title: _('Modules')});
    const trayModuleRow = addCardSwitchExpander(modules, settings, {
        key: 'tray-overflow-enabled',
        ...labels['tray-overflow'],
        iconName: 'pan-up-symbolic',
    }, connectSettings);
    const trayRows = expanderRows(trayModuleRow);
    addPopupAnimationRows(trayRows, settings, connectSettings, {
        key: 'tray-overflow-popup-animation',
        tooltip: _('Animation used when the tray menu opens and closes'),
        durationSubtitle: _('How long the tray menu takes to open and close'),
    });
    addIcon(addPopupHoverAnimationRow(trayRows, settings, connectSettings, {
        typeKey: TRAY_HOVER_ANIMATION_TYPE_KEY,
        keys: TRAY_HOVER_ANIMATION_SETTINGS,
        subtitle: _('Animation of the tray icons under the pointer'),
    }), 'starred-symbolic');
    addCardSwitch(modules, settings, {
        key: 'volume-mixer-enabled',
        title: _('Application Volume Mixer'),
        tooltip: _('Add per-application volume controls to Quick Settings'),
        iconName: 'multimedia-volume-control-symbolic',
    });
    const focusedAppModuleRow = addCardSwitch(modules, settings, {
        key: 'focused-app-visible',
        ...labels['focused-app'],
        iconName: 'focus-windows-symbolic',
    });
    const folderMenuRow = addCardSwitchExpander(modules, settings, {
        key: 'folder-menu-enabled',
        ...labels['folder-menu'],
        iconName: 'folder-symbolic',
    }, connectSettings);

    const folderMenuLocationRow = new Adw.ActionRow({
        title: _('Folder Menu Location'),
    });
    addIcon(folderMenuLocationRow, 'folder-open-symbolic');
    const chooseFolderButton = new Gtk.Button({
        label: _('Choose…'),
        valign: Gtk.Align.CENTER,
    });
    folderMenuLocationRow.add_suffix(chooseFolderButton);
    folderMenuLocationRow.activatable_widget = chooseFolderButton;
    folderMenuRow.add_row(folderMenuLocationRow);

    const updateFolderMenuRow = () => {
        const location = settings.get_string('folder-menu-uri');
        if (location) {
            const file = location.includes('://')
                ? Gio.File.new_for_uri(location)
                : Gio.File.new_for_path(location);
            folderMenuLocationRow.subtitle = file.get_parse_name();
        } else {
            folderMenuLocationRow.subtitle = _('No folder selected');
        }
    };
    chooseFolderButton.connect('clicked', () => {
        selectFolderMenuLocation(window);
    });
    connectSettings(settings, 'changed::folder-menu-uri', updateFolderMenuRow);
    updateFolderMenuRow();
    return {trayModuleRow, focusedAppModuleRow};
}

function startButtonVisibility(settings) {
    return {
        get: () => startButtonVisible(settings),
        set: visible => settings.set_boolean(
            'gnome-start-button-visible',
            visible
        ),
        changedKeys: [
            'default-gnome-panel',
            'windows-start-menu-enabled',
            'gnome-start-button-visible',
            START_BUTTON_LOCATION_KEY,
        ],
    };
}

function applicationsVisibility(settings) {
    return {
        get: () => panelApplicationsVisible(settings, false),
        set: visible => {
            if (settings.get_boolean('default-gnome-panel')) {
                settings.set_boolean('default-panel-show-running-windows', visible);
                return;
            }
            const hidden = !visible;
            settings.set_boolean('hide-pinned-taskbar-apps', hidden);
            settings.set_boolean('hide-unpinned-taskbar-apps', hidden);
        },
        changedKeys: [
            'default-gnome-panel',
            'default-panel-show-running-windows',
            'panel-position',
            'hide-pinned-taskbar-apps',
            'hide-unpinned-taskbar-apps',
        ],
    };
}

function systemMenuVisibility(settings) {
    return {
        get: () => settings.get_boolean('system-menu-visible') &&
            !settings.get_boolean('windows-xp-theme-enabled'),
        set: visible => settings.set_boolean('system-menu-visible', visible),
        changedKeys: [
            'system-menu-visible',
            'windows-xp-theme-enabled',
        ],
    };
}

// The rows of the item order cards, by item id.
function createPanelOrderDefinitions(settings, connectSettings, {window, initialPositions, labels, optionSettings}) {
    return new Map([
        ['left-box', {
            title: _('Left Box'),
            tooltip: _('Other GNOME Shell and extension items'),
            choices: [initialPositions[0]],
            fixedPosition: 'left',
        }],
        ['center-box', {
            title: _('Center Box'),
            tooltip: _('Other GNOME Shell and extension items'),
            choices: [initialPositions[1]],
            fixedPosition: 'center',
        }],
        ['right-box', {
            title: _('Right Box'),
            tooltip: _('Other GNOME Shell and extension items'),
            choices: [initialPositions[2]],
            fixedPosition: 'right',
        }],
        ['start-button', {
            key: 'start-button-position',
            positionState: {
                get: () => settings.get_string(startButtonAlignmentKey(settings, 'start-button-position')),
                set: value => settings.set_string(startButtonAlignmentKey(settings, 'start-button-position'), value),
                changedKeys: ['start-button-position', 'default-panel-start-button-position',
                    START_BUTTON_LOCATION_KEY, 'default-gnome-panel'],
            },
            visibleState: startButtonVisibility(settings),
            title: _('Start Button'),
            tooltip: _('Opens the Start menu or the GNOME app grid'),
            choices: initialPositions,
            addOptions: rows => addStartButtonOptionRows(rows, settings, connectSettings),
        }],
        ['activities', {
            key: 'activities-button-position',
            visibleKey: 'activities-button-visible',
            title: _('Activities'),
            tooltip: _('GNOME workspace overview button'),
            choices: initialPositions,
        }],
        ['applications', {
            key: 'app-alignment',
            positionState: {
                get: () => panelApplicationAlignment(panelApplicationSettings(settings)),
                set: value => panelApplicationSettings(settings).set_string('app-alignment', value),
                changedKeys: ['taskbar-dynamic', 'app-alignment', 'default-panel-window-app-alignment',
                    'default-gnome-panel', 'default-panel-show-running-windows', 'panel-position'],
            },
            visibleState: applicationsVisibility(settings),
            title: _('Applications and Folders'),
            tooltip: _('Taskbar applications'),
            choices: initialPositions.slice(0, 2),
        }],
        ['focused-app', {
            key: 'focused-app-position',
            visibleKey: 'focused-app-visible',
            ...labels['focused-app'],
            choices: initialPositions,
            addOptions: rows => addFocusedAppOptionRows(rows, settings, connectSettings),
        }],
        ['folder-menu', {
            key: 'folder-menu-position',
            visibleKey: 'folder-menu-enabled',
            ...labels['folder-menu'],
            choices: initialPositions,
            addOptions: rows => addPanelMenuOptionRows(rows, optionSettings, connectSettings),
        }],
        ['tray-overflow', {
            key: 'tray-overflow-position',
            visibleKey: 'tray-overflow-enabled',
            ...labels['tray-overflow'],
            choices: initialPositions,
        }],
        ['system-menu', {
            key: 'system-menu-position',
            visibleState: systemMenuVisibility(settings),
            title: _('System Menu'),
            tooltip: _('Quick Settings, volume, network, and power'),
            choices: initialPositions,
            addOptions: rows => addSystemMenuOptionRows(rows, optionSettings, connectSettings, window),
        }],
        ['clock', {
            key: 'clock-position',
            visibleKey: 'clock-visible',
            title: _('Clock'),
            choices: initialPositions,
            addOptions: rows => addClockOptionRows(rows, settings, connectSettings),
        }],
        ['show-desktop', {
            key: 'show-desktop-button-position',
            visibleKey: 'show-desktop-button-visible',
            title: _('Show Desktop Button'),
            tooltip: _('Minimize or restore all windows'),
            choices: initialPositions.filter(
                position => position.value !== 'center'
            ),
            addOptions: rows => addShowDesktopOptionRows(rows, optionSettings, connectSettings),
        }],
    ]);
}

// The titles and position choices of the item rows follow the axis of the
// panel.
function syncPanelAxis({settings, rows: panelOrderRows, groups: panelOrderGroups}, panelPositions) {
    const positions = axisPanelPositions(settings.get_string('panel-position'), panelPositions);
    const vertical = panelIsVertical(settings);
    const groupTitles = vertical
        ? [_('Top Items'), _('Middle Items'), _('Bottom Items')]
        : [_('Left Items'), _('Center Items'), _('Right Items')];
    const boxTitles = vertical
        ? [_('Top Box'), _('Middle Box'), _('Bottom Box')]
        : [_('Left Box'), _('Center Box'), _('Right Box')];
    for (const [index, position] of [
        'left',
        'center',
        'right',
    ].entries()) {
        panelOrderGroups.get(position).group.title = groupTitles[index];
        panelOrderRows.get(`${position}-box`).row.title = boxTitles[index];
        panelOrderRows.get(`${position}-box`).setChoices([
            positions[index],
        ]);
    }
    panelOrderRows.get('start-button').setChoices(positions);
    panelOrderRows.get('applications').setChoices(
        positions.slice(0, 2)
    );
    panelOrderRows.get('show-desktop').setChoices(
        positions.filter(position => position.value !== 'center')
    );
    const activitiesPositions = settings.get_boolean(
        'windows-xp-theme-enabled'
    )
        ? positions.filter(position => position.value !== 'center')
        : positions;
    panelOrderRows.get('activities').setChoices(activitiesPositions);
    for (const id of [
        'focused-app',
        'folder-menu',
        'tray-overflow',
        'system-menu',
        'clock',
    ])
        panelOrderRows.get(id).setChoices(positions);
}

function syncShowDesktopOptionsButton({settings, rows: panelOrderRows}) {
    panelOrderRows.get('show-desktop').setOptionsAvailable(
        !settings.get_boolean('windows-xp-theme-enabled') &&
        settings.get_boolean('show-desktop-button-visible'));
}

function connectPanelAxis(state, connectSettings, panelPositions) {
    const {settings} = state;
    const syncAxis = () => syncPanelAxis(state, panelPositions);
    const syncShowDesktop = () => syncShowDesktopOptionsButton(state);
    connectSettings(
        settings,
        'changed::windows-xp-theme-enabled',
        syncAxis
    );
    connectSettings(
        settings,
        'changed::windows-xp-theme-enabled',
        syncShowDesktop
    );
    connectSettings(
        settings,
        'changed::show-desktop-button-visible',
        syncShowDesktop
    );
    connectSettings(
        settings,
        'changed::panel-position',
        syncAxis
    );
    syncAxis();
    syncShowDesktop();
}

function getPanelItemPosition(state, id) {
    const {settings, definitions: panelOrderDefinitions} = state;
    if (dynamicTaskbarEnabled(settings) &&
        (id === 'applications' || id === 'start-button')) {
        return 'center';
    }
    const definition = panelOrderDefinitions.get(id);
    if (definition.fixedPosition)
        return definition.fixedPosition;

    if (id === 'start-button' &&
        startButtonFollowsApplications(settings)) {
        return getPanelItemPosition(state, 'applications');
    }

    return definition.positionState
        ? definition.positionState.get()
        : settings.get_string(definition.key);
}

function isPanelItemLocked(settings, id) {
    if (settings.get_boolean('windows-xp-theme-enabled')) {
        return [
            'right-box',
            'start-button',
            'activities',
            'applications',
            'show-desktop',
            'tray-overflow',
            'system-menu',
            'clock',
        ].includes(id);
    }
    if (id === 'applications' && defaultPanelWindowsEnabled(settings))
        return false;
    if (id === 'start-button' && startButtonInPanel(settings))
        return false;
    if (settings.get_boolean('dock-mode'))
        return id === 'start-button' || id === 'applications';
    if (isDefaultPanelWithoutDock(settings))
        return id === 'start-button' || id === 'applications';
    return false;
}

function getMovablePositionOrder(settings, positionOrder) {
    if (!settings.get_boolean('dock-mode') &&
        !settings.get_boolean('default-gnome-panel')) {
        return positionOrder;
    }

    return positionOrder.filter(id => !isPanelItemLocked(settings, id));
}

function itemShown({settings, definitions: panelOrderDefinitions, rows: panelOrderRows}, id) {
    const definition = panelOrderDefinitions.get(id);
    if (definition.fixedPosition || !panelOrderRows.get(id).row.visible)
        return false;
    if (definition.visibleState)
        return definition.visibleState.get();
    return definition.visibleKey ? settings.get_boolean(definition.visibleKey) : true;
}

// The shown items of each box, in order, for the preview.
function panelPreviewItems(state) {
    const {settings} = state;
    const items = {left: [], center: [], right: []};
    for (const id of normalizePanelItemOrder(settings.get_strv('panel-item-order'))) {
        if (itemShown(state, id))
            items[getPanelItemPosition(state, id)].push(id);
    }
    return items;
}

function syncPanelItemOrder(state) {
    const {settings, rows: panelOrderRows, groups: panelOrderGroups, previewTheme} = state;
    const positionOrders = syncItemOrderRows(settings, {
        key: 'panel-item-order',
        normalizeOrder: normalizePanelItemOrder,
        rows: panelOrderRows,
        groups: panelOrderGroups,
        getPosition: id => getPanelItemPosition(state, id),
        syncPosition: (controls, position) => controls.syncPosition(position),
    });
    previewTheme.refresh();
    if (!positionOrders)
        return;

    for (const positionOrder of positionOrders.values()) {
        const movablePositionOrder =
            getMovablePositionOrder(settings, positionOrder);
        for (const [index, id] of movablePositionOrder.entries()) {
            const controls = panelOrderRows.get(id);
            const previousId = movablePositionOrder[index - 1];
            const nextId = movablePositionOrder[index + 1];
            controls.upButton.sensitive =
                index > 0 &&
                !isPanelItemLocked(settings, id) &&
                !isPanelItemLocked(settings, previousId);
            controls.downButton.sensitive =
                index < movablePositionOrder.length - 1 &&
                !isPanelItemLocked(settings, id) &&
                !isPanelItemLocked(settings, nextId);
        }
        for (const id of positionOrder) {
            if (!isPanelItemLocked(settings, id))
                continue;

            const controls = panelOrderRows.get(id);
            controls.upButton.sensitive = false;
            controls.downButton.sensitive = false;
        }
    }
}

function movePanelItem(state, id, offset) {
    const {settings} = state;
    if (isPanelItemLocked(settings, id))
        return;

    const order = normalizePanelItemOrder(
        settings.get_strv('panel-item-order')
    );
    const position = getPanelItemPosition(state, id);
    const positionOrder = getMovablePositionOrder(settings,
        order.filter(
            candidate => getPanelItemPosition(state, candidate) === position
        )
    );
    const swapped = swapItemOrderNeighbour(order, positionOrder, id, offset,
        otherId => !isPanelItemLocked(settings, otherId));
    if (swapped)
        settings.set_strv('panel-item-order', swapped);
}

// Which item rows may move, hide and show options in the current panel mode.
function syncPanelPositionSensitivity(state, focusedAppModuleRow) {
    const {settings, rows: panelOrderRows, previewTheme} = state;
    const defaultPanel = isDefaultPanelWithoutDock(settings);
    const dockMode = settings.get_boolean('dock-mode');
    const windowsXpTheme = settings.get_boolean(
        'windows-xp-theme-enabled'
    );
    const runningWindows = defaultPanelWindowsEnabled(settings);
    const startInPanel = startButtonInPanel(settings);
    panelOrderRows.get('start-button').row.visible = !dockMode || startInPanel;
    panelOrderRows.get('applications').row.visible = !dockMode || runningWindows;
    const rows = id => panelOrderRows.get(id);
    rows('start-button').setPositionLocked(!((startInPanel || !defaultPanel) && !windowsXpTheme &&
        !dynamicTaskbarEnabled(settings) && !startButtonFollowsApplications(settings)));
    rows('applications').setPositionLocked(!((!defaultPanel || runningWindows) && !windowsXpTheme &&
        !dynamicTaskbarEnabled(settings)));
    rows('system-menu').setPositionLocked(windowsXpTheme);
    rows('start-button').setOptionsAvailable(!windowsXpTheme);
    rows('clock').setPositionLocked(windowsXpTheme);
    // The Windows XP theme keeps the clock: its GNOME clock settings and
    // calendar menu styles still apply, the rest turns insensitive.
    rows('clock').setOptionsAvailable(settings.get_boolean('clock-visible'));
    rows('start-button').setHideable((startInPanel || (!dockMode && !defaultPanel)) &&
        !settings.get_boolean('windows-start-menu-enabled'));
    rows('applications').setHideable((runningWindows || (!dockMode && !defaultPanel)) && !windowsXpTheme);
    rows('system-menu').setHideable(!windowsXpTheme);
    rows('clock').setHideable(!windowsXpTheme);
    rows('folder-menu').setPositionLocked(windowsXpTheme);
    rows('folder-menu').setOptionsAvailable(settings.get_boolean('folder-menu-enabled'));
    // The Windows XP theme keeps Quick Settings in the notification area.
    rows('system-menu').setOptionsAvailable(
        windowsXpTheme || settings.get_boolean('system-menu-visible'));
    const focusedAppAvailable = !windowsXpTheme && !panelIsVertical(settings);
    focusedAppModuleRow.visible = !windowsXpTheme;
    setUnavailableReason(focusedAppModuleRow, focusedAppAvailable || windowsXpTheme ? '' : _('Needs the top or bottom position'));
    rows('focused-app').setHideable(focusedAppAvailable);
    rows('focused-app').setPositionLocked(!focusedAppAvailable);
    rows('focused-app').setOptionsAvailable(focusedAppAvailable && settings.get_boolean('focused-app-visible'));
    rows('tray-overflow').setPositionLocked(windowsXpTheme);
    rows('show-desktop').setPositionLocked(windowsXpTheme);
    syncShowDesktopOptionsButton(state);
    previewTheme.refresh();
}

function connectPanelItemOrder(state, connectSettings, followAppAlignmentSwitch, focusedAppModuleRow) {
    const {settings, definitions: panelOrderDefinitions, rows: panelOrderRows} = state;
    const syncOrder = () => syncPanelItemOrder(state);
    const syncSensitivity = () => syncPanelPositionSensitivity(state, focusedAppModuleRow);
    connectItemMoveButtons(panelOrderRows, (id, offset) => movePanelItem(state, id, offset));
    connectSettings(
        settings,
        'changed::panel-item-order',
        syncOrder
    );
    for (const definition of panelOrderDefinitions.values()) {
        if (definition.fixedPosition)
            continue;

        connectSettings(
            settings,
            `changed::${definition.key}`,
            syncOrder
        );
    }

    connectSettings(settings, 'changed::taskbar-dynamic', () => {
        syncSensitivity();
        syncOrder();
    });
    followAppAlignmentSwitch.connect(
        'notify::active',
        () => {
            syncSensitivity();
            syncOrder();
        }
    );
    for (const key of [
        'activities-button-visible',
        'folder-menu-enabled',
        'focused-app-visible',
        'tray-overflow-enabled',
        'show-desktop-button-visible',
        'windows-start-menu-enabled',
        'gnome-start-button-visible',
        'hide-pinned-taskbar-apps',
        'hide-unpinned-taskbar-apps',
        'system-menu-visible',
        'clock-visible',
    ]) {
        connectSettings(
            settings,
            `changed::${key}`,
            syncSensitivity
        );
    }
    for (const key of [
        'default-panel-show-running-windows',
        'default-panel-window-app-alignment',
        'panel-position',
        START_BUTTON_LOCATION_KEY,
        'default-panel-start-button-position',
    ]) {
        connectSettings(settings, `changed::${key}`, () => {
            syncOrder();
            syncSensitivity();
        });
    }
    connectSettings(
        settings,
        'changed::default-gnome-panel',
        () => {
            syncOrder();
            syncSensitivity();
        }
    );
    connectSettings(
        settings,
        'changed::dock-mode',
        () => {
            syncOrder();
            syncSensitivity();
        }
    );
    connectSettings(
        settings,
        'changed::windows-xp-theme-enabled',
        () => {
            syncOrder();
            syncSensitivity();
        }
    );
    syncOrder();
    syncSensitivity();
}

export function addPanelItemsPage({
    window,
    settings,
    themedSettings,
    connectSettings,
    page,
    panelPositions,
    followAppAlignmentSwitch,
    previewTheme,
}) {
    addPanelItemsPreview(page, settings, connectSettings, {
        previewTheme,
        getItems: () => previewItems(),
    });
    addStyleBanner(page.page, settings, connectSettings, {windowsXp: true});
    addButtonsGroup(page, settings, connectSettings);
    const labels = moduleLabels();
    const {trayModuleRow, focusedAppModuleRow} = addModulesGroup(page, settings, connectSettings, window, labels);
    const initialPositions = axisPanelPositions(settings.get_string('panel-position'), panelPositions);
    const panelOrderGroups = addItemOrderGroups(page);
    const panelOrderDefinitions = createPanelOrderDefinitions(settings, connectSettings,
        {window, initialPositions, labels, optionSettings: themedSettings ?? settings});
    const panelOrderRows = new Map();
    for (const id of DEFAULT_PANEL_ITEM_ORDER) {
        const controls = createPanelOrderRow(
            settings,
            panelOrderDefinitions.get(id),
            connectSettings
        );
        panelOrderRows.set(id, controls);
    }
    bindPanelLabels(settings, connectSettings, [
        [trayModuleRow, 'tooltip_text', [_('Gather application tray icons behind a taskbar arrow'), _('Gather application tray icons behind a panel arrow')]],
        [panelOrderRows.get('tray-overflow').row, 'tooltip_text', [
            _('Gather application tray icons behind a taskbar arrow'),
            _('Gather application tray icons behind a panel arrow'),
        ]],
        [panelOrderRows.get('applications').row, 'tooltip_text', [_('Taskbar applications'), _('Panel applications')]],
    ]);
    const state = {settings, definitions: panelOrderDefinitions, rows: panelOrderRows, groups: panelOrderGroups,
        previewTheme};
    connectPanelAxis(state, connectSettings, panelPositions);
    const previewItems = () => panelPreviewItems(state);
    previewTheme.setItems(previewItems);
    connectPanelItemOrder(state, connectSettings, followAppAlignmentSwitch, focusedAppModuleRow);
}
