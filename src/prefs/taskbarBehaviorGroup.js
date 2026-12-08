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
    createSwitchExpanderRow,
    createSwitchRow,
} from './preferencesWidgets.js';
import {addWindowDodgeGroup} from './windowDodgeGroup.js';
import {addPanelScrollGroup} from './panelPreferenceRows.js';

export function addTaskbarBehaviorGroup({
    visibilityPage,
    behaviorPage,
    settings,
    connectSettings,
    isolateMonitorsSwitch,
}) {
    const panelAutoHideSwitch = createSwitchRow(settings, {
        key: 'panel-autohide-enabled',
        title: _('Auto-hide Taskbar'),
        subtitle: _('Reveal the taskbar when the pointer reaches its screen edge'),
    });
    addWindowDodgeGroup(
        visibilityPage,
        settings,
        {
            enabledKey: 'panel-dodge-windows-enabled',
            modeKey: 'panel-dodge-windows-mode',
            pointerRevealKey: 'panel-dodge-pointer-reveal-enabled',
            autohideKey: 'panel-autohide-enabled',
            autoHideKeys: AUTO_HIDE_SETTINGS,
            positionKey: 'panel-position',
            autohideSwitch: panelAutoHideSwitch,
            visibilityTitle: _('Taskbar Auto-hide and Window Dodge'),
            visibilityDescription: _(
                'Choose when the taskbar hides and how it is revealed'
            ),
            dodgeSubtitle: _(
                'Hide the taskbar when a qualifying window overlaps it'
            ),
            modeSubtitle: _(
                'Choose which windows make the taskbar hide'
            ),
            pointerRevealSubtitle: _(
                'Let the pointer reveal the hidden taskbar at its screen edge'
            ),
            timingDescriptions: {
                reveal: _(
                    'Choose how quickly the pointer brings the taskbar back'
                ),
                revealMode: _(
                    'Choose when the taskbar appears at the screen edge'
                ),
                hide: _('Choose how soon the taskbar hides again'),
                hideDelay: _(
                    'How long the taskbar waits after the pointer leaves, in milliseconds'
                ),
            },
            edgeReveal: {
                key: 'edge-reveal-enabled',
                title: _('Limit Reveal to Taskbar Edge'),
                subtitle: _('Only reveal a dynamic or floating taskbar when the pointer reaches its edge'),
                isAvailable: () => taskbarGeometryEnabled(settings),
                changedKeys: TASKBAR_GEOMETRY_KEYS,
            },
            connectSettings,
        }
    );

    addPanelScrollGroup(behaviorPage, settings, connectSettings, {
        title: _('Taskbar Scroll'),
        description: _('Configure scrolling over empty taskbar space'),
        actionKey: 'workspace-scroll-action',
        actionSubtitle: _('Action used when scrolling over empty taskbar space'),
        delayKey: 'workspace-scroll-delay',
        delaySubtitle: _('Minimum delay between taskbar scroll actions in milliseconds'),
    });

    const panelNotificationGroup = behaviorPage.addGroup({
        title: _('Taskbar Menus and Notifications'),
        description: _(
            'Configure taskbar menu activation and notification banner placement'
        ),
    });
    const panelMenuClickOnlySwitch = createSwitchRow(settings, {
        key: 'panel-menu-click-only',
        title: _('Taskbar Menus Require Click'),
        subtitle: _('Switch between clock, system, and tray menus only when clicked'),
    });
    panelNotificationGroup.add(panelMenuClickOnlySwitch);

    const notificationBannerSwitch = createSwitchRow(settings, {
        key: 'notification-banner-bottom-end',
        title: _('Taskbar-aligned Notification Banners'),
        subtitle: _('Follow the taskbar edge and the clock position'),
    });
    panelNotificationGroup.add(notificationBannerSwitch);

    const overviewGroup = behaviorPage.addGroup({
        title: _('Overview'),
        description: _('Choose when the taskbar stays on screen in the Overview'),
    });
    overviewGroup.add(createSwitchRow(settings, {
        key: 'panel-show-in-overview',
        title: _('Show in Overview'),
        subtitle: _('When off, the taskbar slides to its screen edge while the Overview is open'),
    }));
    overviewGroup.add(createSwitchRow(settings, {
        key: 'panel-show-in-app-grid',
        title: _('Show in Apps Grid'),
        subtitle: _('When off, the taskbar slides to its screen edge while the Apps Grid is open'),
    }));

    const behaviorGroup = behaviorPage.addGroup({
        title: _('Taskbar Behavior'),
        description: _('Choose the task manager and which monitors show the taskbar'),
    });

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
    addComboRow(
        behaviorGroup,
        settings,
        {
            key: 'task-manager-app',
            title: _('Task Manager Application'),
            subtitle: _('Application opened from the taskbar context menu'),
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

    const multiMonitorPanelsSwitch = createSwitchExpanderRow(settings, {
        getKey: () => 'multi-monitor-panels',
        title: _('Show Taskbar on All Monitors'),
        subtitle: _('Choose what the taskbar shows on secondary monitors'),
    }, connectSettings);
    behaviorGroup.add(multiMonitorPanelsSwitch);
    const secondaryLabels = {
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
    for (const item of SECONDARY_PANEL_ITEMS) {
        multiMonitorPanelsSwitch.add_row(createSwitchRow(settings, {
            key: item.key,
            inverted: true,
            ...secondaryLabels[item.id],
        }));
    }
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
