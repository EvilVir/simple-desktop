// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {BAR_RADIUS_KEY, radiusKeysOf} from '../shared/cornerRadius.js';
import {PANEL_BUTTON_PADDING_KEYS, START_BUTTON_LOCATION_KEY} from '../shared/panelModeSettings.js';
import {APP_BUTTON_PADDING_KEY, BAR_MARGIN_KEY} from '../shared/stylePadding.js';
import {connectChangesOnce} from '../shared/settingsUtils.js';
import {withThemedSiblings} from '../shared/themedKeys.js';
import {TOUCHED_PANEL_LOOK_KEYS} from '../shared/panelTouchedKeys.js';
import {BAR_EFFECT_KEYS, BAR_TOUCHED_EFFECT_KEYS} from '../shared/styleEffects.js';
import {SURFACE_EFFECT_KEYS} from '../shared/surfaceEffectPlaces.js';

const PANEL_LAYOUT_KEYS = [
    'start-button-position',
    'start-button-follow-app-alignment',
    'default-panel-start-button-position',
    'default-panel-start-button-follow-app-alignment',
    'windows-start-menu-enabled',
    'gnome-start-button-visible',
    START_BUTTON_LOCATION_KEY,
    'system-menu-visible',
    'clock-visible',
    'hide-pinned-taskbar-apps',
    'hide-unpinned-taskbar-apps',
    'activities-button-position',
    'clock-position',
    'system-menu-position',
    'folder-menu-enabled',
    'folder-menu-position',
    'focused-app-visible',
    'focused-app-position',
    'panel-item-order',
];

const PANEL_BACKGROUND_KEYS = withThemedSiblings([
    'transparency-enabled',
    'transparency-level',
    'transparency-on-unmaximized',
    'transparency-dynamic-behavior',
    'transparency-dynamic-distance',
    'transparency-dynamic-level',
    'transparency-dynamic-animation-time',
    'native-blur-enabled',
    'native-blur-mode',
    'native-blur-radius',
    'native-blur-opacity',
    'custom-panel-color-enabled',
    'custom-panel-color',
    'custom-panel-gradient-enabled',
    'custom-panel-gradient-color',
    'custom-panel-gradient-direction',
    'custom-panel-gradient-angle',
    'custom-panel-gradient-midpoint',
]);

const BAR_APPEARANCE_KEYS = [BAR_MARGIN_KEY, ...Object.values(BAR_EFFECT_KEYS), ...Object.values(BAR_TOUCHED_EFFECT_KEYS),
    SURFACE_EFFECT_KEYS.taskbar, SURFACE_EFFECT_KEYS.taskbarTouched];

const PANEL_BORDER_KEYS = [
    'panel-border-enabled',
    'panel-border-light-enabled',
    'panel-border-color',
    'panel-border-transparency',
    'panel-border-light-color',
    'panel-border-light-transparency',
    'panel-border-width',
];

const PANEL_THEME_KEYS = [
    'panel-theme-follow-system',
    'panel-theme',
];

export function connectPanelAppearanceSignals({
    settings,
    owner,
    cornerRadiusKey,
    onBackgroundChanged,
    onBorderChanged = onBackgroundChanged,
    onThemeChanged = onBackgroundChanged,
}) {
    // One reaction for each change event, however many of its keys it
    // changes (a set applied at once changes them all).
    const reactions = new Map();
    for (const [keys, reaction] of [
        [[...PANEL_BACKGROUND_KEYS, ...BAR_APPEARANCE_KEYS, cornerRadiusKey, ...radiusKeysOf(BAR_RADIUS_KEY)],
            onBackgroundChanged],
        [PANEL_BORDER_KEYS, onBorderChanged],
        [PANEL_THEME_KEYS, onThemeChanged],
        [TOUCHED_PANEL_LOOK_KEYS, onBackgroundChanged],
    ])
        reactions.set(reaction, [...reactions.get(reaction) ?? [], ...keys]);
    for (const [reaction, keys] of reactions)
        connectChangesOnce(settings, keys, () => reaction(), owner);
}

export function connectPanelSizingSignals({
    settings,
    owner,
    core,
    isDock = false,
    correctSetting = () => false,
    applyAppearance,
    applyPanelHeight,
    syncPanelHeight,
    updateWidth,
    afterPanelHeight = () => {},
}) {
    const resetForDefaultPanel = () => {
        if (settings.get_boolean('default-gnome-panel'))
            core.iconSizer.reset();
    };
    const syncIconMetrics = () => {
        resetForDefaultPanel();
        applyAppearance();
        syncPanelHeight();
        updateWidth();
    };
    const reactions = {
        'icon-spacing': syncIconMetrics,
        'icon-edge-padding': syncIconMetrics,
        'panel-height': () => {
            applyPanelHeight();
            resetForDefaultPanel();
            afterPanelHeight();
        },
    };
    if (!isDock) {
        reactions['icon-size'] = () => {
            core.iconSizer.syncMaximum();
            updateWidth();
        };
    }
    for (const [key, reaction] of Object.entries(reactions)) {
        settings.connectObject(`changed::${key}`, () => {
            if (!correctSetting(key))
                reaction();
        }, owner);
    }

    // The style padding fits inside the thickness; nothing corrects it.
    const uncorrectedReactions = {
        'show-location-separator': updateWidth,
        [APP_BUTTON_PADDING_KEY]: syncIconMetrics,
    };
    if (!isDock) {
        uncorrectedReactions['dock-min-icon-size'] = updateWidth;
        uncorrectedReactions['panel-height-follow-icon-size'] = () => {
            applyPanelHeight();
            afterPanelHeight();
        };
        uncorrectedReactions['taskbar-highlight-edge-gap'] = syncPanelHeight;
    }
    for (const [key, reaction] of Object.entries(uncorrectedReactions))
        settings.connectObject(`changed::${key}`, () => reaction(), owner);
}

export function connectPanelSettingsSignals({
    settings,
    owner,
    core,
    boxes,
    extraLayoutKeys,
    applyLayout,
    updateWidth,
    queueWidth,
    syncQuickSettings,
    onButtonPaddingChanged = null,
    onAppAlignmentChanged,
    syncActivitiesVisibility,
    syncVerticalItems,
}) {
    for (const box of boxes)
        box.connectObject('notify::width', queueWidth, 'notify::height', queueWidth, owner);
    core.taskbarController.actor.connectObject('child-added', updateWidth, 'child-removed', updateWidth, owner);
    settings.connectObject('changed::hide-app-labels', updateWidth, owner);
    if (onButtonPaddingChanged) {
        connectChangesOnce(settings, PANEL_BUTTON_PADDING_KEYS, () => {
            onButtonPaddingChanged();
            updateWidth();
        }, owner);
    }
    settings.connectObject(
        'changed::quick-settings-icon-spacing', syncQuickSettings,
        'changed::windows-xp-theme-enabled', syncQuickSettings,
        owner
    );
    settings.connectObject('changed::app-alignment', () => {
        onAppAlignmentChanged();
        applyLayout();
    }, owner);
    connectChangesOnce(settings, [...PANEL_LAYOUT_KEYS, ...extraLayoutKeys], () => applyLayout(), owner);
    settings.connectObject('changed::activities-button-visible', () => {
        syncActivitiesVisibility();
        updateWidth();
    }, owner);
    settings.connectObject('changed::start-button-padding', () => {
        core.startButtonController.applyAppearance(core.iconSizer.iconSize, settings.get_int('start-button-padding'));
        syncVerticalItems();
        updateWidth();
    }, owner);
}
