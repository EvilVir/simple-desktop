// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import St from 'gi://St';

import {highlightCss, paintSurfaceCss} from '../shared/gradientPaint.js';
import {placeRadius, placeRadiusCss, radiusCss} from '../shared/cornerRadius.js';
import {
    connectElementStyles, elementBorder, elementEffects, elementStyleAssigned, elementSurface, NO_EFFECTS,
    titleTextAlign,
} from '../shared/elementStyle.js';
import {syncStyleEffects} from '../shared/styleEffectPaint.js';
import {textShadowCss} from '../shared/styleEffects.js';
import {paddingCss, placePaddingCss, stylePaddingCss} from '../shared/stylePadding.js';
import {highlightFadeCss} from '../shared/highlightFadeDuration.js';
import {cssRgba, INSET_BORDER_FILL, needsGradientPaint, surfaceTextCss} from '../shared/surfaceStyle.js';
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

// The look of a window card or title from the surface of its style, else
// from fallback. bare says the theme fills nothing under the element (a
// title or a window preview card at rest): its border then draws over a
// transparent gradient when the style or fallback gives it no fill.
export function thumbnailSurfaceCss(actor, surface, fallback = null, {bare = false} = {}) {
    const background = surface?.custom
        ? paintSurfaceCss(actor, {...surface, insetBorder: surface.border, border: null, text: null})
        : highlightCss(actor, fallback);
    if (!surface)
        return background;

    if (surface.borderWidth <= 0 || needsGradientPaint(surface))
        return surface.custom ? background + 'border-color: transparent; ' : background;

    // A border alone, or one over a fill of alpha 0, would draw nothing
    // (fix list F31, F40, F42).
    const unseenFill = surface.custom
        ? !surface.direction && surface.start[3] === 0
        : bare && !background;
    // Drawing the border inside the card keeps the thumbnail's allocation.
    return background + (unseenFill ? INSET_BORDER_FILL : '') +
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
        // The border takes the size the thumbnail is given from a constraint.
        // That only stretches it from where the layout puts it, and the bin
        // of a preview puts a child that does not expand in its middle
        // (audit item N20), so it has the size of the thumbnail to begin
        // with too. It does not expand: Clutter passes expand up to the
        // parents, and the card row then took the spare height of the popup,
        // so a border of one state moved the other titles and the next row
        // (fix list F35).
        thumbnail._miniatureBorder = new St.Widget();
        for (const size of ['min-width', 'natural-width', 'min-height', 'natural-height'])
            thumbnail.bind_property(size, thumbnail._miniatureBorder, size, GObject.BindingFlags.SYNC_CREATE);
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

// Styles a title label from the style of its own place. Each text value
// and the text shadow the title's style does not set comes from
// fallbackText and fallbackEffects: the card and popup around it, the card
// winning (fix list F30, F38). With shapePlace, a title with states takes
// the corners and padding of that place's state (placeRadiusCss) instead
// of the two keys; themePadding is drawn while no style sets one. A minHeight, with the padding of the title, gives a
// vertically aligned title room to move in.
export function syncTitleStyle(settings, label, placeId,
    {radiusKey, paddingKey, shapePlace = null, fallbackText = '', fallbackEffects = NO_EFFECTS,
        popupText = '', popupTextShadow = null, themePadding = null, minHeight = 0}) {
    const surface = elementSurface(settings, placeId);
    const effects = elementEffects(settings, placeId);
    syncStyleEffects(label, effects);
    // The Text of the popup reaches its titles for every value the title
    // does not set itself (fix list F30, F38): surfaceTextCss writes only
    // the values a style sets, so the title's own come after the popup's. A
    // styled title takes nothing from its card.
    const look = thumbnailSurfaceCss(label, surface, null, {bare: true}) + popupText +
        (surface ? surfaceTextCss(surface) : fallbackText);
    const shape = shapePlace
        ? placeRadiusCss(settings, shapePlace) + (placePaddingCss(settings, shapePlace) || paddingCss(themePadding))
        : radiusCss(settings, radiusKey) + stylePaddingCss(settings, paddingKey);
    const style = look + shape +
        textShadowCss(effects.textShadow ?? (surface ? null : fallbackEffects.textShadow) ?? popupTextShadow);
    const setStyle = css => {
        if ((label.get_style() || null) !== (css || null))
            label.set_style(css || null);
    };
    setStyle(style);
    if (minHeight <= 0)
        return;
    // min-height leaves the padding of the label out, and counting it twice
    // made the row taller by it (audit item N19).
    const node = label.get_theme_node();
    const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
    setStyle(`${style}min-height: ${Math.max(0, minHeight - node.get_vertical_padding() / scale)}px; `);
}

// Whether a title is aligned vertically: by its own style, else, while it
// has none, by the card text it falls back to (syncTitleStyle).
export function titleAlignedVertically(settings, titlePlace, cardText = null) {
    return Boolean(titleTextAlign(settings, titlePlace, cardText?.align).valign);
}

const titleRoomWaits = new WeakMap();

function cancelTitleRoom(owner) {
    const wait = titleRoomWaits.get(owner);
    if (!wait)
        return;
    titleRoomWaits.delete(owner);
    owner.disconnect(wait.mapped);
    owner.disconnect(wait.destroy);
    if (wait.later)
        global.compositor.get_laters().remove(wait.later);
}

// A vertically aligned title moves in its row and in the gap below it (fix
// list F34, F41): the vertical content box holding the row drops its
// spacing, and apply(room, gap) gives the row that much more height (room,
// in logical pixels) while what sits beside the title keeps its own, so
// neither the row nor anything below it moves. apply(0, 0) takes it back.
// The gap and the row are measured with the theme, which St gives the
// labels of the card (owner) only once it is shown, so before that the
// room waits for the first redraw after it is mapped.
export function syncTitleRoom(owner, content, row, aligned, apply) {
    cancelTitleRoom(owner);
    if (content.get_style())
        content.set_style(null);
    apply(0, 0);
    if (!aligned)
        return;
    if (!owner.mapped) {
        const wait = {later: 0};
        wait.destroy = owner.connect('destroy', () => cancelTitleRoom(owner));
        wait.mapped = owner.connect('notify::mapped', () => {
            if (!owner.mapped || wait.later)
                return;
            wait.later = global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, () => {
                wait.later = 0;
                syncTitleRoom(owner, content, row, aligned, apply);
                return GLib.SOURCE_REMOVE;
            });
        });
        titleRoomWaits.set(owner, wait);
        return;
    }

    const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
    const gap = Math.round(content.get_theme_node().get_length('spacing') / scale);
    if (!gap)
        return;
    content.set_style('spacing: 0px;');
    apply(row.get_preferred_height(-1)[1] / scale + gap, gap);
}

// The text a popup gives the titles of its cards: its text values and its
// text shadow, below those of the card (syncTitleStyle).
export function popupTitleText(surface, textShadow) {
    return {css: surface?.text ? surfaceTextCss(surface) : '', textShadow: textShadow ?? null};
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
    // Without a surface this takes the gradient off that a style painted
    // (audit item N21).
    const style = thumbnailSurfaceCss(button, surface) +
        (surface ? surfaceTextCss({text: {color: surface.text.color}}) : '');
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
