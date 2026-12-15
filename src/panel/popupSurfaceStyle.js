// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {POPUP_RADIUS_KEY, popupRadiusKey} from '../shared/cornerRadius.js';
import {paddingCss, POPUP_PADDING_KEY, popupPaddingKey, readPadding} from '../shared/stylePadding.js';
import {paintSurfaceCss, syncSurfaceGradient} from '../shared/gradientPaint.js';
import {
    SYSTEM_POPUP_PREFIXES,
    popupScopeSurfaceKeys,
    popupStyleSurfaceKeys,
    settingsDefaults,
} from '../shared/popupStyleSettings.js';
import {resolveSurface, surfaceCss} from '../shared/surfaceStyle.js';

const NO_POPUP_STYLE = Object.freeze({style: null, blur: null, translucent: false, surface: null, shape: ''});

// A scope with a style of its own keeps its own corners and padding; one
// without takes those of the other popups, as it takes their style. The
// system popups keep theirs.
function followsOtherPopups(settings, scope) {
    return !(scope && settings.get_boolean(`${scope}-style-override`));
}

function popupRadius(settings, scope) {
    if (SYSTEM_POPUP_PREFIXES.has(scope))
        return -1;

    const key = popupRadiusKey(scope);
    const radius = key ? settings.get_int(key) : -1;
    return radius < 0 && followsOtherPopups(settings, scope) ? settings.get_int(POPUP_RADIUS_KEY) : radius;
}

// The padding a style part gives a popup, or null to keep the padding of
// the popup.
export function popupPadding(settings, scope) {
    if (SYSTEM_POPUP_PREFIXES.has(scope))
        return null;

    const key = popupPaddingKey(scope);
    const padding = key ? readPadding(settings, key) : null;
    return !padding && followsOtherPopups(settings, scope) ? readPadding(settings, POPUP_PADDING_KEY) : padding;
}

// The corners and padding a style part gives a popup, as CSS to append
// after anything else the popup sets, or an empty string to keep its own.
export function popupShapeCss(settings, scope, important = false) {
    const radius = popupRadius(settings, scope);
    return (radius >= 0 ? `border-radius: ${radius}px${important ? ' !important' : ''}; ` : '') +
        paddingCss(popupPadding(settings, scope), important);
}

// The shadow of a theme popup shows through a translucent fill. Most popup
// stylesheets give the box no border width, so the border of a style comes
// with its width; a width of 0 keeps the width of the stylesheet.
function popupStyle(surface, important, {actor, borderWidth = false, shape = ''} = {}) {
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
        shape,
    };
}

// A null scope follows only the global style. Without an override or a
// global style for the scheme the style is null, so the popup keeps its
// built-in look. The shape is CSS apart from the style, which the popup
// appends last to whatever look it takes.
export function resolvePopupStyle(settings, scope, light, {actor = null, important = false} = {}) {
    const shape = popupShapeCss(settings, scope, important);
    const keys = popupStyleSurfaceKeys(settings, scope, light);
    if (!keys) {
        if (actor)
            syncSurfaceGradient(actor, null);
        return shape ? {...NO_POPUP_STYLE, shape} : NO_POPUP_STYLE;
    }

    return popupStyle(resolveSurface(settings, keys, {light}), important, {actor, borderWidth: true, shape});
}

// The built-in look of a popup that drew its style from its scope keys before
// the global style existed: those keys at their defaults.
export function defaultPopupStyle(settings, scope, light, {actor = null, important = false} = {}) {
    return popupStyle(
        resolveSurface(settingsDefaults(settings), popupScopeSurfaceKeys(scope), {light}),
        important,
        {actor, shape: popupShapeCss(settings, scope, important)}
    );
}
