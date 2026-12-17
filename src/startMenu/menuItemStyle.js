// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import St from 'gi://St';

import {cssRgba, surfaceTextCss} from '../shared/surfaceStyle.js';
import {thumbnailSurfaceCss} from '../windowSwitching/windowThumbnailStyle.js';

export function itemSurfaceCss(actor, surface) {
    if (!surface)
        return thumbnailSurfaceCss(actor, null);

    const background = thumbnailSurfaceCss(actor, surface.custom ? surface : null);
    const border = !surface.custom && surface.border
        ? `border: ${surface.borderWidth}px solid ${cssRgba(surface.border)}; `
        : '';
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
