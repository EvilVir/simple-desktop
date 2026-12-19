// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The Hover and Focus Effect (highlightEffectPaint.js) of highlights that
// draw their own style on the element: tray items, window previews, Alt-Tab
// cards and Start menu items. It follows the effect of the bar in use and
// shows only while the element is hovered, pressed, focused or open; with a
// leftover Classic value these elements draw None.

import {BAR_HIGHLIGHT_STYLE_KEYS, barHighlightEffect} from './classicHighlightSettings.js';
import {syncHighlightEffect} from './highlightEffectPaint.js';

// The keys whose changes switch the effect or its options.
export const HIGHLIGHT_MATERIAL_KEYS = Object.freeze([...BAR_HIGHLIGHT_STYLE_KEYS, 'windows-xp-theme-enabled']);

// The rim goes before content, or before the first shown child of actor,
// so it never paints over icons or labels.
export function syncHighlightMaterial(actor, settings, active, surface = null, content = null) {
    syncHighlightEffect(actor, barHighlightEffect(settings), {
        active,
        fade: true,
        blurRadius: surface?.blur?.enabled ? surface.blur.radius : 0,
        content,
    });
}

export function connectHighlightMaterial(settings, callback, owner) {
    for (const key of HIGHLIGHT_MATERIAL_KEYS)
        settings.connectObject(`changed::${key}`, callback, owner);
}
