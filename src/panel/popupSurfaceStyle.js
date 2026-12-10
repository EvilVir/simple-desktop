// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {
    popupScopeSurfaceKeys,
    popupStyleSurfaceKeys,
    settingsDefaults,
} from '../shared/popupStyleSettings.js';
import {resolveSurface, surfaceCss} from '../shared/surfaceStyle.js';

const NO_POPUP_STYLE = Object.freeze({style: null, blur: null, translucent: false, surface: null});

// The shadow of a theme popup shows through a translucent fill.
function popupStyle(surface, important) {
    const priority = important ? ' !important' : '';
    let style = surfaceCss(surface, {priority});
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
export function resolvePopupStyle(settings, scope, light, {important = false} = {}) {
    const keys = popupStyleSurfaceKeys(settings, scope, light);
    if (!keys)
        return NO_POPUP_STYLE;

    return popupStyle(resolveSurface(settings, keys, {light}), important);
}

// The built-in look of a popup that drew its style from its scope keys before
// the global style existed: those keys at their defaults.
export function defaultPopupStyle(settings, scope, light, {important = false} = {}) {
    return popupStyle(
        resolveSurface(settingsDefaults(settings), popupScopeSurfaceKeys(scope), {light}),
        important
    );
}
