// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {gradientBackgroundStyle} from './gradientStyle.js';

export const TASKBAR_HIGHLIGHT_STYLE = Object.freeze({
    GLASS: 'glass',
    CLASSIC: 'classic',
});

export const HIGHLIGHT_SIZE_SETTINGS = Object.freeze({
    followIcon: 'taskbar-highlight-size-follow-icon',
    enabled: 'taskbar-highlight-size-enabled',
    size: 'taskbar-highlight-size',
});

export const HIGHLIGHT_SIZE_SETTING_KEYS = Object.freeze(
    Object.values(HIGHLIGHT_SIZE_SETTINGS)
);

export const HIGHLIGHT_LENGTH_SETTINGS = Object.freeze({
    enabled: 'taskbar-highlight-length-enabled',
    size: 'taskbar-highlight-length',
});

export const HIGHLIGHT_LENGTH_SETTING_KEYS = Object.freeze(
    Object.values(HIGHLIGHT_LENGTH_SETTINGS)
);

export const CLASSIC_HIGHLIGHT_SETTINGS = Object.freeze({
    hoverEnabled: 'classic-highlight-appicon-hover',
    borderRadius: 'classic-highlight-appicon-hover-border-radius',
    hoverOpacity: 'classic-highlight-appicon-hover-opacity',
    pressedOpacity: 'classic-highlight-appicon-pressed-opacity',
    focusEnabled: 'classic-focus-highlight',
    focusDominant: 'classic-focus-highlight-dominant',
    focusOpacity: 'classic-focus-highlight-opacity',
});

export const HIGHLIGHT_APPEARANCE_SETTINGS = Object.freeze({
    customEnabled: 'highlight-custom-color-enabled',
    color: 'highlight-color',
    gradientEnabled: 'highlight-gradient-enabled',
    gradientColor: 'highlight-gradient-color',
    gradientDirection: 'highlight-gradient-direction',
    transparency: 'highlight-transparency',
});

export const HIGHLIGHT_BLUR_SETTINGS = Object.freeze({
    enabled: 'highlight-blur-enabled',
    radius: 'highlight-blur-radius',
});

export const HIGHLIGHT_BLUR_SETTING_KEYS = Object.freeze(
    Object.values(HIGHLIGHT_BLUR_SETTINGS)
);

// The hover and pressed opacity rows scale the whole highlight layer, so the
// stock stylesheet look, a custom color and a gradient all follow them and
// the default 100% leaves the drawing untouched.
export function highlightLayerOpacity(settings, key) {
    return Math.round(settings.get_int(key) * 2.55);
}

export function taskbarItemHighlightTest(settings) {
    const hover = settings.get_boolean(CLASSIC_HIGHLIGHT_SETTINGS.hoverEnabled);
    const focus = settings.get_boolean(CLASSIC_HIGHLIGHT_SETTINGS.focusEnabled);
    return item => hover || focus && Boolean(item._taskbarFocused);
}

export const CLASSIC_HIGHLIGHT_SETTING_KEYS = Object.freeze(
    Object.values(CLASSIC_HIGHLIGHT_SETTINGS)
);

export const HIGHLIGHT_APPEARANCE_SETTING_KEYS = Object.freeze(
    Object.values(HIGHLIGHT_APPEARANCE_SETTINGS)
);

// Alpha of the pressed classic highlight as a multiple of the hover alpha,
// taken from the stock classic highlight (0.18 against 0.1).
const CLASSIC_PRESSED_LEVEL = 1.8;

// Alpha of the gradient start, gradient end and border as multiples of the
// hover alpha, taken from the stock glass highlight (0.16, 0.09 and 0.12 at
// the stock 0.1).
const GLASS_LEVELS = Object.freeze({
    hover: [1.6, 0.9, 1.2],
    pressed: [2.8, 1.2, 2.2],
    focus: [2.8, 1.2, 2.2],
    focusHover: [3.4, 1.8, 2.8],
});

