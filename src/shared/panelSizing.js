// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {
    NORMAL_APP_BUTTON_PLACE,
    UNSTYLED_BUTTON_SIDE_PADDING,
    appButtonAlongSides,
    appButtonPadding,
    clampPaddingPair,
} from './appButtonShape.js';
import {
    runningIndicatorBottomReserve,
    runningIndicatorLeftReserve,
    runningIndicatorRightReserve,
    runningIndicatorTopReserve,
} from './runningIndicatorSettings.js';
import {setInteger} from './settingsUtils.js';
import {
    HIGHLIGHT_LENGTH_SETTINGS,
    HIGHLIGHT_SIZE_SETTINGS,
} from './classicHighlightSettings.js';
import {panelIsVertical, positionIsVertical} from './panelPositionUtils.js';
import {dynamicTaskbarEnabled} from './panelModeSettings.js';

export const MIN_PANEL_HEIGHT = 15;
const COMPACT_PANEL_HEIGHT = 30;
const REGULAR_PANEL_HEIGHT = 49;
export const MINIMUM_HOVER_INSET = 3;
const REGULAR_HOVER_INSET = 6;
export const MAX_PANEL_HEIGHT = 350;
export const MIN_ICON_SIZE = 6;
export const MAX_ICON_SIZE = 256;
export const MIN_ICON_EDGE_PADDING = 3;
export const MAX_ICON_EDGE_PADDING = 20;
export const DEFAULT_ICON_EDGE_PADDING = 7;
export const RUNNING_INDICATOR_CLEARANCE = 5;
export const GLASS_VERTICAL_INSET = 3;

export const MIN_HIGHLIGHT_SIZE = 8;

export const MAX_HIGHLIGHT_SIZE = 352;

export const MAX_HIGHLIGHT_LENGTH = 512;

export function matchHighlightSizeParity(size, iconSize) {
    return size - Math.abs(size - iconSize) % 2;
}

function raiseToIconParity(extent, iconSize) {
    return extent + Math.abs(extent - iconSize) % 2;
}

export function highlightSizeLowerBound(iconSize) {
    return raiseToIconParity(MIN_HIGHLIGHT_SIZE, iconSize);
}

export function highlightSizeUpperBound(iconSize) {
    return matchHighlightSizeParity(MAX_HIGHLIGHT_SIZE, iconSize);
}

export function taskbarAppLabelsVisible(settings) {
    return !panelIsVertical(settings) &&
        settings.get_string('combine-app-buttons-mode') !== 'always' &&
        (settings.isDefaultPanelWindows ||
            !settings.get_boolean('hide-app-labels'));
}

export function taskbarHighlightLength(settings, iconSize) {
    if (settings.get_boolean('windows-xp-theme-enabled') ||
        !settings.get_boolean(HIGHLIGHT_LENGTH_SETTINGS.enabled) ||
        taskbarAppLabelsVisible(settings)) {
        return 0;
    }

    return matchHighlightSizeParity(
        settings.get_int(HIGHLIGHT_LENGTH_SETTINGS.size),
        iconSize
    );
}

function highlightMainAxisReserve(settings) {
    const position = settings.get_string('running-indicator-position');
    if (panelIsVertical(settings)) {
        return runningIndicatorTopReserve(settings, position) +
            runningIndicatorBottomReserve(settings, position);
    }

    return runningIndicatorLeftReserve(settings, position) +
        runningIndicatorRightReserve(settings, position);
}

export function highlightLengthLowerBound(settings, iconSize) {
    const [alongStart, alongEnd] = appButtonAlongSides(settings);
    return raiseToIconParity(
        taskbarIconButtonWidth(iconSize, alongStart + alongEnd) + highlightMainAxisReserve(settings),
        iconSize
    );
}

export function highlightLengthUpperBound(iconSize) {
    return matchHighlightSizeParity(MAX_HIGHLIGHT_LENGTH, iconSize);
}

export function iconCrossPaddingSides(settings, placeId = NORMAL_APP_BUTTON_PLACE, dock = Boolean(settings.isDock)) {
    if (settings.get_boolean('windows-xp-theme-enabled'))
        return [DEFAULT_ICON_EDGE_PADDING, DEFAULT_ICON_EDGE_PADDING];

    const padding = placeId ? appButtonPadding(settings, placeId) : null;
    if (padding) {
        const vertical = positionIsVertical(
            settings.get_string(dock && !settings.isDock ? 'dock-position' : 'panel-position'));
        const [start, end] = vertical ? [padding.left, padding.right] : [padding.top, padding.bottom];
        if (settings.isDefaultPanelWindows && placeId === NORMAL_APP_BUTTON_PLACE) {
            const maxCross = Math.max(0,
                settings.get_int('panel-height') - MIN_ICON_SIZE - RUNNING_INDICATOR_CLEARANCE);
            return clampPaddingPair(start, end, maxCross);
        }
        return [start, end];
    }

    const edge = settings.get_int('icon-edge-padding');
    const clamped = settings.isDefaultPanelWindows
        ? Math.min(edge, defaultPanelWindowMaxEdgePadding(settings))
        : edge;
    return [clamped, clamped];
}

