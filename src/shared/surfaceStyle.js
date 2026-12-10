// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {gradientBackgroundStyle} from './gradientStyle.js';
import {surfaceTextCss} from './styleSurface.js';

// The default look of the popups. Each border is drawn by the stylesheet; it
// is listed here so every surface can share the same values.
export const THEME_SURFACE = Object.freeze({
    dark: Object.freeze({
        start: [42, 42, 47, 1],
        end: [30, 30, 34, 1],
        direction: 'vertical',
        border: [255, 255, 255, 0.1],
    }),
    light: Object.freeze({
        start: [249, 250, 253, 1],
        end: [230, 234, 242, 1],
        direction: 'vertical',
        border: [0, 0, 0, 0.12],
    }),
});

export const FLAT_PANEL_SURFACE = Object.freeze({
    dark: Object.freeze({
        start: [24, 24, 27, 1],
        end: [24, 24, 27, 1],
        direction: null,
        border: null,
    }),
    light: Object.freeze({
        start: [224, 229, 238, 1],
        end: [224, 229, 238, 1],
        direction: null,
        border: null,
    }),
});

function clamp(value, lower, upper) {
    return Math.min(Math.max(value, lower), upper);
}

export function parseColor(text) {
    const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+)(%?))?\s*\)$/i
        .exec(text.trim());
    if (rgb) {
        const alpha = rgb[4] === undefined
            ? 1
            : Number(rgb[4]) / (rgb[5] ? 100 : 1);
        return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3]), alpha];
    }

    const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(text.trim());
    if (!hex)
        return null;

    const digits = hex[1].length <= 4
        ? [...hex[1]].map(digit => digit + digit).join('')
        : hex[1];
    const channel = index => parseInt(digits.slice(index * 2, index * 2 + 2), 16);
    return [channel(0), channel(1), channel(2), digits.length === 8 ? channel(3) / 255 : 1];
}

export function withAlpha([red, green, blue, alpha], factor) {
    return [red, green, blue, clamp(alpha * factor, 0, 1)];
}

export function cssRgba([red, green, blue, alpha]) {
    return `rgba(${red}, ${green}, ${blue}, ${alpha.toFixed(3)})`;
}

// Cogl keeps 8-bit channels and drops the fraction, so a stored colour is
// rounded the same way and draws with the alpha the shell has always used.
export function settingsColor(settings, key) {
    const color = parseColor(settings.get_string(key));
    if (!color)
        return null;

    const [red, green, blue] = color.slice(0, 3).map(value => Math.trunc(clamp(value, 0, 255)));
    return [red, green, blue, Math.trunc(clamp(color[3], 0, 1) * 255) / 255];
}

export function settingsOpacity(settings, transparencyKey) {
    return 1 - clamp(settings.get_int(transparencyKey), 0, 100) / 100;
}

// The custom colour of a panel belongs to the text colour picked with it,
// which is the chosen panel theme even while the theme follows the system.
export function customPanelColorLight(settings) {
    return settings.get_string('panel-theme') === 'light';
}

// A solid fill also sets the gradient direction to none, because
// background-color alone keeps a gradient set by a stylesheet rule. The scale
// multiplies the alpha of every colour, so a gradient keeps its proportions.
// A surface without a background of its own (start null) keeps the one of
// the stylesheet.
export function surfaceCss(surface, {priority = '', scale = 1, borderWidth = true} = {}) {
    let style = '';
    if (surface.start) {
        const start = cssRgba(withAlpha(surface.start, scale));
        style += surface.direction
            ? gradientBackgroundStyle(
                surface.direction,
                start,
                cssRgba(withAlpha(surface.end, scale)),
                priority
            )
            : `background-gradient-direction: none${priority}; ` +
                `background-color: ${start}${priority}; `;
    }
    if (surface.border) {
        style += `border-color: ${cssRgba(withAlpha(surface.border, scale))}${priority}; `;
        if (borderWidth && surface.borderWidth !== null && surface.borderWidth !== undefined)
            style += `border-width: ${surface.borderWidth}px${priority}; border-style: solid${priority}; `;
    } else if (borderWidth && surface.borderWidth === 0) {
        style += `border-width: 0${priority}; `;
    }
    return style + surfaceTextCss(surface);
}
