// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {createSwitchRow} from './preferencesWidgets.js';
import {
    addThemeCards,
    addTransparencyRows,
} from './panelPreferenceRows.js';
import {
    MAX_PANEL_HEIGHT,
    MIN_PANEL_HEIGHT,
} from '../shared/panelSizing.js';
import {
    bindThicknessLowerBound,
    createPanelThicknessSizing,
} from './panelThicknessSizing.js';
import {
    setDockPosition,
    setPanelPosition,
} from '../shared/panelModeProfiles.js';
import {alternativePanelPosition} from '../shared/panelPositionUtils.js';
import {addSliderRow} from './sliderRow.js';
import {setUnavailableReason} from './availabilityNotices.js';
import {addBarAxisIcon, addBarLayoutRows, addBarPreview, addCardGroup, addIcon, addShapeSizeRows} from './panelShapeRows.js';

const DOCK_PANEL_HEIGHT_KEY = 'dock-panel-height';
const DOCK_PANEL_HEIGHT_FOLLOW_KEY = 'dock-panel-height-follow-icon-size';

function syncDockPlacementConflicts(settings, connectSettings, createSettings) {
    const syncPanelPositionConflict = () => {
        if (!settings.get_boolean('dock-mode'))
            return;

        const panelPosition = settings.get_string('panel-position');
        if (settings.get_string('dock-position') !== panelPosition)
            return;

        setDockPosition(
            settings,
            alternativePanelPosition(panelPosition)
        );
    };
    const syncDockPositionConflict = () => {
        if (!settings.get_boolean('dock-mode'))
            return;

        const dockPosition = settings.get_string('dock-position');
        if (settings.get_string('panel-position') !== dockPosition)
            return;

        const panelSettings = createSettings();
        panelSettings.delay();
        setPanelPosition(
            panelSettings,
            alternativePanelPosition(dockPosition)
        );
        panelSettings.apply();
    };
    syncPanelPositionConflict();
    connectSettings(settings, 'changed::panel-position', syncPanelPositionConflict);
    connectSettings(settings, 'changed::dock-mode', syncPanelPositionConflict);
    connectSettings(settings, 'changed::dock-position', syncDockPositionConflict);
}

