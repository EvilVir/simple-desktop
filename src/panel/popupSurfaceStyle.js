// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {paintSurfaceCss, syncSurfaceGradient} from '../shared/gradientPaint.js';
import {
    popupScopeSurfaceKeys,
    popupStyleSurfaceKeys,
    settingsDefaults,
} from '../shared/popupStyleSettings.js';
import {resolveSurface, surfaceCss} from '../shared/surfaceStyle.js';

const NO_POPUP_STYLE = Object.freeze({style: null, blur: null, translucent: false, surface: null});

// The shadow of a theme popup shows through a translucent fill. Most popup
// stylesheets give the box no border width, so the border of a style comes
// with its width; a width of 0 keeps the width of the stylesheet.
function popupStyle(surface, important, {actor, borderWidth = false} = {}) {
    const priority = important ? ' !important' : '';
    let style = actor ? paintSurfaceCss(actor, surface, {priority}) : surfaceCss(surface, {priority});
    if (borderWidth && surface.border && surface.borderWidth > 0)
        style += `border-width: ${surface.borderWidth}px${priority}; `;
    if (surface.translucent)
        style += `box-shadow: none${priority}; `;
    return {
        style,
        blur: surface.blur.enabled
            ? {mode: surface.blur.mode, radius: surface.blur.radius}
            : null,
        translucent: surface.translucent,
        surface,
    };
}

// A null scope follows only the global style. Without an override or a
// global style for the scheme the style is null, so the popup keeps its
// built-in look.
export function resolvePopupStyle(settings, scope, light, {actor = null, important = false} = {}) {
    const keys = popupStyleSurfaceKeys(settings, scope, light);
    if (!keys) {
        if (actor)
            syncSurfaceGradient(actor, null);
        return NO_POPUP_STYLE;
    }

    return popupStyle(resolveSurface(settings, keys, {light}), important, {actor, borderWidth: true});
}

// The built-in look of a popup that drew its style from its scope keys before
// the global style existed: those keys at their defaults.
export function defaultPopupStyle(settings, scope, light, {actor = null, important = false} = {}) {
    return popupStyle(
        resolveSurface(settingsDefaults(settings), popupScopeSurfaceKeys(scope), {light}),
        important,
        {actor}
    );
}
