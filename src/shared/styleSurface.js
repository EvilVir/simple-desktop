// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {COLOR_SOURCE} from './styles.js';
import {cssRgba, parseColor, withAlpha} from './surfaceStyle.js';

// The accent colours GNOME offers, as libadwaita draws them.
const ACCENT_COLORS = Object.freeze({
    blue: [53, 132, 228, 1],
    teal: [33, 144, 164, 1],
    green: [58, 148, 74, 1],
    yellow: [200, 136, 0, 1],
    orange: [237, 91, 0, 1],
    red: [230, 45, 66, 1],
    pink: [213, 97, 153, 1],
    purple: [145, 65, 172, 1],
    slate: [111, 131, 150, 1],
});

export function accentColor(name) {
    return ACCENT_COLORS[name] ?? ACCENT_COLORS.blue;
}

function opacity(transparency) {
    return 1 - Math.min(Math.max(transparency, 0), 100) / 100;
}

// Cogl keeps 8-bit channels and drops the fraction, so a colour is rounded
// the same way and draws with the alpha the shell would use.
function channels(text) {
    const color = parseColor(text);
    if (!color)
        return null;

    const [red, green, blue] = color.slice(0, 3).map(value =>
        Math.trunc(Math.min(Math.max(value, 0), 255)));
    return [red, green, blue, Math.trunc(Math.min(Math.max(color[3], 0), 1) * 255) / 255];
}

// The colour a source gives, or null for the colour of the theme. Without
// an icon to take its colour from, the dominant colour is the accent one.
function sourceColor(source, custom, context) {
    switch (source) {
    case COLOR_SOURCE.CUSTOM:
        return channels(custom);
    case COLOR_SOURCE.DOMINANT:
        return context.dominant ?? context.accent ?? accentColor();
    case COLOR_SOURCE.ACCENT:
        return context.accent ?? accentColor();
    default:
        return null;
    }
}

// What a style draws on an element, in the shape every renderer reads:
// background start and end colours with their gradient direction, the
// border, the blur and the text. The fallback is the look of the theme for
// a background left to it, {dark, light} of {start, end, direction}, or
// null when the theme look of the element is its stylesheet. The opacity
// replaces the transparency of the style, for example while dynamic
// transparency is active. A null style returns null: the element keeps its
// original look.
export function styleSurface(style, {
    light = false,
    accent = null,
    dominant = null,
    fallback = null,
    opacity: opacityOverride = null,
} = {}) {
    if (!style)
        return null;

    const context = {accent, dominant};
    const {background, border, text} = style;
    const factor = opacityOverride ?? opacity(background.transparency);
    const color = sourceColor(background.source, background.color, context);
    let start = null, end = null, direction = null;
    if (color) {
        const gradient = background.gradient.enabled
            ? sourceColor(background.gradient.source, background.gradient.color, context)
            : null;
        start = withAlpha(color, factor);
        end = gradient ? withAlpha(gradient, factor) : start;
        direction = gradient ? background.gradient.direction : null;
    } else if (fallback) {
        const theme = fallback[light ? 'light' : 'dark'];
        start = withAlpha(theme.start, factor);
        end = withAlpha(theme.end, factor);
        direction = theme.direction;
    }

    const borderColor = sourceColor(border.source, border.color, context);
    const textColor = sourceColor(text.source, text.color, context);
    const translucent = start !== null && Math.min(start[3], end[3]) < 1;
    return {
        custom: Boolean(color),
        start,
        end,
        direction,
        border: borderColor && border.width > 0
            ? withAlpha(borderColor, opacity(border.transparency))
            : null,
        borderWidth: borderColor ? border.width : null,
        translucent,
        blur: {
            enabled: style.blur.enabled && translucent,
            mode: style.blur.mode,
            radius: style.blur.radius,
        },
        text: {
            color: textColor && withAlpha(textColor, opacity(text.transparency)),
            font: style.font,
        },
    };
}

// The CSS of a font of a style. Only the fields it sets are declared.
export function fontCss(font) {
    if (!font)
        return '';

    let style = '';
    if (font.family)
        style += `font-family: "${font.family.replace(/["\\]/g, '\\$&')}"; `;
    if (font.size)
        style += `font-size: ${font.size}pt; `;
    if (font.weight)
        style += `font-weight: ${font.weight}; `;
    if (font.italic)
        style += 'font-style: italic; ';
    return style;
}

// The text colour and font a surface gives the text inside it.
export function surfaceTextCss(surface) {
    let style = '';
    if (surface?.text?.color)
        style += `color: ${cssRgba(surface.text.color)}; `;
    return style + fontCss(surface?.text?.font);
}
