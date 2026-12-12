// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import St from 'gi://St';

import {surfaceTextCss} from '../shared/surfaceStyle.js';
import {thumbnailSurfaceCss} from '../windowSwitching/windowThumbnailStyle.js';

export function itemSurfaceCss(actor, surface) {
    return thumbnailSurfaceCss(actor, surface) + (surface ? surfaceTextCss(surface) : '');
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