export function appButtonCrossMetrics(settings, baseIconSize, panelThickness, placeId = NORMAL_APP_BUTTON_PLACE) {
    const [normalStart, normalEnd] = iconCrossPaddingSides(settings, NORMAL_APP_BUTTON_PLACE);
    const [stateStart, stateEnd] = placeId === NORMAL_APP_BUTTON_PLACE
        ? [normalStart, normalEnd]
        : iconCrossPaddingSides(settings, placeId);
    const normalTotal = normalStart + normalEnd;
    const stateTotal = stateStart + stateEnd;
    const maxIcon = Math.max(1, panelThickness - stateTotal);
    const iconSize = Math.min(Math.max(1, baseIconSize + normalTotal - stateTotal), maxIcon);
    const [crossStart, crossEnd] = clampPaddingPair(
        stateStart, stateEnd, Math.max(0, panelThickness - iconSize));
    return {iconSize, crossStart, crossEnd};
}

export function iconEdgePadding(settings) {
    const [start, end] = iconCrossPaddingSides(settings);
    return Math.floor((start + end) / 2);
}

export function iconEdgeReserve(settings, dock = Boolean(settings.isDock)) {
    const [start, end] = iconCrossPaddingSides(settings, NORMAL_APP_BUTTON_PLACE, dock);
    return start + end + RUNNING_INDICATOR_CLEARANCE;
}

export function defaultPanelWindowMaxEdgePadding(settings) {
    return Math.floor(
        (settings.get_int('panel-height') - MIN_ICON_SIZE -
            RUNNING_INDICATOR_CLEARANCE) / 2
    );
}

export function defaultPanelWindowMaxIconSize(settings) {
    return Math.max(
        MIN_ICON_SIZE,
        settings.get_int('panel-height') - iconEdgeReserve(settings)
    );
}

export function standardMinimumPanelHeight(settings) {
    return Math.max(
        MIN_PANEL_HEIGHT,
        MIN_ICON_SIZE + iconEdgeReserve(settings)
    );
}

export function highlightEdgeGap(settings) {
    if (settings.isDock) {
        return settings.get_boolean('dock-panel-mode')
            ? 0 : settings.get_int('taskbar-highlight-edge-gap');
    }

    return dynamicTaskbarEnabled(settings) &&
        !settings.get_boolean('default-gnome-panel')
        ? settings.get_int('taskbar-highlight-edge-gap') : 0;
}

export function dockFloatingPanelReserve(settings) {
    const reserve = iconEdgeReserve(settings);
    return reserve + reserve % 2 + highlightEdgeGap(settings) * 2;
}

export function taskbarVisualPanelHeight(
    settings,
    panelHeight,
    iconSize,
    floatingDock
) {
    if (!floatingDock)
        return panelHeight;

    return iconSize + dockFloatingPanelReserve(settings);
}

export function taskbarGlassHeight(
    settings,
    panelHeight,
    windowsXpTheme,
    iconSize
) {
    if (windowsXpTheme)
        return panelHeight - 5;

    const centreOnIcon = panelIsVertical(settings);
    const insetExtent = Math.max(1,
        panelHeight - (GLASS_VERTICAL_INSET + highlightEdgeGap(settings)) * 2);
    if (!settings.get_boolean(HIGHLIGHT_SIZE_SETTINGS.enabled)) {
        const extent = settings.get_boolean(HIGHLIGHT_SIZE_SETTINGS.followIcon)
            ? Math.min(insetExtent, raiseToIconParity(
                Math.max(1, panelHeightForIconSize(settings, iconSize) - GLASS_VERTICAL_INSET * 2),
                iconSize
            ))
            : insetExtent;
        return centreOnIcon
            ? matchHighlightSizeParity(extent, iconSize)
            : extent;
    }

    const requested = settings.get_int(HIGHLIGHT_SIZE_SETTINGS.size);
    if (requested >= panelHeight)
        return panelHeight;

    return centreOnIcon
        ? matchHighlightSizeParity(requested, iconSize)
        : requested;
}

export function taskbarGlassCrossOffset(panelHeight, glassExtent, parityOffset) {
    const centred = Math.floor((panelHeight - glassExtent) / 2) + parityOffset;
    return Math.max(0, Math.min(centred, panelHeight - glassExtent));
}