export function addDockAppearanceGroup({
    sizePage,
    appearancePage,
    settings,
    connectSettings,
    createSettings,
    dockBlurAvailable,
    dockBlurActive,
    previewTheme,
}) {
    syncDockPlacementConflicts(settings, connectSettings, createSettings);
    const barLayout = addBarLayoutRows(sizePage, settings, connectSettings, {
        dock: true,
        previewTheme,
        setPosition: position => setDockPosition(settings, position),
    });

    const dockAvailable = () => settings.get_boolean('dock-mode') &&
        !settings.get_boolean('windows-xp-theme-enabled');

    const {
        followSwitch: dockPanelHeightFollowSwitch,
        followsIcons: dockPanelHeightFollowsIcons,
    } = createPanelThicknessSizing(settings, connectSettings, {
        heightKey: DOCK_PANEL_HEIGHT_KEY,
        followKey: DOCK_PANEL_HEIGHT_FOLLOW_KEY,
        followSubtitle: '',
        isActive: () => settings.get_boolean('dock-mode'),
    });
    const sizeCard = appearancePage.cards.size;
    const dockPanelHeightRow = addSliderRow(
        sizeCard,
        settings,
        {
            key: DOCK_PANEL_HEIGHT_KEY,
            title: _('Thickness'),
            subtitle: '',
            lower: MIN_PANEL_HEIGHT,
            upper: MAX_PANEL_HEIGHT,
            curve: 2,
        },
        connectSettings
    );
    bindThicknessLowerBound(settings, connectSettings, dockPanelHeightRow);
    addBarAxisIcon(dockPanelHeightRow, settings, connectSettings, 'dock-position', ['object-flip-vertical-symbolic', 'object-flip-horizontal-symbolic']);
    dockPanelHeightRow.tooltip_text = _('Oversized icons shrink automatically when the Dock is made thinner');
    dockPanelHeightFollowSwitch.tooltip_text = _('Keep the Dock only as thick as its icons need');
    sizeCard.add(addIcon(dockPanelHeightFollowSwitch, 'zoom-fit-best-symbolic'));
    const maximizedGroup = addShapeSizeRows(sizePage, barLayout.size, settings, connectSettings, {dock: true});

    const dockBlurSubtitles = {
        panel: {
            blur: _('Apply Blur My Shell panel blur to the Dock'),
            blocked: _('Disable Blur My Shell panel blur to use this option'),
        },
        dock: {
            blur: _('Apply Blur My Shell dock blur to the Dock'),
            blocked: _('Disable Blur My Shell dock blur to use this option'),
        },
        none: {
            blur: _('This Blur My Shell version cannot blur the Dock'),
            blocked: '',
        },
    };
    const dockBlurMode = () => settings.get_string('blur-my-shell-dock-mode');
    addBarPreview(appearancePage.section('preview'), settings, connectSettings, {dock: true, previewTheme});
    const themeGroup = addThemeCards(appearancePage.section('theme'), settings, connectSettings, {
        keyPrefix: 'dock-',
        tooltip: _('System matches the active GNOME Shell theme'),
    });
    const transparencyCard = addCardGroup(appearancePage.section('transparency'), {title: _('Transparency and Blur')});

    const dockPanelBlurSwitch = createSwitchRow(settings, {
        key: 'dock-panel-blur-enabled',
        title: _('Blur Dock with Blur My Shell'),
    });
    const transparency = addTransparencyRows(transparencyCard, settings, connectSettings, {
        keyPrefix: 'dock-',
        switchTooltip: _('Use the Window touching look of the style while a window touches the Dock'),
        addAfterSwitch: () => transparencyCard.add(addIcon(dockPanelBlurSwitch, 'weather-fog-symbolic')),
    });

    // The blur of a Dock style replaces the Blur My Shell blur.
    const nativeBlur = () => settings.get_boolean('dock-native-blur-enabled');
    const syncTransparencyControls = () => {
        const blocked = dockBlurActive() && !nativeBlur();
        const available = dockAvailable();
        const {blur: blurSubtitle, blocked: blockedText} = dockBlurSubtitles[dockBlurMode()];
        const blurAvailable = dockBlurAvailable();
        setUnavailableReason(dockPanelBlurSwitch, blurAvailable ? '' : blurSubtitle);
        dockPanelBlurSwitch.sensitive &&= available && !nativeBlur();
        dockPanelBlurSwitch.tooltip_text = blurAvailable ? blurSubtitle : null;
        transparency.sync(available, blocked, blockedText);
    };
    const groups = [...barLayout.groups, maximizedGroup, themeGroup, sizeCard.group, transparencyCard.group];
    const syncAvailability = () => {
        const available = dockAvailable();
        for (const availableGroup of groups)
            availableGroup.sensitive = available;
        const fullWidthDock = settings.get_boolean('dock-panel-mode');
        dockPanelHeightFollowSwitch.visible = fullWidthDock;
        dockPanelHeightRow.visible = fullWidthDock;
        setUnavailableReason(dockPanelHeightRow, dockPanelHeightFollowsIcons() ? _('Set by Match Thickness to Icon Size') : '');
        syncTransparencyControls();
    };

    for (const key of [
        'dock-mode',
        'dock-panel-mode',
        DOCK_PANEL_HEIGHT_FOLLOW_KEY,
        'windows-xp-theme-enabled',
    ]) {
        connectSettings(settings, `changed::${key}`, syncAvailability);
    }
    for (const key of [
        'dock-panel-blur-enabled',
        'dock-native-blur-enabled',
        'blur-my-shell-dock-mode',
    ]) {
        connectSettings(settings, `changed::${key}`, syncTransparencyControls);
    }
    syncAvailability();

    return {
        syncTransparency: syncTransparencyControls,
    };
}
