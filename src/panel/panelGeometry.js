// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {DODGE_WINDOW_MODE} from '../shared/autoHideSettings.js';
import {barMargin, barSides} from '../shared/barShape.js';
import {barRadius} from '../shared/cornerRadius.js';
import {FLOATING_SNAP_MODE, dockFloatingEnabled, dynamicTaskbarEnabled, floatingTaskbarEnabled} from '../shared/panelModeSettings.js';
import {panelIsMinimumEdge, panelIsVertical, panelPosition} from '../shared/panelPositionUtils.js';
import {hasFullHeightWindowOnMonitor, hasWindowAffectingPanel} from './panelWindowQueries.js';

export function panelGeometry(
    settings,
    monitor,
    thickness,
    revealSize = 0,
    lengthPercentage = null,
    lengthOverride = null,
    edgeGap = 0,
    endGaps = null
) {
    const vertical = panelIsVertical(settings);
    const minimumEdge = panelIsMinimumEdge(settings);
    const inset = Math.max(0, Math.floor(edgeGap));
    const fullLength = vertical ? monitor.height : monitor.width;
    const [startGap, endGap] = endGaps ?? [0, 0];
    const usableLength = Math.max(1, fullLength - startGap - endGap);
    const requestedLength = lengthOverride === null
        ? lengthPercentage === null
            ? fullLength
            : Math.floor(fullLength * lengthPercentage / 100)
        : Math.max(1, Math.min(fullLength, Math.floor(lengthOverride)));
    const length = Math.min(requestedLength, usableLength);
    const alongStart = startGap + Math.floor((usableLength - length) / 2);
    const width = vertical ? thickness : length;
    const height = vertical ? length : thickness;
    const x = vertical && !minimumEdge
        ? monitor.x + monitor.width - thickness - inset
        : vertical
            ? monitor.x + inset
            : monitor.x + alongStart;
    const y = !vertical && !minimumEdge
        ? monitor.y + monitor.height - thickness - inset
        : !vertical
            ? monitor.y + inset
            : monitor.y + alongStart;
    const hiddenOffset = minimumEdge
        ? (vertical ? x : y) - thickness - inset + revealSize
        : (vertical ? x : y) + thickness + inset - revealSize;

    return {
        vertical,
        x,
        y,
        width,
        height,
        visibleOffset: vertical ? x : y,
        hiddenOffset,
    };
}

export function floatingPanelMargins(settings) {
    const floats = settings.isDock
        ? dockFloatingEnabled(settings)
        : floatingTaskbarEnabled(settings);
    return floats ? barMargin(settings) : null;
}

export function floatingPanelEndGaps(settings) {
    const margin = floatingPanelMargins(settings);
    return margin ? barSides(panelPosition(settings)).ends.map(side => margin[side]) : null;
}

export function floatingPanelLength(length, endGaps) {
    const [start, end] = endGaps;
    return Math.max(1, length - start - end);
}

function floatingPanelShouldSnap(settings, monitor, thickness, length, gap) {
    if (hasFullHeightWindowOnMonitor(monitor))
        return true;
    if (settings.get_string('taskbar-floating-snap-mode') === FLOATING_SNAP_MODE.FULL_HEIGHT_WINDOWS)
        return false;

    const snapArea = panelGeometry(settings, monitor, thickness + gap * 2, 0, null, length, 0,
        floatingPanelEndGaps(settings));
    return hasWindowAffectingPanel(monitor, snapArea, DODGE_WINDOW_MODE.ALL_WINDOWS, 0);
}

export function floatingPanelEdgeGap(settings, monitor, thickness, length) {
    const gap = floatingPanelMargins(settings)?.[panelPosition(settings)] ??
        settings.get_int('taskbar-floating-gap');
    if (Main.overview.visibleTarget)
        return gap;

    if (settings.get_boolean('taskbar-floating-snap-to-edge') &&
        !settings.get_boolean('panel-autohide-enabled') &&
        !settings.get_boolean('panel-dodge-windows-enabled') &&
        floatingPanelShouldSnap(settings, monitor, thickness, length, gap)) {
        return 0;
    }

    return gap;
}

// The sides of a bar on which its surface effect draws no edge
// (highlightEffectGlsl.js:effect_flat), top, right, bottom, left: those on
// the edge of the screen, and all four of a bar that fills its screen edge.
// A dock that does not fill it keeps every edge.
export function panelFlatSides(settings, edgeGap) {
    const {edge, inner, ends} = barSides(panelPosition(settings));
    const fitsContent = settings.isDock
        ? !settings.get_boolean('dock-panel-mode')
        : dynamicTaskbarEnabled(settings);
    const endGaps = floatingPanelEndGaps(settings) ?? [edgeGap, edgeGap];
    const flat = {[edge]: edgeGap === 0};
    ends.forEach((side, i) => (flat[side] = !fitsContent && endGaps[i] === 0));
    flat[inner] = Object.values(flat).every(Boolean);
    const none = settings.isDock && !flat[inner];
    return ['top', 'right', 'bottom', 'left'].map(side => flat[side] && !none ? 1 : 0);
}

// The radius of the taskbar while it floats or fits its contents, in the
// state of its style: touched while a window touches it.
export function floatingPanelCornerRadius(settings, edgeGap, touched = false) {
    if (!dynamicTaskbarEnabled(settings) && edgeGap === 0 &&
        !floatingPanelEndGaps(settings)?.some(Boolean))
        return 0;

    return barRadius(settings, {touched});
}
