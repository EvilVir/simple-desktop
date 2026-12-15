// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {DefaultPanelWindowSettings} from '../shared/defaultPanelWindowSettings.js';
import {defaultPanelWindowsEnabled} from '../shared/panelApplicationVisibility.js';
import {createDefaultPanelIconSizeRow} from './defaultPanelIconSizing.js';
import {isDefaultPanelWithoutDock} from '../shared/panelModeProfiles.js';
import {panelApplicationAlignment} from '../shared/panelModeSettings.js';
import {axisPanelPositions} from './panelPositionChoices.js';
import {activePanelPosition} from '../shared/panelPositionUtils.js';
import {addApplicationGroupingRows} from './applicationGroupingRows.js';
import {addHighlightGroups} from './highlightSettingsGroup.js';
import {createNotificationBadgeRow, createProgressBarRow} from './iconStatusRows.js';
import {addRunningIndicatorPreview} from './runningIndicatorPreview.js';
import {addApplicationIconPreview} from './applicationIconPreview.js';
import {addApplicationInteractionGroup} from './applicationInteractionGroup.js';
import {addCardGroup, addCardSwitch, addCardSwitchExpander, addIcon, expanderRows} from './panelShapeRows.js';
import {addStyleBanner, setHiddenBy, setUnavailableReason} from './availabilityNotices.js';
import {addSliderRow} from './sliderRow.js';
import {
    MAX_ICON_SIZE,
    MIN_ICON_SIZE,
} from '../shared/panelSizing.js';
import {
    RUNNING_INDICATOR_RESERVE_SETTINGS,
    runningIndicatorFillsLength,
    runningIndicatorReserveIsPossible,
} from '../shared/runningIndicatorSettings.js';
import {addComboRow} from './preferencesWidgets.js';

// The icon rows go into the Size and Spacing cards of the Appearance page,
// the highlight groups after them. The edge padding comes from the Buttons
// style of the apps.
function addApplicationIconControls({
    appearance,
    groups,
    lockGroup,
    settings,
    connectSettings,
    panelPositions,
    positionKey = 'panel-position',
}) {
    const {size, spacing} = appearance.cards;
    const iconSizeRow = settings.isDefaultPanelWindows
        ? createDefaultPanelIconSizeRow(settings, connectSettings)
        : addSliderRow(size, settings, {
            key: 'icon-size',
            title: _('Icon Size'),
            subtitle: '',
            lower: MIN_ICON_SIZE,
            upper: MAX_ICON_SIZE,
        }, connectSettings);
    if (settings.isDefaultPanelWindows)
        size.add(iconSizeRow);
    const appAlignmentRow = addComboRow(
        size,
        settings,
        {
            key: 'app-alignment',
            getValue: () => panelApplicationAlignment(settings),
            title: _('Icon Alignment'),
            choices: panelPositions.slice(0, 2),
            choicesProvider: () => axisPanelPositions(
                settings.get_string(positionKey),
                panelPositions
            ).slice(0, 2),
            choicesChangedKeys: [positionKey, 'taskbar-dynamic', 'windows-xp-theme-enabled'],
        },
        connectSettings
    );
    const dockMinIconSizeRow = addSliderRow(
        size,
        settings,
        {
            key: 'dock-min-icon-size',
            title: _('Minimum Icon Size'),
            subtitle: '',
            lower: MIN_ICON_SIZE,
            upper: MAX_ICON_SIZE,
        },
        connectSettings
    );
    const iconSpacingRow = addSliderRow(
        spacing,
        settings,
        {
            key: 'icon-spacing',
            title: _('Icon Spacing'),
            lower: 0,
            upper: 16,
        },
        connectSettings
    );
    const rows = [iconSizeRow, appAlignmentRow, dockMinIconSizeRow, iconSpacingRow];
    groups.push(...rows);
    const syncIconCardLock = () => {
        for (const row of rows)
            lockGroup(row, settings.get_boolean('windows-xp-theme-enabled'));
    };
    connectSettings(settings, 'changed::windows-xp-theme-enabled', syncIconCardLock);
    syncIconCardLock();
    if (!settings.isDefaultPanelWindows)
        iconSizeRow.tooltip_text = _('The panel grows automatically when larger icons need more room');
    dockMinIconSizeRow.tooltip_text = _('Smallest application icon size used when space is limited');
    iconSpacingRow.tooltip_text = _('Space between application icons');
    appAlignmentRow.tooltip_text = _('Choose the application icon alignment');
    addIcon(iconSizeRow, 'zoom-in-symbolic');
    addIcon(dockMinIconSizeRow, 'zoom-out-symbolic');
    addIcon(iconSpacingRow, 'simple-taskbar-item-spacing-symbolic');
    addIcon(appAlignmentRow, 'simple-taskbar-icon-alignment-symbolic');

    addHighlightGroups({page: appearance.section('icons'), groups, settings, connectSettings, dock: positionKey === 'dock-position'});

    const syncMinimumIconSize = () => {
        const enabled = !settings.isDefaultPanelWindows &&
            !settings.get_boolean('windows-xp-theme-enabled') &&
            !isDefaultPanelWithoutDock(settings);
        setHiddenBy(dockMinIconSizeRow, 'sizing', !enabled);
        if (!enabled || settings.get_boolean('panel-profile-transition'))
            return;

        const maximum = settings.get_int('icon-size');
        dockMinIconSizeRow.get_adjustment().set_upper(maximum);
        if (settings.get_int('dock-min-icon-size') > maximum)
            settings.set_int('dock-min-icon-size', maximum);
        dockMinIconSizeRow.set_value(settings.get_int('dock-min-icon-size'));
    };
    for (const key of [
        'dock-mode',
        'windows-xp-theme-enabled',
        'default-gnome-panel',
        'icon-size',
        'panel-profile-transition',
    ]) {
        connectSettings(
            settings,
            `changed::${key}`,
            syncMinimumIconSize
        );
    }
    syncMinimumIconSize();

    return {
        iconSpacingRow,
        appAlignmentRow,
    };
}

