// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {CORNER_RADIUS_KEYS} from './cornerRadius.js';
import {PADDING_KEYS} from './stylePadding.js';
import {EFFECT_FIELDS, readEffect} from './styleEffects.js';
import {NEUTRAL_ICON_COLOR} from './iconColor.js';
import {cardHoverEntries, ELEMENT_STYLE_FIELDS, elementStyleKey, placeDrawsField} from './elementStylePlaces.js';
import {gradientAxis} from './gradientAngle.js';
import {connectChangesOnce} from './settingsUtils.js';
import {parseColor, withAlpha} from './surfaceStyle.js';
import {parseTextAlign} from './textAlign.js';

// Reads the style of an element state place (see elementStylePlaces.js)
// from the settings that answer the style keys. A place without a style
// gives null: the element then keeps the look it had before.

const GETTERS = {b: 'get_boolean', s: 'get_string', i: 'get_int'};

function field(settings, placeId, name) {
    return settings[GETTERS[ELEMENT_STYLE_FIELDS[name][0]]](elementStyleKey(placeId, name));
}

export function elementStyleAssigned(settings, placeId) {
    return field(settings, placeId, 'assigned');
}

// The shadows of a place (see styleEffects.js), read whether or not the
// place draws a surface of its own.
export function elementEffects(settings, placeId) {
    return Object.fromEntries(EFFECT_FIELDS.map(name =>
        [name, placeDrawsField(placeId, name) ? readEffect(field(settings, placeId, name)) : null]));
}

export const NO_EFFECTS = Object.freeze(Object.fromEntries(EFFECT_FIELDS.map(name => [name, null])));

// Every key of the places, for change handlers.
function elementStyleKeys(placeIds) {
    return placeIds.flatMap(placeId =>
        Object.keys(ELEMENT_STYLE_FIELDS).map(name => elementStyleKey(placeId, name)));
}

// Calls back on a change of any of the places, their corners included,
// until the owner disconnects its handlers with disconnectObject.
export function connectElementStyles(settings, placeIds, callback, owner) {
    const shapeKeys = placeIds.flatMap(placeId => [CORNER_RADIUS_KEYS[placeId], PADDING_KEYS[placeId]]).filter(Boolean);
    connectChangesOnce(settings, [...elementStyleKeys(placeIds), ...shapeKeys], () => callback(), owner);
}

function color(text) {
    return parseColor(text) ?? [0, 0, 0, 1];
}

// The colour of a field whose source may be Icon Dominant; dominant gives
// the colour of the element's icon, or null. The key then holds the alpha
// the icon's colour is drawn with (stylePlaces.js:partColor).
function fieldColor(source, value, dominant) {
    return source === 'dominant' ? withAlpha(dominant() ?? NEUTRAL_ICON_COLOR, color(value)[3]) : color(value);
}

// The blur of the style of a place, whatever else the style draws.
export function elementBlur(settings, placeId) {
    return {
        enabled: field(settings, placeId, 'blurEnabled'),
        mode: field(settings, placeId, 'blurMode'),
        radius: field(settings, placeId, 'blurRadius'),
        opacity: field(settings, placeId, 'blurOpacity') / 100,
        unfilled: field(settings, placeId, 'bgSource') === 'none',
    };
}

// Whether the border of a place takes the color of its icon.
export function borderIsDominant(settings, placeId) {
    return field(settings, placeId, 'borderSource') === 'dominant';
}

export function elementBorder(settings, placeId, dominant = () => null) {
    const get = name => field(settings, placeId, name);
    if (!placeDrawsField(placeId, 'hasBorder') || !get('hasBorder'))
        return null;

    const base = fieldColor(get('borderSource'), get('border'), dominant);
    return {color: withAlpha(base, 1 - get('borderTransparency') / 100), width: get('borderWidth')};
}

// The surface of a place, shaped like resolveSurface() of surfaceStyle.js so
// surfaceCss() draws it, with the gradient angle and mid point besides the
// nearest direction of the theme engine. The dominant color, an [r, g, b, a]
// array, stands in for the colors whose source is the icon; without one they
// keep the color stored in the style.
export function elementSurface(settings, placeId, {dominant = null} = {}) {
    if (!elementStyleAssigned(settings, placeId))
        return null;

    const get = name => field(settings, placeId, name);
    const opacity = 1 - get('transparency') / 100;
    // dominant may be a function: the icon colour is looked up only for a
    // style that uses it.
    let dominantValue = typeof dominant === 'function' ? undefined : dominant;
    const dominantColor = () => (dominantValue === undefined ? (dominantValue = dominant() ?? null) : dominantValue);
    const sourceColor = (source, value) => fieldColor(source, value, dominantColor);
    const custom = get('bgSource') !== 'theme';
    const gradient = custom && get('hasGradient');
    const angle = get('angle');
    let start = custom ? withAlpha(sourceColor(get('bgSource'), get('bg')), opacity) : null;
    let end = gradient ? withAlpha(sourceColor(get('gradientSource'), get('gradient')), opacity) : start;
    let direction = null;
    if (gradient) {
        const axis = gradientAxis(angle);
        direction = axis.direction;
        if (axis.reversed)
            [start, end] = [end, start];
    }
    // A place that draws no border has no border keys.
    const border = elementBorder(settings, placeId, dominantColor);
    const translucent = custom && Math.min(start[3], end[3]) < 1;
    return {
        custom,
        start,
        end,
        direction,
        // The gradient as the style has it, for a renderer that draws any
        // angle; start and end above are already in the theme engine order.
        gradient: gradient ? {angle, midpoint: get('midpoint')} : null,
        border: border?.color ?? null,
        borderWidth: border?.width ?? 0,
        // Without a border of its own: whether the theme border shows.
        themeBorder: !border && (!placeDrawsField(placeId, 'themeBorder') || get('themeBorder')),
        translucent,
        // A place whose renderer draws no blur has no blur keys.
        blur: placeDrawsField(placeId, 'blurEnabled') ? {
            enabled: get('blurEnabled') && translucent && get('blurOpacity') > 0,
            mode: get('blurMode'),
            radius: get('blurRadius'),
            opacity: get('blurOpacity') / 100,
            // Drawn below a colour of None too, which paints nothing
            // (highlightBlur.js).
            unfilled: get('bgSource') === 'none',
        } : {enabled: false, mode: 'static', radius: 0, opacity: 1},
        text: elementText(settings, placeId, dominantColor),
    };
}

// The text of a place, also of a hover card place that has only its text
// in element keys (elementStylePlaces.js:CARD_HOVER_PLACES): the colour,
// null for the theme's, the theme text transparency, font and alignment.
export function elementText(settings, placeId, dominant = () => null) {
    const get = name => field(settings, placeId, name);
    return {
        color: get('hasText') ? fieldColor(get('textSource'), get('text'), dominant) : null,
        themeTransparency: get('themeTextTransparency'),
        // A place that draws no text, such as a close button, has no font key.
        font: placeDrawsField(placeId, 'font') ? get('font') : '',
        align: placeDrawsField(placeId, 'textAlign') ? get('textAlign') : '',
    };
}

// The alignment (textAlign.js:parseTextAlign) of a title on a card: its
// own, or while it has no style that of the text of the card, as text.
export function titleTextAlign(settings, titlePlace, cardAlign = '') {
    const own = field(settings, titlePlace, 'textAlign');
    return parseTextAlign(own || elementStyleAssigned(settings, titlePlace) ? own : cardAlign);
}

// The element keys of a hover card place (its text and border source),
// for change handlers.
export function cardHoverKeys(placeId) {
    return cardHoverEntries(placeId).map(([key]) => key);
}
