// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {dockFloatingEnabled, taskbarGeometryEnabled} from './panelModeSettings.js';
import {panelPosition, positionIsVertical} from './panelPositionUtils.js';
import {BAR_MARGIN_KEY, placePadding, readMargin} from './stylePadding.js';

// The padding and the margins of the taskbar and dock bar, by screen side.
//
// Padding is the space inside the bar around its content. Along the bar it
// is the space inside its two ends, without a style the side padding of the
// mode; across the bar it is none without a style.
//
// Margins are the space a floating bar keeps around it: on the screen edge
// it sits on, the gap to that edge; at its two ends, the gap to the screen
// edges there; on the side towards the windows, the gap that maximized
// windows keep from it. Without a style they are the floating gap and the
// window gap. A bar that does not float keeps no margins.

const SIDES = ['top', 'right', 'bottom', 'left'];
const OPPOSITE = {top: 'bottom', bottom: 'top', left: 'right', right: 'left'};

// The screen side a bar at a position sits on, the side towards the windows
// and its two ends.
export function barSides(position) {
    const edge = SIDES.includes(position) ? position : 'bottom';
    const vertical = edge === 'left' || edge === 'right';
    return {
        edge,
        inner: OPPOSITE[edge],
        ends: vertical ? ['top', 'bottom'] : ['left', 'right'],
    };
}

function sides(values) {
    return Object.fromEntries(SIDES.map(side => [side, values[side] ?? 0]));
}

// The bar the stored settings of the preferences draw, the dock or the
// taskbar: its position and the prefix of its keys.
function storedBar(settings) {
    const dock = settings.get_boolean('dock-mode');
    return {
        position: settings.get_string(dock ? 'dock-position' : 'panel-position'),
        prefix: dock ? 'dock' : 'taskbar',
        floats: dock
            ? !settings.get_boolean('dock-panel-mode') || dockFloatingEnabled(settings)
            : taskbarGeometryEnabled(settings),
    };
}

// The padding of the bar without a style, from the stored settings.
export function barUnstyledPadding(settings) {
    const {position, prefix, floats} = storedBar(settings);
    const sidePadding = settings.get_int(floats
        ? `${prefix}-side-padding`
        : `${prefix}-full-width-side-padding`);
    return sides(Object.fromEntries(barSides(position).ends.map(side => [side, sidePadding])));
}

// The margins of the floating bar without a style, from the stored
// settings.
export function barUnstyledMargin(settings) {
    const {position, prefix} = storedBar(settings);
    const {edge, inner, ends} = barSides(position);
    const gap = settings.get_int(`${prefix}-floating-gap`);
    return sides({
        [edge]: gap,
        [inner]: settings.get_int(`${prefix}-floating-window-gap`),
        ...Object.fromEntries(ends.map(side => [side, gap])),
    });
}

// A padding made for a bar at the bottom as a bar at a position draws it. At
// the left or right its left side, the start of the bar, turns to the top and
// its right side to the bottom, and across the bar the bottom, at the edge of
// the screen, to that edge. A bar at the top or bottom keeps it.
export function turnedPadding(padding, position) {
    if (!positionIsVertical(position))
        return padding;
    const {edge, inner} = barSides(position);
    return sides({top: padding.left, bottom: padding.right, [edge]: padding.bottom, [inner]: padding.top});
}

// The padding the bar draws in a state: its style, else none (null) so the
// renderer keeps the padding it has without a style. That of a built-in set
// turns with the bar (styleKeyBackend.js marks it); one the user entered is
// per side of the screen.
export function barPadding(settings, touched = false) {
    const padding = placePadding(settings, touched ? 'taskbarTouched' : 'taskbar');
    if (!padding)
        return touched && !settings.isDock ? sides({}) : null;
    return padding.turns ? turnedPadding(padding, panelPosition(settings)) : padding;
}

// The margins the bar keeps: its style, else null.
export function barMargin(settings) {
    return readMargin(settings, BAR_MARGIN_KEY);
}
