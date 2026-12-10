// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';
import {createSwitchRow, addToggleChoiceRow} from './preferencesWidgets.js';
import {addStyleSelectorRow} from './styleSelectorRow.js';

export function addStartMenuAppearanceGroup({settings, connectSettings, menuAppearanceSubpage,
    menuEnabled, onMenuChanged}) {
    const followPanelThemeSwitch = createSwitchRow(settings, {
        key: 'start-menu-follow-panel-theme',
        title: _('Follow Taskbar/Dock Theme'),
        subtitle: _('Use the taskbar or Dock’s effective light or dark appearance'),
    });
    const startMenuAppearanceGroup = menuAppearanceSubpage.addGroup({
        title: _('Start Menu Appearance'),
        description: _('Configure the Start Menu theme and style'),
    });

    startMenuAppearanceGroup.add(followPanelThemeSwitch);

    const startMenuThemeRow = addToggleChoiceRow(
        startMenuAppearanceGroup,
        settings,
        {
            key: 'start-menu-theme',
            title: _('Start Menu Theme'),
            subtitle: _('Use a custom appearance or follow the GNOME Shell theme'),
            choices: [
                {value: 'dark', label: _('Dark')},
                {value: 'light', label: _('Light')},
                {value: 'shell', label: _('GNOME Shell')},
            ],
        },
        connectSettings
    );
    const updateStartMenuThemeRows = () => {
        followPanelThemeSwitch.sensitive = menuEnabled();
        startMenuThemeRow.sensitive = menuEnabled() &&
            !followPanelThemeSwitch.active;
    };
    onMenuChanged(updateStartMenuThemeRows);
    followPanelThemeSwitch.connect(
        'notify::active',
        updateStartMenuThemeRows
    );
    updateStartMenuThemeRows();

    const styleRow = addStyleSelectorRow(startMenuAppearanceGroup, settings, connectSettings, 'startMenu', {
        title: _('Start Menu Style'),
        subtitle: _('Also used by Spotlight'),
    });
    const updateStyleRow = () => {
        styleRow.sensitive = menuEnabled();
    };
    onMenuChanged(updateStyleRow);
    updateStyleRow();
}
