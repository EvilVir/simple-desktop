// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {POPUP_RADIUS_KEY, popupRadiusKey} from '../shared/cornerRadius.js';
import {paintSurfaceCss, syncSurfaceGradient} from '../shared/gradientPaint.js';
import {
    SYSTEM_POPUP_PREFIXES,
    popupScopeSurfaceKeys,
    popupStyleSurfaceKeys,
    settingsDefaults,
} from '../shared/popupStyleSettings.js';
import {resolveSurface, surfaceCss} from '../shared/surfaceStyle.js';

const NO_POPUP_STYLE = Object.freeze({style: null, blur: null, translucent: false, surface: null, radius: ''});

// The corners a style part gives a popup, as CSS to append to its style, or
// an empty string to keep the corners of the stylesheet. A scope with a
// style of its own keeps its own radius; one without takes the radius of
// the other popups, as it takes their style. The system popups keep theirs.
export function popupRadiusCss(settings, scope, important = false) {
    if (SYSTEM_POPUP_PREFIXES.has(scope))
        return '';

    const key = popupRadiusKey(scope);
    let radius = key ? settings.get_int(key) : -1;
    if (radius < 0 && !(scope && settings.get_boolean(`${scope}-style-override`)))
        radius = settings.get_int(POPUP_RADIUS_KEY);
    return radius >= 0 ? `border-radius: ${radius}px${important ? ' !important' : ''}; ` : '';
}

// The shadow of a theme popup shows through a translucent fill. Most popup
// stylesheets give the box no border width, so the border of a style comes
// with its width; a width of 0 keeps the width of the stylesheet.
function popupStyle(surface, important, {actor, borderWidth = false, radius = ''} = {}) {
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
        radius,
    };
}

// A null scope follows only the global style. Without an override or a
// global style for the scheme the style is null, so the popup keeps its
// built-in look. The radius is CSS apart from the style, which the popup
// appends to whatever look it takes.
export function resolvePopupStyle(settings, scope, light, {actor = null, important = false} = {}) {
    const radius = popupRadiusCss(settings, scope, important);
    const keys = popupStyleSurfaceKeys(settings, scope, light);
    if (!keys) {
        if (actor)
            syncSurfaceGradient(actor, null);
        return radius ? {...NO_POPUP_STYLE, radius} : NO_POPUP_STYLE;
    }

    return popupStyle(resolveSurface(settings, keys, {light}), important, {actor, borderWidth: true, radius});
}

// The built-in look of a popup that drew its style from its scope keys before
// the global style existed: those keys at their defaults.
export function defaultPopupStyle(settings, scope, light, {actor = null, important = false} = {}) {
    return popupStyle(
        resolveSurface(settingsDefaults(settings), popupScopeSurfaceKeys(scope), {light}),
        important,
        {actor, radius: popupRadiusCss(settings, scope, important)}
    );
}
