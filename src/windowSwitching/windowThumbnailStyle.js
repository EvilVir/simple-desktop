// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import St from 'gi://St';

import {highlightCss, paintSurfaceCss} from '../shared/gradientPaint.js';
import {placeRadius, placeRadiusCss, radiusCss} from '../shared/cornerRadius.js';
import {
    connectElementStyles, elementBorder, elementEffects, elementStyleAssigned, elementSurface, NO_EFFECTS,
} from '../shared/elementStyle.js';
import {syncStyleEffects} from '../shared/styleEffectPaint.js';
import {textShadowCss} from '../shared/styleEffects.js';
import {placePaddingCss, stylePaddingCss} from '../shared/stylePadding.js';
import {highlightFadeCss} from '../shared/highlightFadeDuration.js';
import {cssRgba, needsGradientPaint, surfaceTextCss} from '../shared/surfaceStyle.js';
import {clipPreviewThumbnail} from '../taskbar/previewThumbnailClip.js';

const MINIATURE_CLIP_EFFECT = 'simple-taskbar-preview-round-clip';
const CLOSE_STYLED_FILL_CLASS = 'simple-taskbar-preview-close-styled-fill';
const ICON_ALIGN = {start: Clutter.ActorAlign.START, center: Clutter.ActorAlign.CENTER, end: Clutter.ActorAlign.END};

export function thumbnailIcon(settings, keys, app) {
    if (!settings.get_boolean(keys.visible))
        return null;

    const size = settings.get_int(keys.size);
    const actor = app ? app.create_icon_texture(size)
        : new St.Icon({icon_name: 'application-x-executable-symbolic', icon_size: size});
    if (settings.get_string(keys.position) !== 'preview')
        return {actor, overPreview: false};

    actor.set({
        x_align: ICON_ALIGN[settings.get_string(keys.horizontal)] ?? Clutter.ActorAlign.CENTER,
        y_align: ICON_ALIGN[settings.get_string(keys.vertical)] ?? Clutter.ActorAlign.END,
        x_expand: true,
        y_expand: true,
    });
    return {actor, overPreview: true};
}

// While any state of an item has a style, every change between its states
// fades, also into and out of the states that keep the theme look.
export function stateFadeCss(settings, placeIds) {
    return placeIds.some(placeId => elementStyleAssigned(settings, placeId)) ? highlightFadeCss() : '';
}

// The place of the state a window card shows, or null while the highlight
// of the switcher draws it.
export function thumbnailPlace(places, window, state) {
    switch (thumbnailState(window, state)) {
    case 'normal':
        return places.rest;
    case 'hover':
        return null;
    case 'pressed':
        return places.pressed;
    case 'attention':
        return places.attention;
    }
}

export function thumbnailState(window, {pressed, highlighted}) {
    if (pressed)
        return 'pressed';
    if (highlighted)
        return 'hover';
    return window.demands_attention || window.urgent ? 'attention' : 'normal';
}

