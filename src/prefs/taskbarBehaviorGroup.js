// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {resolveTaskManagerAppId} from '../shared/systemApps.js';
import {AUTO_HIDE_SETTINGS} from '../shared/autoHideSettings.js';
import {SECONDARY_PANEL_ITEMS} from '../shared/secondaryPanelItems.js';
import {TASKBAR_GEOMETRY_KEYS, taskbarGeometryEnabled} from '../shared/panelModeSettings.js';
import {
    addComboRow,
    createCheckRow,
    createSwitchRow,
} from './preferencesWidgets.js';
import {addWindowDodgeGroup} from './windowDodgeGroup.js';
import {bindPanelLabels} from './panelLabels.js';
import {addCardGroup, addCardSwitch, addCardSwitchExpander, addIcon, expanderRows} from './panelShapeRows.js';

// The Auto-hide and Dodge page of the taskbar.
function addTaskbarDodgeGroup(visibilityPage, settings, connectSettings, previewTheme) {
    addWindowDodgeGroup(
        visibilityPage,
        settings,
        {
            enabledKey: 'panel-dodge-windows-enabled',
            modeKey: 'panel-dodge-windows-mode',
            pointerRevealKey: 'panel-dodge-pointer-reveal-enabled',
            autohideKey: 'panel-autohide-enabled',
            stopWindowsKey: 'panel-stop-windows-enabled',
            stopWindowsTitle: [_('Stop Windows at Taskbar'), _('Stop Windows at Panel')],
            stopWindowsTooltip: [
                _('Dragged windows stop at the taskbar’s edge instead of sliding behind it'),
                _('Dragged windows stop at the panel’s edge instead of sliding behind it'),
            ],
            autoHideKeys: AUTO_HIDE_SETTINGS,
            positionKey: 'panel-position',
            visibilityDescription: [_('Choose when the taskbar hides and how it is revealed'), _('Choose when the panel hides and how it is revealed')],
            visibilityTooltip: [
                _('Keep the taskbar visible, hide it until the pointer reaches its edge, or hide it while a window overlaps it'),
                _('Keep the panel visible, hide it until the pointer reaches its edge, or hide it while a window overlaps it'),
            ],
            modeSubtitle: [_('Choose which windows make the taskbar hide'), _('Choose which windows make the panel hide')],
            pointerRevealSubtitle: [_('Let the pointer reveal the hidden taskbar at its screen edge'), _('Let the pointer reveal the hidden panel at its screen edge')],
            timingDescriptions: {
                reveal: [_('Choose how quickly the pointer brings the taskbar back'), _('Choose how quickly the pointer brings the panel back')],
                revealMode: [_('Choose when the taskbar appears at the screen edge'), _('Choose when the panel appears at the screen edge')],
                hide: [_('Choose how soon the taskbar hides again'), _('Choose how soon the panel hides again')],
                hideDelay: [_('How long the taskbar waits after the pointer leaves, in milliseconds'), _('How long the panel waits after the pointer leaves, in milliseconds')],
            },
            edgeReveal: {
                key: 'edge-reveal-enabled',
                title: [_('Limit Reveal to Taskbar Edge'), _('Limit Reveal to Panel Edge')],
                subtitle: [
                    _('Only reveal a dynamic or floating taskbar when the pointer reaches its edge'),
                    _('Only reveal a dynamic or floating panel when the pointer reaches its edge'),
                ],
                isAvailable: () => taskbarGeometryEnabled(settings),
                changedKeys: TASKBAR_GEOMETRY_KEYS,
            },
            dock: false,
            previewTheme,
            connectSettings,
        }
    );
}

