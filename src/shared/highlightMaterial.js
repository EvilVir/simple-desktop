// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The surface effect (highlightEffectPaint.js) of elements that draw their
// own style on themselves: the window preview cards and the Alt-Tab cards.
// Each state of a card draws the effect of its own style
// (surfaceEffectPlaces.js).

import {syncStateEffect} from './highlightEffectPaint.js';
import {stateSurfaceEffect, surfaceEffectKeys} from './surfaceEffectPlaces.js';

// The rim goes before content, or before the first shown child of actor,
// so it never paints over icons or labels. dominant gives the color of the
// icon of the card.
export function syncHighlightMaterial(actor, settings, placeId, surface = null, content = null, dominant = null) {
    syncStateEffect(actor, stateSurfaceEffect(settings, placeId), {
        fade: true,
        blurRadius: surface?.blur?.enabled ? surface.blur.radius : 0,
        content,
        dominant,
    });
}

// Calls back when the effect of a place of the group changes.
export function connectHighlightMaterial(settings, group, callback, owner) {
    for (const key of [...surfaceEffectKeys(group), 'windows-10-theme-enabled'])
        settings.connectObject(`changed::${key}`, callback, owner);
}
