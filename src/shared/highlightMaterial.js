// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The Glass material (glassMaterialPaint.js) of highlights that draw their
// own style on the element: tray items, window previews, Alt-Tab cards and
// Start menu items. It follows the Hover and Focus Effect of the bar in use
// and shows only while the element is hovered, pressed, focused or open;
// Classic is a look of buttons, so these elements draw None for it.

import {
    BAR_HIGHLIGHT_STYLE_KEYS,
    glassChromaticAberration,
    glassMaterialEnabled,
    glassRefractionWidth,
} from './classicHighlightSettings.js';
import {syncGlassMaterial} from './glassMaterialPaint.js';

// The keys whose changes switch the material.
export const HIGHLIGHT_MATERIAL_KEYS = Object.freeze([...BAR_HIGHLIGHT_STYLE_KEYS, 'windows-xp-theme-enabled']);

// The rim goes before content, or before the first shown child of actor,
// so it never paints over icons or labels.
export function syncHighlightMaterial(actor, settings, active, surface = null, content = null) {
    syncGlassMaterial(actor, glassMaterialEnabled(settings), {
        active,
        fade: true,
        blurRadius: surface?.blur?.enabled ? surface.blur.radius : 0,
        content,
        refractionWidth: glassRefractionWidth(settings),
        chromaticAberration: glassChromaticAberration(settings),
    });
}

export function connectHighlightMaterial(settings, callback, owner) {
    for (const key of HIGHLIGHT_MATERIAL_KEYS)
        settings.connectObject(`changed::${key}`, callback, owner);
}