// The place whose corners and padding a window card shows: a highlighted
// card is drawn by the highlight place of its popup.
export function thumbnailShapePlace(places, window, state, highlightPlace) {
    return thumbnailPlace(places, window, state) ?? highlightPlace;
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

    return elementSurface(settings, place, {dominant: getDominant});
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

// Styles a window miniature: padding, corners, effects, border and the
// rounded clip of the window. Alt-Tab (frameShape) pads the host and rounds
// the window frame inside it, whose size follows the window, so its clip is
// renewed on a new size too. The hover preview rounds the host and its
// thumbnail has a fixed size, so only a new radius renews the clip.
export function syncMiniatureStyle(settings, host, shape, place, fallbackRadius, dominant, frameShape = false) {
    const radius = placeRadius(settings, place, fallbackRadius);
    const padding = placePaddingCss(settings, place);
    const corners = `border-radius: ${radius}px;`;
    if (frameShape) {
        if ((host.get_style() || null) !== (padding || null))
            host.set_style(padding || null);
        if (shape.get_style() !== corners)
            shape.set_style(corners);
        syncStyleEffects(host, elementEffects(settings, place), shape);
    } else {
        host.set_style(`${corners} ${padding}`);
        syncStyleEffects(host, elementEffects(settings, place));
    }
    syncMiniatureBorder(settings, shape, place, radius, dominant);

    const [width, height] = shape.get_size();
    const clip = frameShape && radius ? `${radius} ${width} ${height}` : radius;
    if (clip === shape._miniatureClip)
        return;

    shape._miniatureClip = clip;
    shape.remove_effect_by_name(MINIATURE_CLIP_EFFECT);
    if (radius)
        clipPreviewThumbnail(shape, width, height, radius);
}

// Draw above the clone so the border is visible even at zero padding.
// The border stays inside the clipped image and leaves its allocation alone.
function syncMiniatureBorder(settings, thumbnail, placeId, radius, dominant) {
    const border = elementBorder(settings, placeId, dominant);
    if (!border) {
        thumbnail._miniatureBorder?.destroy();
        thumbnail._miniatureBorder = null;
        return;
    }

    if (!thumbnail._miniatureBorder) {
        thumbnail._miniatureBorder = new St.Widget({
            x_expand: true,
            y_expand: true,
        });
        // The Alt-Tab window lays its children out at their own size, so the
        // border takes the size of the thumbnail from a constraint.
        thumbnail._miniatureBorder.add_constraint(new Clutter.BindConstraint({
            source: thumbnail,
            coordinate: Clutter.BindCoordinate.SIZE,
        }));
        thumbnail.add_child(thumbnail._miniatureBorder);
    }
    const style = `border: ${border.width}px solid ${cssRgba(border.color)}; border-radius: ${radius}px;`;
    if (thumbnail._miniatureBorder.get_style() !== style)
        thumbnail._miniatureBorder.set_style(style);
}

// Styles a title label from the style of its own place. Without a look
// there (no style, or one of only shape or shadows) it keeps the text the
// card or popup around it gives, and the card's text shadow unless it has
// one; with a look, its own state's or the one it inherits, it draws only
// the text shadow of that style, as an app label does. With shapePlace, a
// title with states takes the corners and padding of that place's state
// (placeRadiusCss) instead of the two keys. A minHeight gives a vertically
// aligned title room to move in.
export function syncTitleStyle(settings, label, placeId,
    {radiusKey, paddingKey, shapePlace = null, fallbackText = '', fallbackEffects = NO_EFFECTS, minHeight = 0}) {
    const surface = elementSurface(settings, placeId);
    const effects = elementEffects(settings, placeId);
    syncStyleEffects(label, effects);
    const look = surface
        ? thumbnailSurfaceCss(label, surface) + surfaceTextCss(surface)
        : thumbnailSurfaceCss(label, null) + fallbackText;
    const shape = shapePlace
        ? placeRadiusCss(settings, shapePlace) + placePaddingCss(settings, shapePlace)
        : radiusCss(settings, radiusKey) + stylePaddingCss(settings, paddingKey);
    const style = look + shape +
        textShadowCss(effects.textShadow ?? (surface ? null : fallbackEffects.textShadow)) +
        (minHeight > 0 ? `min-height: ${minHeight}px; ` : '');
    if ((label.get_style() || null) !== (style || null))
        label.set_style(style || null);
}

// The corner of a window card the close button sits in, and its offsets
// from there in pixels (positive moves right and down, as the badge's).
export function closeButtonCorner(settings, keys) {
    const position = settings.get_string(keys.position);
    return {
        left: position.endsWith('-left'),
        bottom: position.startsWith('bottom-'),
        offsetX: settings.get_int(keys.offsetX),
        offsetY: settings.get_int(keys.offsetY),
    };
}

// Aligns a close button (or the bin holding it) in its corner of the card
// it is laid out in, moved by the offsets.
export function alignCloseButton(actor, corner) {
    actor.x_align = corner.left ? Clutter.ActorAlign.START : Clutter.ActorAlign.END;
    actor.y_align = corner.bottom ? Clutter.ActorAlign.END : Clutter.ActorAlign.START;
    actor.translation_x = corner.offsetX;
    actor.translation_y = corner.offsetY;
}

// Styles a close button from the place of its state: the background and
// border of the style, and its text colour on the icon. Without a style
// the button keeps the theme look, hover included.
export function syncCloseButtonStyle(settings, button, places) {
    const place = button.hover ? places.hover : places.normal;
    const surface = elementSurface(settings, place);
    const style = surface ? thumbnailSurfaceCss(button, surface) + surfaceTextCss({text: {color: surface.text.color}}) : '';
    if ((button.get_style() || null) !== (style || null))
        button.set_style(style || null);
    // The stylesheet's white hover icon belongs to its red hover fill: over
    // a fill of the style the theme icon keeps its colour at rest.
    if (surface?.custom && !surface.text.color)
        button.add_style_class_name(CLOSE_STYLED_FILL_CLASS);
    else
        button.remove_style_class_name(CLOSE_STYLED_FILL_CLASS);
    // St draws the theme colour of a symbolic icon without the text
    // transparency of labels (themeTextOpacity.js), so the icon fades here.
    const transparency = surface && !surface.text.color ? surface.text.themeTransparency : 0;
    if (button.child)
        button.child.opacity = Math.round(255 * (1 - transparency / 100));
}

// Restyles a close button when its hover changes or one of its places does.
export function watchCloseButtonStyle(settings, button, places) {
    const sync = () => syncCloseButtonStyle(settings, button, places);
    button.connect('notify::hover', sync);
    connectElementStyles(settings, Object.values(places), sync, button);
    // The routed settings do not follow the destruction of an owner.
    button.connect('destroy', () => settings.disconnectObject(button));
    sync();
}