// The application the taskbar context menu opens as task manager: any
// installed one, else the automatic fallback.
function addTaskManagerRow(menus, settings, connectSettings) {
    const allTaskManagerApps = Gio.AppInfo.get_all();
    const taskManagerApps = allTaskManagerApps
        .filter(app => app.should_show() && app.get_id())
        .map(app => ({
            value: app.get_id(),
            label: app.get_display_name() ?? app.get_name() ?? app.get_id(),
        }))
        .sort((a, b) => a.label.localeCompare(b.label));
    const configuredTaskManager = settings.get_string(
        'task-manager-app'
    );
    const availableTaskManagerIds = new Set(
        allTaskManagerApps
            .map(app => app.get_id())
            .filter(Boolean)
    );
    const effectiveTaskManager = resolveTaskManagerAppId(
        configuredTaskManager,
        availableTaskManagerIds
    );
    if (!taskManagerApps.some(app =>
        app.value === configuredTaskManager)) {
        taskManagerApps.unshift({
            value: configuredTaskManager,
            label: _('Automatic Fallback'),
        });
    }
    const taskManagerRow = addComboRow(
        menus,
        settings,
        {
            key: 'task-manager-app',
            title: _('Task Manager Application'),
            choices: taskManagerApps,
            initialValue: effectiveTaskManager ?? configuredTaskManager,
            configureDropDown: dropDown => {
                dropDown.expression = Gtk.PropertyExpression.new(
                    Gtk.StringObject.$gtype,
                    null,
                    'string'
                );
                dropDown.search_match_mode =
                    Gtk.StringFilterMatchMode.SUBSTRING;
                dropDown.enable_search = true;
            },
        },
        connectSettings
    );
    taskManagerRow.tooltip_text = _('Application opened from the taskbar context menu');
    addIcon(taskManagerRow, 'preferences-system-symbolic');
    return taskManagerRow;
}

function addMenusCard(behaviorPage, settings, connectSettings) {
    const menus = addCardGroup(behaviorPage, {title: _('Menus and Notifications')});
    const panelMenuClickOnlySwitch = createSwitchRow(settings, {
        key: 'panel-menu-click-only',
        title: _('Menus Require Click'),
    });
    panelMenuClickOnlySwitch.tooltip_text = _('Switch between clock, system, and tray menus only when clicked');
    menus.add(addIcon(panelMenuClickOnlySwitch, 'open-menu-symbolic'));

    const notificationBannerSwitch = createSwitchRow(settings, {
        key: 'notification-banner-bottom-end',
        title: _('Align Notifications with the Taskbar'),
    });
    notificationBannerSwitch.tooltip_text = _('Follow the taskbar edge and the clock position');
    menus.add(addIcon(notificationBannerSwitch, 'preferences-system-notifications-symbolic'));
    const taskManagerRow = addTaskManagerRow(menus, settings, connectSettings);
    return {notificationBannerSwitch, taskManagerRow};
}

function addOverviewCard(behaviorPage, settings) {
    const overview = addCardGroup(behaviorPage, {title: _('Overview')});
    const overviewSwitch = addCardSwitch(overview, settings, {
        key: 'panel-show-in-overview',
        title: _('Show in Overview'),
        tooltip: _('When off, the taskbar slides to its screen edge while the Overview is open'),
        iconName: 'view-grid-symbolic',
    });
    const appGridSwitch = addCardSwitch(overview, settings, {
        key: 'panel-show-in-app-grid',
        title: _('Show in Apps Grid'),
        tooltip: _('When off, the taskbar slides to its screen edge while the Apps Grid is open'),
        iconName: 'view-app-grid-symbolic',
    });
    return {overviewSwitch, appGridSwitch};
}