function parseCssColor(text) {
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

// How strong a tint color is drawn, where the hover highlight of the stock
// look has an alpha of 0.1.
const TINT_OPACITY = 0.4;

// Returns null while the highlight keeps the stock look of the stylesheet. A
// tint color replaces the configured highlight color and gradient.
function customHighlight(settings, tint = null) {
    if (tint) {
        const color = parseCssColor(tint);
        return color
            ? {color, second: null, direction: 'vertical', opacity: TINT_OPACITY}
            : null;
    }

    if (!settings.get_boolean(HIGHLIGHT_APPEARANCE_SETTINGS.customEnabled))
        return null;

    const color = parseCssColor(
        settings.get_string(HIGHLIGHT_APPEARANCE_SETTINGS.color)
    );
    if (!color)
        return null;

    const second = settings.get_boolean(HIGHLIGHT_APPEARANCE_SETTINGS.gradientEnabled)
        ? parseCssColor(settings.get_string(HIGHLIGHT_APPEARANCE_SETTINGS.gradientColor))
        : null;
    const transparency = Math.min(
        100,
        Math.max(0, settings.get_int(HIGHLIGHT_APPEARANCE_SETTINGS.transparency))
    );
    return {
        color,
        second,
        direction: settings.get_string(HIGHLIGHT_APPEARANCE_SETTINGS.gradientDirection),
        opacity: 1 - transparency / 100,
    };
}

function rgba([red, green, blue, alpha], level) {
    return `rgba(${red}, ${green}, ${blue}, ${Math.min(1, alpha * level).toFixed(3)})`;
}

// The focused classic highlight ignores the transparency because the Focus
// Highlight Opacity row already sets how strong it is.
export function customClassicHighlightStyle(settings, state, tint = null) {
    const highlight = customHighlight(settings, tint);
    if (!highlight)
        return '';

    const level = {
        hover: highlight.opacity,
        pressed: highlight.opacity * CLASSIC_PRESSED_LEVEL,
        focus: 1,
    }[state];
    if (highlight.second) {
        return gradientBackgroundStyle(
            highlight.direction,
            rgba(highlight.color, level),
            rgba(highlight.second, level)
        );
    }

    return `background-color: ${rgba(highlight.color, level)};`;
}

function glassStyle(highlight, [start, end, border]) {
    const {color, second, direction, opacity} = highlight;
    return (second ? `background-gradient-direction: ${direction}; ` : '') +
        `background-gradient-start: ${rgba(color, opacity * start)}; ` +
        `background-gradient-end: ${rgba(second ?? color, opacity * end)}; ` +
        `border-color: ${rgba(color, opacity * border)};`;
}

// Returns an empty string while the highlight is not customised, so the
// stylesheet keeps drawing the stock glass highlight.
export function customGlassHighlightStyle(
    settings,
    {hovered, focused, pressed = false},
    tint = null
) {
    const highlight = customHighlight(settings, tint);
    if (!highlight)
        return '';

    if (pressed)
        return glassStyle(highlight, GLASS_LEVELS.pressed);
    if (focused)
        return glassStyle(highlight, hovered ? GLASS_LEVELS.focusHover : GLASS_LEVELS.focus);
    if (hovered)
        return glassStyle(highlight, GLASS_LEVELS.hover);
    return '';
}

export const TASKBAR_HIGHLIGHT_SETTING_KEYS = Object.freeze([
    'taskbar-highlight-style',
    ...CLASSIC_HIGHLIGHT_SETTING_KEYS,
    ...HIGHLIGHT_APPEARANCE_SETTING_KEYS,
]);

export const HIGHLIGHT_DIALOG_SETTING_KEYS = Object.freeze([
    ...HIGHLIGHT_SIZE_SETTING_KEYS,
    ...HIGHLIGHT_LENGTH_SETTING_KEYS,
    ...CLASSIC_HIGHLIGHT_SETTING_KEYS,
    ...HIGHLIGHT_APPEARANCE_SETTING_KEYS,
    ...HIGHLIGHT_BLUR_SETTING_KEYS,
]);
