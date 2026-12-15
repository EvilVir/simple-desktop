// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {
    MAX_PANEL_HEIGHT,
    MIN_PANEL_HEIGHT,
    standardMinimumPanelHeight,
} from '../shared/panelSizing.js';
import {
    applyWindowsXpThemeSettings,
    WINDOWS_XP_ICON_SPACING,
} from '../shared/windowsXpTheme.js';
import {setPanelPosition} from '../shared/panelModeProfiles.js';
import {dynamicTaskbarEnabled} from '../shared/panelModeSettings.js';
import {
    addThemeCards,
    addTransparencyRows,
} from './panelPreferenceRows.js';
import {addThemeResetRow} from './preferencesDialogs.js';
import {createPanelThicknessSizing} from './panelThicknessSizing.js';
import {setHiddenBy, setUnavailableReason} from './availabilityNotices.js';
import {addSliderRow} from './sliderRow.js';
import {bindPanelLabels} from './panelLabels.js';
import {addBarAxisIcon, addBarLayoutRows, addBarPreview, addCardGroup, addIcon, addShapeSizeRows} from './panelShapeRows.js';

const PANEL_HEIGHT_FOLLOW_KEY = 'panel-height-follow-icon-size';

export function addPanelAppearancePage({
    sizePage,
    appearancePage,
    settings,
    themedSettings,
    dockThemedSettings,
    connectSettings,
    createSettings,
    blurMyShellPanelBlurEnabled,
    previewTheme,
}) {
    const sizeCard = appearancePage.cards.size;
    const barLayout = addBarLayoutRows(sizePage, settings, connectSettings, {
        dock: false,
        previewTheme,
        setPosition: position => {
            const positionSettings = createSettings();
            positionSettings.delay();
            setPanelPosition(positionSettings, position);
            positionSettings.apply();
        },
    });

    const {
        followSwitch: panelHeightFollowSwitch,
        followsIcons: panelHeightFollowsIcons,
    } = createPanelThicknessSizing(settings, connectSettings, {
        heightKey: 'panel-height',
        followKey: PANEL_HEIGHT_FOLLOW_KEY,
        followSubtitle: '',
        isActive: () => !settings.get_boolean('default-gnome-panel') &&
            !settings.get_boolean('windows-xp-theme-enabled') &&
            !dynamicTaskbarEnabled(settings),
    });

    const panelHeightRow = addSliderRow(
        sizeCard,
        settings,
        {
            key: 'panel-height',
            title: _('Thickness'),
            subtitle: '',
            lower: MIN_PANEL_HEIGHT,
            upper: MAX_PANEL_HEIGHT,
            curve: 2,
        },
        connectSettings
    );
    bindPanelLabels(settings, connectSettings, [
        [panelHeightRow, 'tooltip_text', [
            _('Oversized icons shrink automatically when the taskbar is reduced'),
            _('Oversized icons shrink automatically when the panel is reduced'),
        ]],
        [panelHeightFollowSwitch, 'tooltip_text', [
            _('Keep the taskbar only as thick as its icons need'),
            _('Keep the panel only as thick as its icons need'),
        ]],
    ]);
    addBarAxisIcon(panelHeightRow, settings, connectSettings, 'panel-position', ['object-flip-vertical-symbolic', 'object-flip-horizontal-symbolic']);
    sizeCard.add(addIcon(panelHeightFollowSwitch, 'zoom-fit-best-symbolic'));
    addShapeSizeRows(sizePage, barLayout.size, settings, connectSettings, {
        dock: false,
        highlightAvailable: () => !settings.get_boolean('default-gnome-panel'),
    });
    // The icon rows come from the app sections, built after this page.
    let iconRows = null;
    const syncIconRows = () => {
        if (!iconRows)
            return;
        const {iconSpacingRow, appAlignmentRow} = iconRows;
        iconSpacingRow.get_adjustment().set_lower(
            settings.get_boolean('windows-xp-theme-enabled') ? WINDOWS_XP_ICON_SPACING : 0
        );
        const iconSpacing = settings.get_int('icon-spacing');
        if (iconSpacingRow.get_value() !== iconSpacing)
            iconSpacingRow.set_value(iconSpacing);
        setHiddenBy(appAlignmentRow, 'shape', dynamicTaskbarEnabled(settings) ||
            (settings.get_boolean('dock-mode') && !settings.get_boolean('dock-panel-mode')));
    };
    const syncWindowsXpTheme = () => {
        const enabled = settings.get_boolean(
            'windows-xp-theme-enabled'
        );
        if (enabled) {
            if (settings.get_boolean('default-gnome-panel')) {
                settings.set_boolean(
                    'default-gnome-panel',
                    false
                );
            }
            applyWindowsXpThemeSettings(settings);
        }
        panelHeightRow.get_adjustment().set_lower(
            enabled || settings.get_boolean('default-gnome-panel')
                ? MIN_PANEL_HEIGHT
                : standardMinimumPanelHeight(settings)
        );
        const defaultPanel = settings.get_boolean('default-gnome-panel');
        const dynamic = dynamicTaskbarEnabled(settings);
        panelHeightFollowSwitch.visible = !defaultPanel && !dynamic;
        panelHeightRow.visible = !dynamic;
        setUnavailableReason(panelHeightRow, panelHeightFollowsIcons() ? _('Set by Match Thickness to Icon Size') : '');
        syncIconRows();
    };
    for (const key of [
        'windows-xp-theme-enabled',
        'taskbar-dynamic',
        'dock-mode',
        'default-gnome-panel',
        'dock-panel-mode',
        'icon-size',
        'icon-spacing',
        'icon-edge-padding',
        'panel-height',
        PANEL_HEIGHT_FOLLOW_KEY,
        'panel-position',
        'panel-button-padding',
        'custom-indicator-colors-enabled',
        'activities-button-position',
        'app-alignment',
        'start-button-position',
        'use-pinned-apps-as-launchers',
    ])
        connectSettings(settings, `changed::${key}`, syncWindowsXpTheme);
    syncWindowsXpTheme();

    addBarPreview(appearancePage.section('preview'), settings, connectSettings, {dock: false, previewTheme});
    const blockedText = _('Disable Blur My Shell panel blur to use this option');
    const themeGroup = addThemeCards(appearancePage.section('theme'), settings, connectSettings, {
        keyPrefix: '',
        tooltip: _('System matches the active GNOME Shell theme, independently of application colours'),
    });
    addThemeResetRow(themeGroup, themedSettings, dockThemedSettings, connectSettings, createSettings);
    const panelBlurBlocksAppearance = () =>
        blurMyShellPanelBlurEnabled() && !settings.get_boolean('native-blur-enabled');

    const transparencyCard = addCardGroup(appearancePage.section('transparency'), {title: _('Transparency')});
    const transparency = addTransparencyRows(transparencyCard, settings, connectSettings, {
        keyPrefix: '',
        switchTooltip: [
            _('Use the Window touching look of the style while a window touches the taskbar'),
            _('Use the Window touching look of the style while a window touches the panel'),
        ],
    });
    const updatePanelTransparencyControls = () =>
        transparency.sync(true, panelBlurBlocksAppearance(), blockedText);
    connectSettings(settings, 'changed::native-blur-enabled', updatePanelTransparencyControls);

    updatePanelTransparencyControls();

    return {
        syncTransparency: updatePanelTransparencyControls,
        bindIconRows: rows => {
            iconRows = rows;
            syncIconRows();
        },
    };
}
