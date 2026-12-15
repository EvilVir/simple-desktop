// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {barMargin, barSides} from '../shared/barShape.js';
import {barRadius} from '../shared/cornerRadius.js';
import {dockFloatingEnabled, dynamicTaskbarEnabled, floatingTaskbarEnabled} from '../shared/panelModeSettings.js';
import {panelIsMinimumEdge, panelIsVertical, panelPosition} from '../shared/panelPositionUtils.js';
import {hasMaximizedWindowOnMonitor} from './panelWindowQueries.js';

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

export function floatingPanelEdgeGap(settings, monitor) {
    const gap = floatingPanelMargins(settings)?.[panelPosition(settings)] ??
        settings.get_int('taskbar-floating-gap');
    if (Main.overview.visibleTarget)
        return gap;

    if (settings.get_boolean('taskbar-floating-snap-to-edge') &&
        !settings.get_boolean('panel-autohide-enabled') &&
        !settings.get_boolean('panel-dodge-windows-enabled') &&
        hasMaximizedWindowOnMonitor(monitor)) {
        return 0;
    }

    return gap;
}

// The radius of the taskbar while it floats or fits its contents, in the
// state of its style: touched while a window touches it.
export function floatingPanelCornerRadius(settings, monitor, touched = false) {
    if (!dynamicTaskbarEnabled(settings) && floatingPanelEdgeGap(settings, monitor) === 0 &&
        !floatingPanelEndGaps(settings)?.some(Boolean))
        return 0;

    return barRadius(settings, {touched});
}
