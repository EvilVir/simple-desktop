// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {THEME_SURFACE, surfaceCss} from '../shared/surfaceStyle.js';

export const NO_POPUP_STYLE = Object.freeze({style: null, blur: null, translucent: false, surface: null});

// The CSS and blur a popup surface is drawn with. The shadow of a theme popup
// shows through a translucent fill, so it is dropped.
export function popupSurfaceStyle(surface, {important = false} = {}) {
    if (!surface)
        return NO_POPUP_STYLE;

    const priority = important ? ' !important' : '';
    let style = surfaceCss(surface, {priority});
    if (surface.translucent)
        style += `box-shadow: none${priority}; `;
    return {
        style,
        blur: surface.blur.enabled && surface.blur.radius > 0
            ? {mode: surface.blur.mode, radius: surface.blur.radius}
            : null,
        translucent: surface.translucent,
        surface,
    };
}

// The style of a popup element. Without one the style is null, so the popup
// keeps its built-in look. A background left to the theme is the theme popup
// surface of the scheme the popup is shown with.
export function resolvePopupStyle(settings, elementId, light, {important = false} = {}) {
    return popupSurfaceStyle(
        settings.styles.surface(elementId, {light, fallback: THEME_SURFACE}),
        {important}
    );
}
