// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';

import {highlightCss, paintSurfaceCss} from '../shared/gradientPaint.js';
import {elementEffects, elementStyleAssigned, elementSurface, NO_EFFECTS} from '../shared/elementStyle.js';
import {highlightFadeCss} from '../shared/highlightFadeDuration.js';
import {cssRgba, needsGradientPaint} from '../shared/surfaceStyle.js';

// While any state of an item has a style, every change between its states
// fades, also into and out of the states that keep the theme look.
export function stateFadeCss(settings, placeIds) {
    return placeIds.some(placeId => elementStyleAssigned(settings, placeId)) ? highlightFadeCss() : '';
}

// The place of the state a window card shows, or null while the highlight
// of the switcher draws it.
export function thumbnailPlace(places, window, {pressed, highlighted}) {
    if (!pressed && highlighted)
        return null;

    return pressed ? places.pressed :
        (window.demands_attention || window.urgent ? places.attention : places.rest);
}

// The shadows of the state a window card shows.
export function thumbnailEffects(settings, places, window, state) {
    const place = thumbnailPlace(places, window, state);
    return place ? elementEffects(settings, place) : NO_EFFECTS;
}

export function thumbnailSurface(settings, places, window, {pressed, highlighted, getDominant}) {
    const place = thumbnailPlace(places, window, {pressed, highlighted});
    if (!place || !elementStyleAssigned(settings, place))
        return null;

    return elementSurface(settings, place, {dominant: getDominant()});
}

export function thumbnailSurfaceCss(actor, surface, fallback = null) {
    const background = surface?.custom
        ? paintSurfaceCss(actor, {...surface, insetBorder: surface.border, border: null, text: null})
        : highlightCss(actor, fallback);
    if (!surface)
        return background;

    if (surface.borderWidth <= 0 || needsGradientPaint(surface))
        return surface.custom ? background + 'border-color: transparent; ' : background;

    // Drawing the border inside the card keeps the thumbnail's allocation.
    return background +
        `border-color: transparent; box-shadow: inset 0 0 0 ${surface.borderWidth}px ${cssRgba(surface.border)}; `;
}

export function watchThumbnailPress(button, onChanged, owner) {
    // St.Button also reports presses from the keyboard. Leave keyboard
    // activation to the existing focus and selection styles.
    button.connectObject('notify::pressed', () => {
        onChanged(button.pressed &&
            Clutter.get_current_event()?.type() === Clutter.EventType.BUTTON_PRESS);
    }, owner);
}
