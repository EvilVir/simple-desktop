// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import St from 'gi://St';

import {cssRgba, INSET_BORDER_FILL, needsGradientPaint, surfaceTextCss} from '../shared/surfaceStyle.js';
import {thumbnailSurfaceCss} from '../windowSwitching/windowThumbnailStyle.js';

function clearSurface(surface) {
    return surface.custom && !surface.gradient && !surface.blur.enabled &&
        Math.max(surface.start[3], surface.end[3]) === 0;
}

// The width of the real border itemSurfaceCss draws for surface (with the
// same realBorder), or null where the item keeps the border width of the
// theme. Without realBorder only a border over the theme background or over
// Background off is a real one; a border over a fill is an inset line.
export function realBorderWidth(surface, {realBorder = true} = {}) {
    if (!surface?.border)
        return null;
    if (!surface.custom || clearSurface(surface))
        return surface.borderWidth;
    return realBorder && !needsGradientPaint(surface) ? surface.borderWidth : null;
}

// realBorder draws the border of a fill as a real border too, as without a
// fill, so an item whose states differ in their fill keeps its size.
// frameBorder is the realBorderWidth of the item at rest (Normal): a state
// with another border draws it inside that frame, so a border that only one
// state has cannot resize the item under the pointer (fix list F48).
// bare says the theme fills nothing under the item in this state.
export function itemSurfaceCss(actor, surface, {realBorder = false, frameBorder, bare = false} = {}) {
    const own = realBorderWidth(surface, {realBorder});
    const keepFrame = frameBorder !== undefined && own !== frameBorder;
    if (!surface)
        return thumbnailSurfaceCss(actor, null) + (keepFrame ? frameCss(frameBorder) : '');

    // Background off clears the theme background and keeps the real border.
    const clear = clearSurface(surface);
    const filledBorder = realBorder && surface.custom && !clear && surface.border && !needsGradientPaint(surface);
    const background = clear
        ? thumbnailSurfaceCss(actor, null) + 'background-color: transparent; '
        : thumbnailSurfaceCss(actor, !surface.custom ? null : filledBorder ? {...surface, borderWidth: 0} : surface);
    let border = (!surface.custom || clear || filledBorder) && surface.border
        ? `border: ${surface.borderWidth}px solid ${cssRgba(surface.border)}; `
        : '';
    if (clear && !surface.border)
        border = 'border-color: transparent; ';
    if (keepFrame) {
        // Over Background off, or a theme background that fills nothing, and
        // a frame without width St would not draw the inset line
        // (surfaceStyle.js:INSET_BORDER_FILL; the tray items and the running
        // rows of the Start menu drew none, fix list F64, F48).
        const unseen = own && (clear || bare && !surface.custom) && !(frameBorder > 0);
        border = frameCss(frameBorder) + (own
            ? (unseen ? INSET_BORDER_FILL : '') + `box-shadow: inset 0 0 0 ${own}px ${cssRgba(surface.border)}; `
            : '');
    }
    return background + border + surfaceTextCss(surface);
}

// A transparent real border of the width the item has at rest (null: the
// theme's).
function frameCss(width) {
    return (width === null ? '' : `border-width: ${width}px; `) + 'border-color: transparent; ';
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
