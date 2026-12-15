// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';
import {START_BUTTON_LOCATION_KEY, usesPanelName} from '../shared/panelModeSettings.js';
import {startButtonInDock} from '../shared/startButtonLocation.js';
import {watchPanelLabels} from './panelLabels.js';
import {addCardSwitch, addIcon} from './panelShapeRows.js';
import {addToggleChoiceRow} from './preferencesWidgets.js';
import {setUnavailableReason} from './availabilityNotices.js';

export function addStartMenuAppearanceRows({settings, connectSettings, card,
    blurMyShellPanelBlurEnabled, blurMyShellPopupBlurEnabled}) {
    const followPanelThemeSwitch = addCardSwitch(card, settings, {
        key: 'start-menu-follow-panel-theme',
        title: _('Match Taskbar Theme'),
        tooltip: '',
        iconName: 'preferences-color-symbolic',
    });

    const startMenuThemeRow = addToggleChoiceRow(card, settings, {
        key: 'start-menu-theme',
        title: _('Start Menu Theme'),
        choices: [
            {value: 'dark', label: _('Dark')},
            {value: 'light', label: _('Light')},
            {value: 'shell', label: _('GNOME Shell')},
        ],
    }, connectSettings);
    startMenuThemeRow.tooltip_text = _('Use a custom appearance or follow the GNOME Shell theme');
    addIcon(startMenuThemeRow, 'weather-clear-night-symbolic');
    const updateStartMenuThemeRow = () => {
        startMenuThemeRow.visible = !followPanelThemeSwitch.active;
    };
    followPanelThemeSwitch.connect('notify::active', updateStartMenuThemeRow);
    updateStartMenuThemeRow();

    const followPanelTransparencySwitch = addCardSwitch(card, settings, {
        key: 'start-menu-follow-panel-transparency',
        title: _('Match Taskbar Transparency'),
        tooltip: '',
        iconName: 'simple-taskbar-transparency-symbolic',
    });
    const barLabels = [
        [followPanelThemeSwitch, 'title',
            [_('Match Taskbar Theme'), _('Match Panel Theme'), _('Match Dock Theme')]],
        [followPanelThemeSwitch, 'tooltip_text', [
            _('Use the taskbar’s effective light or dark appearance'),
            _('Use the panel’s effective light or dark appearance'),
            _('Use the Dock’s effective light or dark appearance'),
        ]],
        [followPanelTransparencySwitch, 'title',
            [_('Match Taskbar Transparency'), _('Match Panel Transparency'), _('Match Dock Transparency')]],
        [followPanelTransparencySwitch, 'tooltip_text', [
            _('Use the taskbar’s configured transparency level'),
            _('Use the panel’s configured transparency level'),
            _('Use the Dock’s configured transparency level'),
        ]],
    ];
    const updateStartMenuTransparencyRow = () => {
        followPanelTransparencySwitch.visible = !settings.get_boolean('windows-xp-theme-enabled');
        const bar = startButtonInDock(settings) ? 2 : Number(usesPanelName(settings));
        for (const [widget, property, labels] of barLabels)
            widget[property] = labels[bar];
        const {reason, note} = startMenuTransparencyAvailability(settings, {
            blurMyShellPanelBlurEnabled, blurMyShellPopupBlurEnabled,
        });
        setUnavailableReason(followPanelTransparencySwitch, reason);
        if (note)
            followPanelTransparencySwitch.subtitle = note;
    };
    connectSettings(settings, `changed::${START_BUTTON_LOCATION_KEY}`, updateStartMenuTransparencyRow);
    watchPanelLabels(settings, connectSettings, updateStartMenuTransparencyRow);
    for (const key of START_MENU_TRANSPARENCY_KEYS)
        connectSettings(settings, `changed::${key}`, updateStartMenuTransparencyRow);

    return updateStartMenuTransparencyRow;
}

export const START_MENU_TRANSPARENCY_KEYS = [
    'start-menu-style-override',
    'popup-dark-style-enabled',
    'popup-light-style-enabled',
    'start-menu-theme',
    'start-menu-follow-panel-theme',
];

// The scheme is known when the menu uses its own light or dark theme.
export function startMenuTransparencyAvailability(settings, blurMyShell) {
    const panelBlur = blurMyShell.blurMyShellPanelBlurEnabled();
    const popupBlur = blurMyShell.blurMyShellPopupBlurEnabled();
    const dark = settings.get_boolean('popup-dark-style-enabled');
    const light = settings.get_boolean('popup-light-style-enabled');
    const theme = settings.get_string('start-menu-theme');
    const known = !settings.get_boolean('start-menu-follow-panel-theme') && theme !== 'shell';
    let reason = '';
    if (panelBlur && popupBlur)
        reason = _('Disable Blur My Shell panel and popup blur to use this option');
    else if (panelBlur)
        reason = _('Disable Blur My Shell panel blur to use this option');
    else if (popupBlur)
        reason = _('Disable Blur My Shell popup blur to use this option');
    else if (settings.get_boolean('start-menu-style-override'))
        reason = _('Overridden by the Start Menu and Spotlight Style');
    else if (dark && light || known && (theme === 'dark' ? dark : light))
        reason = _('Overridden by the Other Menus and Popups style');

    const note = !reason && dark !== light && !known
        ? _('Has no effect while the Other Menus and Popups style styles the Start menu') : '';
    return {reason, note};
}
