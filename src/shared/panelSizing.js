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
    runningIndicatorTopReserve,
} from './runningIndicatorSettings.js';
import {setInteger} from './settingsUtils.js';
import {placePadding} from './stylePadding.js';
import {
    HIGHLIGHT_LENGTH_SETTINGS,
    HIGHLIGHT_SIZE_SETTINGS,
} from './highlightSettings.js';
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
const DEFAULT_ICON_EDGE_PADDING = 7;
const RUNNING_INDICATOR_CLEARANCE = 5;
const GLASS_VERTICAL_INSET = 3;

export const MIN_HIGHLIGHT_SIZE = 8;

export const MAX_HIGHLIGHT_SIZE = 352;

export const MAX_HIGHLIGHT_LENGTH = 512;

function matchHighlightSizeParity(size, iconSize) {
    return size - Math.abs(size - iconSize) % 2;
}

function raiseToIconParity(extent, iconSize) {
    return extent + Math.abs(extent - iconSize) % 2;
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

function iconCrossPaddingSides(settings, placeId = NORMAL_APP_BUTTON_PLACE, dock = Boolean(settings.isDock)) {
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

function defaultPanelWindowMaxEdgePadding(settings) {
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

function highlightEdgeGap(settings) {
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

export function taskbarHighlightHeight(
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

export function taskbarHighlightCrossOffset(panelHeight, highlightExtent, parityOffset) {
    const centred = Math.floor((panelHeight - highlightExtent) / 2) + parityOffset;
    return Math.max(0, Math.min(centred, panelHeight - highlightExtent));
}

export function taskbarHighlightCrossRect(settings, panelHeight, iconSize) {
    const visualHeight = taskbarVisualPanelHeight(settings, panelHeight, iconSize,
        settings.isDock && !settings.get_boolean('dock-panel-mode'));
    const extent = taskbarHighlightHeight(settings, visualHeight, false, iconSize);
    const parityOffset = panelIsVertical(settings)
        ? taskbarCrossAxisParityOffset(settings, visualHeight, iconSize) : 0;
    return [taskbarHighlightCrossOffset(visualHeight, extent, parityOffset), extent, visualHeight];
}

export function taskbarIconButtonWidth(iconSize, sidePadding = UNSTYLED_BUTTON_SIDE_PADDING * 2) {
    const minimumIconWidth = iconSize % 2 === 0 ? 22 : 21;
    return Math.max(iconSize, minimumIconWidth) + sidePadding;
}

// The place that feeds the normal-state padding key of the folder items.
export const NORMAL_FOLDER_ITEM_PLACE = 'folderItemRestIdle';

// The side of the square tile of a folder popup item without a padding.
function appFolderMemberExtent(iconSize) {
    return taskbarIconButtonWidth(iconSize) + 4;
}

// The space around the icon in that tile.
export function appFolderMemberUnstyledPadding(iconSize) {
    const side = (appFolderMemberExtent(iconSize) - iconSize) / 2;
    return {top: side, right: side, bottom: side, left: side};
}

// The tile of a folder popup item in the state of a place and the icon in
// it. As across the bar (appButtonCrossMetrics), the padding of the normal
// state sets the size of the tile, on both axes here, and the padding of
// another state shrinks or grows the icon inside it, so no state moves the
// items under the pointer. The popup draws tile and icon at its icon size.
export function appFolderMemberMetrics(settings, iconSize, placeId = NORMAL_FOLDER_ITEM_PLACE) {
    const read = place => settings.get_boolean('windows-xp-theme-enabled') ? null : placePadding(settings, place);
    const unstyled = appFolderMemberUnstyledPadding(iconSize);
    const normal = read(NORMAL_FOLDER_ITEM_PLACE) ?? unstyled;
    const {top, right, bottom, left} = read(placeId) ?? unstyled;
    const width = iconSize + normal.left + normal.right;
    const height = iconSize + normal.top + normal.bottom;
    const size = Math.max(1, Math.min(width - left - right, height - top - bottom));
    return {
        width,
        height,
        iconSize: size,
        across: clampPaddingPair(top, bottom, height - size),
        along: clampPaddingPair(left, right, width - size),
    };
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

export function dockPanelModeHeight(settings, iconSize) {
    const derivedHeight = panelHeightForIconSize(settings, iconSize, true);
    if (settings.get_boolean('dock-panel-height-follow-icon-size'))
        return derivedHeight;

    return Math.max(settings.get_int('dock-panel-height'), derivedHeight);
}

// The two fits. Besides the getters, settings gives chosenSize(key), the
// size the user chose, and takes the size that fits with fitSize(key, size)
// (chosenSizes.js). Each starts from the chosen size, so a fit made before
// is taken back as far as the other size allows now.
export function fitIconSizeToPanelHeight(settings, heightKey = 'panel-height') {
    const panelHeight = settings.get_int(heightKey);
    const minimumPanelHeight = standardMinimumPanelHeight(settings);
    if (panelHeight < minimumPanelHeight) {
        setInteger(settings, heightKey, minimumPanelHeight);
        return;
    }

    const maximumIconSize = panelHeight - iconEdgeReserve(settings);
    settings.fitSize('icon-size', Math.min(settings.chosenSize('icon-size'), maximumIconSize));
}

// The thickness of a bar that follows its icons limits them no more.
export function releaseIconSize(settings) {
    settings.fitSize('icon-size', settings.chosenSize('icon-size'));
}

export function fitPanelHeightToIconSize(settings, heightKey = 'panel-height') {
    const minimumPanelHeight = panelHeightForIconSize(
        settings,
        settings.get_int('icon-size')
    );
    settings.fitSize(heightKey, Math.max(settings.chosenSize(heightKey), minimumPanelHeight));
}

export function panelButtonHoverInset(panelHeight) {
    const heightRange = REGULAR_PANEL_HEIGHT - COMPACT_PANEL_HEIGHT;
    const progress = (Math.min(Math.max(panelHeight, COMPACT_PANEL_HEIGHT), REGULAR_PANEL_HEIGHT) - COMPACT_PANEL_HEIGHT) / heightRange;
    return Math.round(MINIMUM_HOVER_INSET + progress * (REGULAR_HOVER_INSET - MINIMUM_HOVER_INSET));
}
