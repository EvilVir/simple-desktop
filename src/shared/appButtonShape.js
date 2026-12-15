// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {barSides} from './barShape.js';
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