export function taskbarGlassCrossRect(settings, panelHeight, iconSize) {
    const visualHeight = taskbarVisualPanelHeight(settings, panelHeight, iconSize,
        settings.isDock && !settings.get_boolean('dock-panel-mode'));
    const extent = taskbarGlassHeight(settings, visualHeight, false, iconSize);
    const parityOffset = panelIsVertical(settings)
        ? taskbarCrossAxisParityOffset(settings, visualHeight, iconSize) : 0;
    return [taskbarGlassCrossOffset(visualHeight, extent, parityOffset), extent, visualHeight];
}

export function taskbarIconButtonWidth(iconSize, sidePadding = UNSTYLED_BUTTON_SIDE_PADDING * 2) {
    const minimumIconWidth = iconSize % 2 === 0 ? 22 : 21;
    return Math.max(iconSize, minimumIconWidth) + sidePadding;
}

export function appFolderMemberExtent(iconSize) {
    return taskbarIconButtonWidth(iconSize) + 4;
}

export function taskbarCrossAxisParityOffset(settings, panelThickness, iconSize) {
    if (settings.isDock && !settings.get_boolean('dock-panel-mode'))
        return 0;

    return iconSize % 2 !== 0 && panelThickness % 2 === 0 ? 1 : 0;
}

export function taskbarVerticalItemExtent(
    settings,
    iconSize,
    indicatorPosition,
    sidePadding = null
) {
    if (sidePadding === null) {
        const [alongStart, alongEnd] = appButtonAlongSides(settings);
        sidePadding = alongStart + alongEnd;
    }
    return taskbarIconButtonWidth(iconSize, sidePadding) +
        runningIndicatorTopReserve(settings, indicatorPosition) +
        runningIndicatorBottomReserve(settings, indicatorPosition);
}

export function panelHeightForIconSize(settings, iconSize, dock = Boolean(settings.isDock)) {
    return iconSize + iconEdgeReserve(settings, dock);
}

export function taskbarHeightFollowsIcons(settings) {
    return !settings.isDock && !settings.get_boolean('default-gnome-panel') &&
        (settings.get_boolean('panel-height-follow-icon-size') || dynamicTaskbarEnabled(settings));
}

export function taskbarPanelHeight(settings, iconSize) {
    if (!taskbarHeightFollowsIcons(settings))
        return settings.get_int('panel-height');

    return panelHeightForIconSize(settings, iconSize) + highlightEdgeGap(settings) * 2;
}

export function highlightFitToIconHasEffect(settings) {
    if (settings.isDefaultPanelWindows)
        return true;

    if (settings.isDock || settings.get_boolean('dock-mode')) {
        return settings.get_boolean('dock-panel-mode') &&
            !settings.get_boolean('dock-panel-height-follow-icon-size');
    }

    return settings.get_boolean('default-gnome-panel') ||
        !settings.get_boolean('panel-height-follow-icon-size') &&
        !dynamicTaskbarEnabled(settings);
}

export function dockPanelModeHeight(settings, iconSize) {
    const derivedHeight = panelHeightForIconSize(settings, iconSize, true);
    if (settings.get_boolean('dock-panel-height-follow-icon-size'))
        return derivedHeight;

    return Math.max(settings.get_int('dock-panel-height'), derivedHeight);
}

export function fitIconSizeToPanelHeight(settings, heightKey = 'panel-height') {
    let panelHeight = settings.get_int(heightKey);
    const minimumPanelHeight = standardMinimumPanelHeight(settings);
    if (panelHeight < minimumPanelHeight) {
        panelHeight = minimumPanelHeight;
        setInteger(settings, heightKey, panelHeight);
        return;
    }

    const maximumIconSize = panelHeight - iconEdgeReserve(settings);
    if (settings.get_int('icon-size') > maximumIconSize)
        setInteger(settings, 'icon-size', maximumIconSize);
}

export function fitPanelHeightToIconSize(settings, heightKey = 'panel-height') {
    const minimumPanelHeight = panelHeightForIconSize(
        settings,
        settings.get_int('icon-size')
    );
    if (settings.get_int(heightKey) < minimumPanelHeight)
        setInteger(settings, heightKey, minimumPanelHeight);
}

export function panelButtonHoverInset(panelHeight) {
    const heightRange = REGULAR_PANEL_HEIGHT - COMPACT_PANEL_HEIGHT;
    const progress = (Math.min(Math.max(panelHeight, COMPACT_PANEL_HEIGHT), REGULAR_PANEL_HEIGHT) - COMPACT_PANEL_HEIGHT) / heightRange;
    return Math.round(MINIMUM_HOVER_INSET + progress * (REGULAR_HOVER_INSET - MINIMUM_HOVER_INSET));
}