function addIndicatorControls({
    page,
    groups,
    settings,
    connectSettings,
    previewTheme,
    dock,
}) {
    const preview = addRunningIndicatorPreview(page, settings, connectSettings, previewTheme, dock);
    const layout = addCardGroup(page, {
        title: _('Length and space'),
        description: _('Shape, position, size and offset are in the Indicators part of the style set'),
    });
    // The colors come from the running indicators of the style set.
    groups.push(preview, layout.group);

    const stretchSwitch = addCardSwitch(layout, settings, {
        key: 'running-indicator-full-length',
        title: _('Stretch Indicators'),
        tooltip: _('Run indicators the full length of the application icon'),
        iconName: 'object-flip-horizontal-symbolic',
    });
    const reserveRow = addCardSwitchExpander(layout, settings, {
        key: RUNNING_INDICATOR_RESERVE_SETTINGS.enabled,
        title: _('Reserve Space'),
        tooltip: _('Add space beside indicators for Glass and Classic effects'),
        iconName: 'simple-taskbar-side-padding-symbolic',
    }, connectSettings);
    const reserveRows = expanderRows(reserveRow);
    addCardSwitch(reserveRows, settings, {
        key: RUNNING_INDICATOR_RESERVE_SETTINGS.symmetrical,
        title: _('Symmetrical'),
        tooltip: _('Add the same reserve to the opposite side'),
        iconName: 'object-flip-horizontal-symbolic',
    });
    const reserveSizeRow = addSliderRow(reserveRows, settings, {
        key: RUNNING_INDICATOR_RESERVE_SETTINGS.size,
        title: _('Reserve Size'),
        lower: 1,
        upper: 20,
    }, connectSettings);
    reserveSizeRow.tooltip_text = _('Reserve in pixels');
    addIcon(reserveSizeRow, 'simple-taskbar-side-padding-symbolic');

    const syncIndicatorControls = () => {
        const windows10Theme = settings.get_boolean('windows-10-theme-enabled');
        const style = settings.get_string('running-indicator-style');
        stretchSwitch.visible = !windows10Theme && runningIndicatorFillsLength(style);
        reserveRow.visible = runningIndicatorReserveIsPossible(
            activePanelPosition(settings),
            settings.get_string('running-indicator-position')
        );
    };
    for (const key of [
        'windows-10-theme-enabled',
        'dock-position',
        'panel-position',
        'running-indicator-position',
        'running-indicator-style',
    ])
        connectSettings(settings, `changed::${key}`, syncIndicatorControls);
    syncIndicatorControls();
}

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

