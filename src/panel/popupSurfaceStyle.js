// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {POPUP_RADIUS_KEY, popupRadiusKey} from '../shared/cornerRadius.js';
import {paddingCss, POPUP_PADDING_KEY, popupPaddingKey, readPadding} from '../shared/stylePadding.js';
import {plainStyleCss} from '../shared/plainStyle.js';
import {NO_EFFECTS} from '../shared/elementStyle.js';
import {popupEffectKey, readEffect, textShadowCss} from '../shared/styleEffects.js';
import {syncStyleEffects} from '../shared/styleEffectPaint.js';
import {syncStateEffect} from '../shared/highlightEffectPaint.js';
import {placeSurfaceEffect} from '../shared/surfaceEffectPlaces.js';
import {paintSurfaceCss, syncSurfaceGradient} from '../shared/gradientPaint.js';
import {
    POPUP_SCOPE_PLACES,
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

// The shadows a style gives a popup, each from its own style or else from
// that of the other popups.
export function popupEffects(settings, scope) {
    if (SYSTEM_POPUP_PREFIXES.has(scope))
        return NO_EFFECTS;

    const follows = followsOtherPopups(settings, scope);
    // The scopes with corners of their own have shadows of their own.
    const own = Boolean(popupRadiusKey(scope));
    const read = field => {
        const value = own ? readEffect(settings.get_string(popupEffectKey(scope, field))) : null;
        return value ?? (follows ? readEffect(settings.get_string(popupEffectKey(null, field))) : null);
    };
    return {...NO_EFFECTS, shadow: read('shadow'), glow: read('glow'), textShadow: read('textShadow')};
}

// The corners, padding and text shadow a style part gives a popup, as CSS to
// append after anything else the popup sets, or an empty string to keep its
// own. The shadow and glow go on the actor, when there is one.
export function popupShapeCss(settings, scope, important = false, actor = null) {
    const radius = popupRadius(settings, scope);
    const effects = popupEffects(settings, scope);
    if (actor)
        syncStyleEffects(actor, effects);
    return (radius >= 0 ? `border-radius: ${radius}px${important ? ' !important' : ''}; ` : '') +
        paddingCss(popupPadding(settings, scope), important) +
        textShadowCss(effects.textShadow);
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

// The surface effect of a popup place (surfaceEffectPlaces.js) under the
// whole background of the actor that draws it, or none for a place without
// one. blur is the blur of the popup's style, which the effect's copy of
// the backdrop takes.
export function syncPopupSurfaceEffect(actor, settings, placeId, blur = null) {
    syncStateEffect(actor, placeId ? placeSurfaceEffect(settings, placeId) : null,
        {blurRadius: blur?.enabled ? blur.radius : 0});
}

// A null scope follows only the global style. Without an override or a
// global style for the scheme the style is null, so the popup keeps its
// built-in look. The shape is CSS apart from the style, which the popup
// appends last to whatever look it takes. The actor also gets the surface
// effect of the scope's place.
export function resolvePopupStyle(settings, scope, light, options = {}) {
    const resolved = resolvePopupLook(settings, scope, light, options);
    if (options.actor)
        syncPopupSurfaceEffect(options.actor, settings, POPUP_SCOPE_PLACES[scope], resolved.surface?.blur);
    return resolved;
}

function resolvePopupLook(settings, scope, light, {actor = null, important = false, keepThemeBackground = false} = {}) {
    const shape = popupShapeCss(settings, scope, important, actor);
    const keys = popupStyleSurfaceKeys(settings, scope, light);
    if (!keys) {
        if (actor)
            syncSurfaceGradient(actor, null);
        return shape ? {...NO_POPUP_STYLE, shape} : NO_POPUP_STYLE;
    }

    const surface = resolveSurface(settings, keys, {light});
    if (keepThemeBackground && !surface.custom && scope && !followsOtherPopups(settings, scope)) {
        if (actor)
            syncSurfaceGradient(actor, null);
        return {...NO_POPUP_STYLE, surface, style: plainStyleCss(surface) || null, shape};
    }
    return popupStyle(surface, important, {actor, borderWidth: true, shape});
}

// The built-in look of a popup that drew its style from its scope keys before
// the global style existed: those keys at their defaults.
export function defaultPopupStyle(settings, scope, light, {actor = null, important = false, keepThemeBackground = false} = {}) {
    return popupStyle(
        resolveSurface(settingsDefaults(settings), popupScopeSurfaceKeys(scope), {light}),
        important,
        {actor, shape: popupShapeCss(settings, scope, important, actor)}
    );
}
