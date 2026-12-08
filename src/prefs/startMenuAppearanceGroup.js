// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';
import {createSwitchRow, addToggleChoiceRow} from './preferencesWidgets.js';

export function addStartMenuAppearanceGroup({settings, connectSettings, menuAppearanceSubpage,
    menuEnabled, onMenuChanged, blurMyShellPanelBlurEnabled, blurMyShellPopupBlurEnabled}) {
    const followPanelThemeSwitch = createSwitchRow(settings, {
        key: 'start-menu-follow-panel-theme',
        title: _('Follow Taskbar/Dock Theme'),
        subtitle: _('Use the taskbar or Dock’s effective light or dark appearance'),
    });
    const startMenuAppearanceGroup = menuAppearanceSubpage.addGroup({
        title: _('Start Menu Appearance'),
        description: _('Configure the Start Menu theme and transparency'),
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

    const followPanelTransparencySubtitle = _(
        'Use the taskbar’s configured transparency level'
    );
    const panelBlurStartMenuTransparencySubtitle = _(
        'Disable Blur My Shell panel blur to use this option'
    );
    const popupBlurStartMenuTransparencySubtitle = _(
        'Disable Blur My Shell popup blur to use this option'
    );
    const panelAndPopupBlurStartMenuTransparencySubtitle = _(
        'Disable Blur My Shell panel and popup blur to use this option'
    );
    const followPanelTransparencySwitch = createSwitchRow(settings, {
        key: 'start-menu-follow-panel-transparency',
        title: _('Follow Taskbar Transparency'),
        subtitle: followPanelTransparencySubtitle,
    });
    startMenuAppearanceGroup.add(followPanelTransparencySwitch);
    // The Menus and Popups style replaces the transparency for the scheme it
    // styles. The scheme of a menu that follows the taskbar or GNOME Shell is
    // not known here, so with one scheme styled such a menu may or may not be
    // styled.
    const startMenuSchemeKnown = () =>
        !settings.get_boolean('start-menu-follow-panel-theme') &&
        settings.get_string('start-menu-theme') !== 'shell';
    const menusAndPopupsStyleApplies = () => {
        const dark = settings.get_boolean('popup-dark-style-enabled');
        const light = settings.get_boolean('popup-light-style-enabled');
        if (dark && light)
            return true;
        if (!startMenuSchemeKnown())
            return false;

        const theme = settings.get_string('start-menu-theme');
        return (theme === 'dark' && dark) || (theme === 'light' && light);
    };
    const menusAndPopupsStyleMayApply = () =>
        settings.get_boolean('popup-dark-style-enabled') !==
            settings.get_boolean('popup-light-style-enabled') &&
        !startMenuSchemeKnown();
    const updateStartMenuTransparencyRow = () => {
        const panelBlur = blurMyShellPanelBlurEnabled();
        const popupBlur = blurMyShellPopupBlurEnabled();
        const blocked = panelBlur || popupBlur;
        const overridden = settings.get_boolean('start-menu-style-override');
        const globallyStyled = !overridden && menusAndPopupsStyleApplies();
        const maybeGloballyStyled = !overridden && !globallyStyled &&
            menusAndPopupsStyleMayApply();
        const windowsXpThemeEnabled = settings.get_boolean(
            'windows-xp-theme-enabled'
        );
        followPanelTransparencySwitch.sensitive =
            menuEnabled() && !blocked && !overridden && !globallyStyled &&
            !windowsXpThemeEnabled;
        if (overridden && !blocked) {
            followPanelTransparencySwitch.subtitle = _(
                'Overridden by the Start menu style in the Start button options'
            );
        } else if (globallyStyled && !blocked) {
            followPanelTransparencySwitch.subtitle = _(
                'Overridden by the Menus and Popups style on the Appearance page'
            );
        } else if (maybeGloballyStyled && !blocked) {
            followPanelTransparencySwitch.subtitle = _(
                'Has no effect while the Menus and Popups style on the Appearance page styles the Start menu'
            );
        } else if (!blocked) {
            followPanelTransparencySwitch.subtitle =
                followPanelTransparencySubtitle;
        } else if (panelBlur && popupBlur) {
            followPanelTransparencySwitch.subtitle =
                panelAndPopupBlurStartMenuTransparencySubtitle;
        } else if (panelBlur) {
            followPanelTransparencySwitch.subtitle =
                panelBlurStartMenuTransparencySubtitle;
        } else {
            followPanelTransparencySwitch.subtitle =
                popupBlurStartMenuTransparencySubtitle;
        }
    };
    onMenuChanged(updateStartMenuTransparencyRow);
    for (const key of [
        'windows-xp-theme-enabled',
        'start-menu-style-override',
        'popup-dark-style-enabled',
        'popup-light-style-enabled',
        'start-menu-theme',
        'start-menu-follow-panel-theme',
    ]) {
        connectSettings(
            settings,
            `changed::${key}`,
            updateStartMenuTransparencyRow
        );
    }
    updateStartMenuTransparencyRow();

    return updateStartMenuTransparencyRow;
}
