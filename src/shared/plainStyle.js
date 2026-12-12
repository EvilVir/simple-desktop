// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {fontDescriptionStyle} from './fontStyle.js';
import {DEFAULT_GRADIENT_ANGLE, DEFAULT_GRADIENT_MIDPOINT} from './gradientAngle.js';
import {cssRgba, resolveSurface, surfaceCss} from './surfaceStyle.js';

// A place drawn with a plain style: a background, a border and text, with
// no blur and one look for both themes. Its keys start with a prefix.

// The type and value of each key while the place has no style. The keys are
// read only while a style is assigned.
const FIELD_DEFAULTS = Object.freeze({
    'style-override': ['b', false],
    'custom-color-enabled': ['b', false],
    'color': ['s', 'rgb(255,255,255)'],
    'gradient-enabled': ['b', false],
    'gradient-color': ['s', 'rgb(255,255,255)'],
    'gradient-direction': ['s', 'vertical'],
    'gradient-angle': ['i', DEFAULT_GRADIENT_ANGLE],
    'gradient-midpoint': ['i', DEFAULT_GRADIENT_MIDPOINT],
    'transparency': ['i', 0],
    'border-custom-color-enabled': ['b', false],
    'border-color': ['s', 'rgb(255,255,255)'],
    'border-transparency': ['i', 0],
    'border-width': ['i', 1],
    'text-color-enabled': ['b', false],
    'text-color': ['s', 'rgb(255,255,255)'],
    'font': ['s', ''],
});

// The field of a style each key takes.
const STYLE_FIELDS = Object.freeze({
    'style-override': 'assigned',
    'custom-color-enabled': 'hasBg',
    'color': 'bg',
    'gradient-enabled': 'hasGradient',
    'gradient-color': 'gradient',
    'gradient-direction': 'direction',
    'transparency': 'transparency',
    'border-custom-color-enabled': 'hasBorder',
    'border-color': 'border',
    'border-transparency': 'borderTransparency',
    'border-width': 'borderWidth',
    'text-color-enabled': 'hasText',
    'text-color': 'text',
    'font': 'font',
});

export function plainStyleKeyDefaults(prefix) {
    return Object.entries(FIELD_DEFAULTS).map(([field, value]) => [`${prefix}-${field}`, value]);
}

export function plainStyleKeys(prefix) {
    return Object.keys(FIELD_DEFAULTS).map(field => `${prefix}-${field}`);
}

// The [key, field] entries of a style place.
export function plainStyleEntries(prefix) {
    return Object.entries(STYLE_FIELDS).map(([field, styleField]) => [`${prefix}-${field}`, styleField]);
}

function surfaceKeys(prefix) {
    return Object.freeze({
        customEnabled: `${prefix}-custom-color-enabled`,
        color: `${prefix}-color`,
        gradientEnabled: `${prefix}-gradient-enabled`,
        gradientColor: `${prefix}-gradient-color`,
        direction: `${prefix}-gradient-direction`,
        transparency: `${prefix}-transparency`,
        borderCustomEnabled: `${prefix}-border-custom-color-enabled`,
        borderColor: `${prefix}-border-color`,
        borderTransparency: `${prefix}-border-transparency`,
        borderWidth: `${prefix}-border-width`,
        textEnabled: `${prefix}-text-color-enabled`,
        text: `${prefix}-text-color`,
        font: `${prefix}-font`,
    });
}

// A style with the background of the theme keeps the background of the
// theme and still draws its border and text.
const KEEP_BACKGROUND = Object.freeze({
    dark: {start: [0, 0, 0, 0], end: [0, 0, 0, 0], direction: null},
    light: {start: [0, 0, 0, 0], end: [0, 0, 0, 0], direction: null},
});

// The surface of the style of the place, or null while it has none.
export function plainStyleSurface(settings, prefix) {
    if (!settings.get_boolean(`${prefix}-style-override`))
        return null;

    return resolveSurface(settings, surfaceKeys(prefix), {fallback: KEEP_BACKGROUND});
}

export function plainTextCss(surface) {
    let css = '';
    if (surface.text.color)
        css += `color: ${cssRgba(surface.text.color)}; `;
    if (surface.text.font)
        css += fontDescriptionStyle(surface.text.font);
    return css;
}

export function plainStyleCss(surface, {painted = false} = {}) {
    let css = surface.custom
        ? surfaceCss({...surface, border: null, text: null}, {painted})
        : '';
    if (surface.border) {
        css += `border-color: ${cssRgba(surface.border)}; ` +
            `border-width: ${surface.borderWidth}px; border-style: solid; `;
    }
    return css + plainTextCss(surface);
}