// The groups and the rows in shared cards of one section. The taskbar and the
// default panel share the Panel tab, and only one of them shows.
function addApplicationSections({
    pages,
    appearance,
    settings,
    themedSettings,
    connectSettings,
    panelPositions,
    positionKey,
    previewTheme,
    overflowTooltip,
    monitorTooltip,
}) {
    const icons = appearance.section('icons');
    const groups = [addApplicationIconPreview(icons, settings, connectSettings, positionKey, previewTheme)];
    let sectionVisible = true;
    const syncGroups = () => {
        for (const group of groups)
            setHiddenBy(group, 'section', !sectionVisible);
    };
    const lockGroup = (group, locked) => setHiddenBy(group, 'locked', locked);
    const controls = addApplicationIconControls({
        appearance,
        groups,
        lockGroup,
        settings,
        connectSettings,
        panelPositions,
        positionKey,
    });
    addApplicationInteractionGroup({
        page: pages.interaction,
        animationsPage: pages.animations,
        popups: appearance.cards.popups,
        groups,
        settings,
        connectSettings,
        previewTheme,
    });
    const status = addCardGroup(icons, {title: _('Badges and Progress')});
    status.add(createNotificationBadgeRow(settings, connectSettings));
    status.add(createProgressBarRow(settings, connectSettings));
    groups.push(status.group);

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
    addIndicatorControls({
        page: pages.indicators,
        groups,
        settings,
        themedSettings,
        connectSettings,
        previewTheme,
        dock: positionKey === 'dock-position',
    });
    const setVisible = visible => {
        sectionVisible = visible;
        syncGroups();
    };
    return {controls, isolateMonitorsSwitch, setVisible};
}

function addDockApplicationSections({pages, appearance, settings, themedSettings = settings, connectSettings, panelPositions, previewTheme}) {
    const {controls} = addApplicationSections({
        pages,
        appearance,
        settings,
        themedSettings,
        connectSettings,
        panelPositions,
        positionKey: 'dock-position',
        previewTheme,
        overflowTooltip: _(
            'Show applications that do not fit in an overflow popup instead of scrolling the Dock'
        ),
        monitorTooltip: _(
            'Show running applications only in the Dock for their monitor'
        ),
        showSecondaryPinnedRow: true,
    });
    const syncDockApplicationIcons = () => {
        setUnavailableReason(controls.appAlignmentRow,
            settings.get_boolean('dock-panel-mode') ? '' : _('Needs the Full Width shape'));
    };
    for (const key of ['dock-mode', 'dock-panel-mode'])
        connectSettings(settings, `changed::${key}`, syncDockApplicationIcons);
    syncDockApplicationIcons();
}

function addDefaultPanelApplicationSections({pages, appearance, settings, themedSettings = settings, connectSettings, panelPositions, previewTheme}) {
    const windowSettings = new DefaultPanelWindowSettings(settings);
    const {isolateMonitorsSwitch, setVisible} = addApplicationSections({
        pages,
        appearance,
        settings: windowSettings,
        themedSettings,
        connectSettings,
        panelPositions,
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

// Each section edits the values of the theme of its surface. The default
// panel shows its running windows in the taskbar theme.
export function addApplicationIconsGroup({
    appPages,
    appearance,
    previewThemes,
    settings,
    themedSettings,
    defaultPanelThemedSettings,
    dockThemedSettings,
    connectSettings,
    panelPositions,
}) {
    const panelPages = appPages.panel;
    const {
        controls,
        isolateMonitorsSwitch,
        setVisible,
    } = addApplicationSections({
        pages: panelPages,
        appearance: appearance.panel,
        settings,
        themedSettings,
        connectSettings,
        panelPositions,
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
        appearance: appearance.panel,
        settings,
        themedSettings: defaultPanelThemedSettings,
        connectSettings,
        panelPositions,
        previewTheme: previewThemes.panel,
    });
    addStyleBanner(appearance.panel.page, settings, connectSettings, {windows10: true});
    addStyleBanner(panelPages.grouping.page, settings, connectSettings, {windowsXp: true});
    addStyleBanner(panelPages.indicators.page, settings, connectSettings, {windows10: true});
    addStyleBanner(panelPages.animations.page, settings, connectSettings, {windowsXp: true});
    addDockApplicationSections({
        pages: appPages.dock,
        appearance: appearance.dock,
        settings,
        themedSettings: dockThemedSettings,
        connectSettings,
        panelPositions,
        previewTheme: previewThemes.dock,
    });

    return {
        iconSpacingRow: controls.iconSpacingRow,
        appAlignmentRow: controls.appAlignmentRow,
        isolateMonitorsSwitch,
    };
}
