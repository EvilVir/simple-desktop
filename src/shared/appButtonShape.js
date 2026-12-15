// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {barSides} from './barShape.js';
import {positionIsVertical} from './panelPositionUtils.js';
import {placePadding} from './stylePadding.js';

// The padding of the application buttons of the taskbar and the dock, by
// screen side. Across the bar it is the edge padding between the icons and
// the edges of the bar: the padding of the normal state sets the thickness
// of the bar with the icon size, and the padding of another state shrinks or
// grows the icon inside that thickness. Along the bar it is the space beside
// the icon, which sets the width of the button.

// The space beside the icon of a button without a style
// (panelSizing.js:taskbarIconButtonWidth).
export const UNSTYLED_BUTTON_SIDE_PADDING = 4;

// The place that feeds the normal-state padding key of the button part.
export const NORMAL_APP_BUTTON_PLACE = 'iconRestIdle';

// The padding of the buttons without a style, from the stored settings of
// the preferences.
export function appButtonUnstyledPadding(settings) {
    const dock = settings.get_boolean('dock-mode');
    const {edge, inner, ends} = barSides(settings.get_string(dock ? 'dock-position' : 'panel-position'));
    const edgePadding = settings.get_int('icon-edge-padding');
    return {
        top: 0, right: 0, bottom: 0, left: 0,
        [edge]: edgePadding,
        [inner]: edgePadding,
        ...Object.fromEntries(ends.map(side => [side, UNSTYLED_BUTTON_SIDE_PADDING])),
    };
}

// The padding a button draws at a place (an element state place such as
// iconHoverRunning), or null to keep the padding it has without a style.
export function appButtonPadding(settings, placeId) {
    return placePadding(settings, placeId);
}

// Clamps two opposite padding sides proportionally so their sum never exceeds
// maxTotal.
export function clampPaddingPair(start, end, maxTotal) {
    const total = start + end;
    if (total <= maxTotal)
        return [start, end];
    if (total <= 0 || maxTotal <= 0)
        return [0, 0];

    const clampedStart = Math.round(start * maxTotal / total);
    return [clampedStart, maxTotal - clampedStart];
}

// The integer shift from a centred box that gives childExtent padStart on its
// leading side and padEnd on its trailing side inside boxExtent.
export function paddingAxisOffset(boxExtent, childExtent, padStart, padEnd) {
    if (padStart === padEnd)
        return 0;

    const available = Math.max(0, boxExtent - padStart - padEnd);
    const desired = padStart + Math.floor((available - childExtent) / 2);
    const centered = Math.floor((boxExtent - childExtent) / 2);
    return desired - centered;
}

// The two padding sides of a button along the bar (left/right on a horizontal
// bar, top/bottom on a vertical one) for a state place.
export function appButtonAlongSides(settings, placeId = NORMAL_APP_BUTTON_PLACE) {
    if (settings.get_boolean('windows-xp-theme-enabled'))
        return [UNSTYLED_BUTTON_SIDE_PADDING, UNSTYLED_BUTTON_SIDE_PADDING];

    const padding = placeId ? appButtonPadding(settings, placeId) : null;
    if (!padding)
        return [UNSTYLED_BUTTON_SIDE_PADDING, UNSTYLED_BUTTON_SIDE_PADDING];

    const vertical = positionIsVertical(settings.get_string('panel-position'));
    return vertical ? [padding.top, padding.bottom] : [padding.left, padding.right];
}
