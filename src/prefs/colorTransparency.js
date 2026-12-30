// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The transparency of a color of a style, for its one slider. A style keeps
// it where the color is: a Custom color in its alpha, Icon Dominant and Accent,
// which have no color of their own to hold it, in colorTransparency. A border,
// a text or a shadow has nothing else to fade, so it has only its Transparency
// (whole): the slider shows that with what the color holds, and moving it
// keeps all of it in the Transparency. Showing a style changes nothing in it.

import {COLOR_SOURCE, FADED_COLOR_SOURCES} from '../shared/styles.js';
import {withDrawnTransparency} from '../shared/stylePlaces.js';
import {parseColor} from '../shared/surfaceStyle.js';

// A shadow of its own color holds no source (styleEffects.js:normalizeEffect).
export const sourceOf = field => field.source ?? COLOR_SOURCE.CUSTOM;

const percent = alpha => Math.round((1 - Math.min(alpha, 1)) * 100);

function alphaOf(text) {
    return Math.min(parseColor(text)?.[3] ?? 1, 1);
}

// The channels of a color with an alpha in place of its own.
function withChannelsOf(text, alpha) {
    const color = parseColor(text);
    if (!color || color[3] === alpha)
        return text;
    const channels = color.slice(0, 3).join(',');
    return alpha === 1 ? `rgb(${channels})` : `rgba(${channels},${alpha})`;
}

export function withTextTransparency(text, transparency) {
    const opaque = withChannelsOf(text, 1);
    return transparency ? withDrawnTransparency(opaque, transparency) : opaque;
}

export function sameChannels(a, b) {
    const [first, second] = [a, b].map(text => parseColor(text)?.slice(0, 3).join());
    return first === second;
}

// The alpha the color itself holds.
function ownAlpha(field) {
    const source = sourceOf(field);
    if (source === COLOR_SOURCE.CUSTOM)
        return alphaOf(field.color);
    return FADED_COLOR_SOURCES.includes(source) ? 1 - (field.colorTransparency ?? 0) / 100 : 1;
}

export function fieldAlpha(field, whole) {
    return ownAlpha(field) * (whole ? 1 - field.transparency / 100 : 1);
}

export function fieldTransparency(field, whole) {
    return percent(fieldAlpha(field, whole));
}

function setColorTransparency(field, value) {
    if (value)
        field.colorTransparency = value;
    else
        delete field.colorTransparency;
}

export function setFieldTransparency(field, value, whole) {
    const own = whole ? 0 : value;
    if (whole)
        field.transparency = value;
    if (sourceOf(field) === COLOR_SOURCE.CUSTOM)
        field.color = withTextTransparency(field.color, own);
    else if (FADED_COLOR_SOURCES.includes(sourceOf(field)))
        setColorTransparency(field, own);
}

// Takes a color of the dialog, which starts from the alpha the field shows: a
// new alpha goes to the slider, the same one stays where it is.
export function pickFieldColor(field, text, whole) {
    const alpha = alphaOf(text);
    if (!whole) {
        field.color = text;
    } else if (Math.abs(alpha - fieldAlpha(field, whole)) < 0.002) {
        field.color = withChannelsOf(text, ownAlpha(field));
    } else {
        field.transparency = percent(alpha);
        field.color = withChannelsOf(text, 1);
    }
}

// Another source keeps the transparency the slider shows, and going back
// without a change brings back exactly what the first one held. memory is an
// object the caller keeps while the page is open.
export function switchFieldSource(field, source, memory, whole) {
    const from = sourceOf(field);
    const untouched = field.color === memory.color;
    if (from !== COLOR_SOURCE.NONE) {
        memory.value = fieldTransparency(field, whole);
        memory[from] = {...field, value: memory.value};
    }
    field.source = source;
    const {value} = memory;
    if (source !== COLOR_SOURCE.NONE && value !== undefined) {
        const kept = memory[source];
        if (kept?.value === value) {
            if (untouched)
                field.color = kept.color;
            setColorTransparency(field, kept.colorTransparency);
            if (whole)
                field.transparency = kept.transparency;
        }
        if (fieldTransparency(field, whole) !== value)
            setFieldTransparency(field, value, whole);
    }
    memory.color = field.color;
}

// A hidden custom color is not a change, and its alpha is one of the slider.
export function fieldColorChanged(field, original) {
    return sourceOf(field) !== sourceOf(original) ||
        (sourceOf(field) === COLOR_SOURCE.CUSTOM && !sameChannels(field.color, original.color));
}

export function restoreFieldColor(field, original, whole) {
    if (sourceOf(field) === sourceOf(original)) {
        field.color = withChannelsOf(original.color, alphaOf(field.color));
        return;
    }
    // A Transparency of the theme's color is not one of this color.
    if (whole && sourceOf(field) !== COLOR_SOURCE.THEME)
        field.transparency = original.transparency;
    field.source = sourceOf(original);
    field.color = original.color;
    setColorTransparency(field, original.colorTransparency);
}

export function fieldTransparencyChanged(field, original, whole) {
    if (sourceOf(field) !== sourceOf(original))
        return fieldTransparency(field, whole) !== fieldTransparency(original, whole);
    return Math.abs(ownAlpha(field) - ownAlpha(original)) > 0.0005 ||
        (whole && field.transparency !== original.transparency);
}

export function restoreFieldTransparency(field, original, whole) {
    if (sourceOf(field) !== sourceOf(original)) {
        setFieldTransparency(field, fieldTransparency(original, whole), whole);
        return;
    }
    if (whole)
        field.transparency = original.transparency;
    if (sourceOf(field) === COLOR_SOURCE.CUSTOM)
        field.color = sameChannels(field.color, original.color) ? original.color
            : withChannelsOf(field.color, alphaOf(original.color));
    else
        setColorTransparency(field, original.colorTransparency);
}