// The names of the items the taskbar can show on secondary monitors.
function secondaryItemLabels() {
    return {
        'left-box': {
            title: _('Left Box'),
            subtitle: _('Show items assigned to the left section'),
        },
        'activities': {
            title: _('Activities'),
            subtitle: _('Show Activities on secondary monitors'),
        },
        'focused-app': {
            title: _('Focused Application'),
            subtitle: _('Show the focused application on secondary monitors'),
        },
        'center-box': {
            title: _('Center Box'),
            subtitle: _('Show items assigned to the center section'),
        },
        'start-button': {
            title: _('Start Button'),
            subtitle: _('Show the Start button on secondary monitors'),
        },
        'pinned-applications': {
            title: _('Pinned Applications and Folders'),
            subtitle: _('Show pinned applications and folders on secondary monitors. Also applies to secondary Docks'),
        },
        'unpinned-applications': {
            title: _('Not Pinned Applications'),
            subtitle: _('Show running applications that are not pinned on secondary monitors'),
        },
        'folder-menu': {
            title: _('Folder Menu'),
            subtitle: _('Show the folder menu on secondary monitors'),
        },
        'tray-overflow': {
            title: _('Tray Icon Arrow'),
            subtitle: _('Show the tray overflow arrow on secondary monitors'),
        },
        'right-box': {
            title: _('Right Box'),
            subtitle: _('Show items assigned to the right section'),
        },
        'system-menu': {
            title: _('System Menu'),
            subtitle: _('Show the system menu on secondary monitors'),
        },
        'clock': {
            title: _('Clock'),
            subtitle: _('Show the clock on secondary monitors'),
        },
        'show-desktop': {
            title: _('Show Desktop Button'),
            subtitle: _('Show the desktop button on secondary monitors'),
        },
    
    };
}

// Show Taskbar on All Monitors, which unfolds the items the taskbar shows
// on secondary monitors; the keys store which ones are hidden there.
function addMonitorsCard(behaviorPage, settings, connectSettings) {
    const monitors = addCardGroup(behaviorPage, {title: _('Monitors')});
    const multiMonitorPanelsSwitch = addCardSwitchExpander(monitors, settings, {
        key: 'multi-monitor-panels',
        title: _('Show Taskbar on All Monitors'),
        tooltip: _('Show Activities, applications, clock, and system menu on every monitor'),
        iconName: 'video-joined-displays-symbolic',
    }, connectSettings);
    const secondaryLabels = secondaryItemLabels();
    const secondaryRows = expanderRows(multiMonitorPanelsSwitch);
    for (const item of SECONDARY_PANEL_ITEMS) {
        const {title, subtitle} = secondaryLabels[item.id];
        secondaryRows.add(createCheckRow(settings, {key: item.key, title, tooltip: subtitle, inverted: true}));
    }
    return multiMonitorPanelsSwitch;
}

export function addTaskbarBehaviorGroup({
    visibilityPage,
    behaviorPage,
    settings,
    connectSettings,
    isolateMonitorsSwitch,
    previewTheme,
}) {
    addTaskbarDodgeGroup(visibilityPage, settings, connectSettings, previewTheme);
    const {notificationBannerSwitch, taskManagerRow} = addMenusCard(behaviorPage, settings, connectSettings);
    const {overviewSwitch, appGridSwitch} = addOverviewCard(behaviorPage, settings);
    const multiMonitorPanelsSwitch = addMonitorsCard(behaviorPage, settings, connectSettings);
    bindPanelLabels(settings, connectSettings, [
        [notificationBannerSwitch, 'title', [_('Align Notifications with the Taskbar'), _('Align Notifications with the Panel')]],
        [notificationBannerSwitch, 'tooltip_text', [
            _('Follow the taskbar edge and the clock position'),
            _('Follow the panel edge and the clock position'),
        ]],
        [taskManagerRow, 'tooltip_text', [
            _('Application opened from the taskbar context menu'),
            _('Application opened from the panel context menu'),
        ]],
        [multiMonitorPanelsSwitch, 'title', [_('Show Taskbar on All Monitors'), _('Show Panel on All Monitors')]],
        [overviewSwitch, 'tooltip_text', [
            _('When off, the taskbar slides to its screen edge while the Overview is open'),
            _('When off, the panel slides to its screen edge while the Overview is open'),
        ]],
        [appGridSwitch, 'tooltip_text', [
            _('When off, the taskbar slides to its screen edge while the Apps Grid is open'),
            _('When off, the panel slides to its screen edge while the Apps Grid is open'),
        ]],
    ]);
    const syncMonitorIsolationSensitivity = () => {
        isolateMonitorsSwitch.sensitive =
            settings.get_boolean('multi-monitor-panels');
    };
    connectSettings(
        settings,
        'changed::multi-monitor-panels',
        syncMonitorIsolationSensitivity
    );
    syncMonitorIsolationSensitivity();
}
