// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import St from 'gi://St';

import {cssRgba, surfaceTextCss} from '../shared/surfaceStyle.js';
import {thumbnailSurfaceCss} from '../windowSwitching/windowThumbnailStyle.js';

export function itemSurfaceCss(actor, surface) {
    if (!surface)
        return thumbnailSurfaceCss(actor, null);

    // Background off clears the theme background and keeps the real border.
    const clear = surface.custom && !surface.gradient && !surface.blur.enabled &&
        Math.max(surface.start[3], surface.end[3]) === 0;
    const background = clear
        ? thumbnailSurfaceCss(actor, null) + 'background-color: transparent; '
        : thumbnailSurfaceCss(actor, surface.custom ? surface : null);
    let border = (!surface.custom || clear) && surface.border
        ? `border: ${surface.borderWidth}px solid ${cssRgba(surface.border)}; `
        : '';
    if (clear && !surface.border)
        border = 'border-color: transparent; ';
    return background + border + surfaceTextCss(surface);
}

export function pointerState(actor, pressed) {
    if (pressed)
        return 'Pressed';
    return actor.hover || actor.has_style_pseudo_class('selected') ||
        actor.has_style_pseudo_class('focus')
        ? 'Hover'
        : 'Rest';
}

export function setItemStyle(actor, style) {
    if ((actor.get_style() || null) !== (style || null))
        actor.set_style(style || null);
}

export function itemLabels(actor) {
    if (actor instanceof St.Label)
        return [actor];
    return actor.get_children().flatMap(itemLabels);
}
