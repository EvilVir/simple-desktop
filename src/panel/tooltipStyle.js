// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {POPUP_STYLE_SCOPES} from '../shared/popupStyleSettings.js';
import {resolvePopupStyle} from './popupSurfaceStyle.js';

// The inline style of a tooltip: its own style, or else the style of the
// other menus and popups. Null keeps the look of the theme. A tooltip is a
// plain label, so the blur of a style is left out.
export function tooltipStyle(settings, light) {
    return resolvePopupStyle(settings, POPUP_STYLE_SCOPES.tooltip, light).style;
}
