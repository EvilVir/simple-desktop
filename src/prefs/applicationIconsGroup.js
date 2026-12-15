// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {DefaultPanelWindowSettings} from '../shared/defaultPanelWindowSettings.js';
import {defaultPanelWindowsEnabled} from '../shared/panelApplicationVisibility.js';
import {addApplicationGroupingRows} from './applicationGroupingRows.js';
import {addApplicationInteractionGroup} from './applicationInteractionGroup.js';
import {addCardGroup, addCardSwitch, addCardSwitchExpander, addIcon, expanderRows} from './panelShapeRows.js';
import {addStyleBanner, setHiddenBy, setUnavailableReason} from './availabilityNotices.js';
import {addComboRow} from './preferencesWidgets.js';

function addOverflowAndIsolationControls({
    page,
    groups,
    settings,
    connectSettings,
    overflowTooltip,
    flyoutLabel,
    monitorTooltip,
}) {
    const card = addCardGroup(page, {title: _('Overflow and Isolation')});
    groups.push(card.group);
    const overflow = addCardSwitchExpander(card, settings, {
        key: 'application-overflow-enabled',
        title: _('Enable Application Overflow'),
        tooltip: overflowTooltip,
        iconName: 'view-more-horizontal-symbolic',
    }, connectSettings);
    const style = addComboRow(expanderRows(overflow), settings, {
        key: 'application-overflow-style',
        title: _('Overflow Style'),
        choices: [
            {value: 'taskbar', label: flyoutLabel},
            {value: 'list', label: _('Application List')},
        ],
    }, connectSettings);
    addIcon(style, 'view-grid-symbolic');
    const syncOverflow = () => {
        overflow.visible = !settings.get_boolean('windows-xp-theme-enabled');
    };
    connectSettings(settings, 'changed::windows-xp-theme-enabled', syncOverflow);
    syncOverflow();

    addCardSwitch(card, settings, {
        key: 'isolate-workspaces',
        title: _('Isolate Workspaces'),
        tooltip: _('Show running applications from the current workspace only'),
        iconName: 'preferences-desktop-multitasking-symbolic',
    });
    return addCardSwitch(card, settings, {
        key: 'isolate-monitors',
        title: _('Isolate Monitors'),
        tooltip: monitorTooltip,
        iconName: 'preferences-desktop-display-symbolic',
    });
}

// The groups of one section. The taskbar and the default panel share the
// Panel tab, and only one of them shows.
function addApplicationSections({
    pages,
    settings,
    connectSettings,
    positionKey,
    previewTheme,
    overflowTooltip,
    monitorTooltip,
}) {
    const groups = [];
    let sectionVisible = true;
    const syncGroups = () => {
        for (const group of groups)
            setHiddenBy(group, 'section', !sectionVisible);
    };
    addApplicationInteractionGroup({
        page: pages.interaction,
        animationsPage: pages.animations,
        groups,
        settings,
        connectSettings,
        previewTheme,
    });
    addApplicationGroupingRows({page: pages.grouping, groups, settings, connectSettings, positionKey, previewTheme});
    const isolateMonitorsSwitch = addOverflowAndIsolationControls({
        page: pages.grouping,
        groups,
        settings,
        connectSettings,
        overflowTooltip,
        flyoutLabel: positionKey === 'dock-position' ? _('Dock Flyout')
            : settings.isDefaultPanelWindows ? _('Panel Flyout') : _('Taskbar Flyout'),
        monitorTooltip,
    });
    const setVisible = visible => {
        sectionVisible = visible;
        syncGroups();
    };
    return {isolateMonitorsSwitch, setVisible};
}

function addDockApplicationSections({pages, settings, connectSettings, previewTheme}) {
    addApplicationSections({
        pages,
        settings,
        connectSettings,
        positionKey: 'dock-position',
        previewTheme,
        overflowTooltip: _(
            'Show applications that do not fit in an overflow popup instead of scrolling the Dock'
        ),
        monitorTooltip: _(
            'Show running applications only in the Dock for their monitor'
        ),
    });
}

function addDefaultPanelApplicationSections({pages, settings, connectSettings, previewTheme}) {
    const windowSettings = new DefaultPanelWindowSettings(settings);
    const {isolateMonitorsSwitch, setVisible} = addApplicationSections({
        pages,
        settings: windowSettings,
        connectSettings,
        positionKey: 'panel-position',
        previewTheme,
        overflowTooltip: _('Show windows that do not fit in an overflow popup instead of scrolling the panel'),
        monitorTooltip: _('Show running windows only on the panel for their monitor'),
    });
    const syncMonitorIsolation = () => {
        setUnavailableReason(isolateMonitorsSwitch,
            settings.get_boolean('multi-monitor-panels') ? '' : _('Needs Show Panel on All Monitors'));
    };
    connectSettings(settings, 'changed::multi-monitor-panels', syncMonitorIsolation);
    syncMonitorIsolation();
    const syncVisibility = () => {
        setVisible(defaultPanelWindowsEnabled(settings));
    };
    for (const key of ['default-gnome-panel', 'default-panel-show-running-windows', 'panel-position'])
        connectSettings(settings, `changed::${key}`, syncVisibility);
    syncVisibility();
}

// The sections of the Apps pages. The look of the application buttons is in
// the options of their styles.
export function addApplicationIconsGroup({
    appPages,
    previewThemes,
    settings,
    connectSettings,
}) {
    const panelPages = appPages.panel;
    const {isolateMonitorsSwitch, setVisible} = addApplicationSections({
        pages: panelPages,
        settings,
        connectSettings,
        positionKey: 'panel-position',
        previewTheme: previewThemes.panel,
        overflowTooltip: _(
            'Show applications that do not fit in an overflow popup instead of scrolling the taskbar'
        ),
        monitorTooltip: _(
            'Show running applications only on the taskbar for their monitor'
        ),
    });
    const syncTaskbarApplicationIcons = () => {
        setVisible(!settings.get_boolean('default-gnome-panel'));
    };
    for (const key of ['default-gnome-panel', 'dock-mode'])
        connectSettings(settings, `changed::${key}`, syncTaskbarApplicationIcons);
    syncTaskbarApplicationIcons();
    addDefaultPanelApplicationSections({
        pages: panelPages,
        settings,
        connectSettings,
        previewTheme: previewThemes.panel,
    });
    addStyleBanner(panelPages.grouping.page, settings, connectSettings, {windowsXp: true});
    addStyleBanner(panelPages.animations.page, settings, connectSettings, {windowsXp: true});
    addDockApplicationSections({
        pages: appPages.dock,
        settings,
        connectSettings,
        previewTheme: previewThemes.dock,
    });

    return {isolateMonitorsSwitch};
}
