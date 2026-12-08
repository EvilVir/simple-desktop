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
    glassFocusOpacity: 'glass-focus-highlight-opacity',
});

export const HIGHLIGHT_APPEARANCE_SETTINGS = Object.freeze({
    customEnabled: 'highlight-custom-color-enabled',
    color: 'highlight-color',
    gradientEnabled: 'highlight-gradient-enabled',
    gradientColor: 'highlight-gradient-color',
    gradientDirection: 'highlight-gradient-direction',
    transparency: 'highlight-transparency',
    borderCustomEnabled: 'highlight-border-custom-color-enabled',
    borderColor: 'highlight-border-color',
    borderTransparency: 'highlight-border-transparency',
});

export const HIGHLIGHT_BLUR_SETTINGS = Object.freeze({
    enabled: 'highlight-blur-enabled',
    radius: 'highlight-blur-radius',
});

export const HIGHLIGHT_BLUR_SETTING_KEYS = Object.freeze(
    Object.values(HIGHLIGHT_BLUR_SETTINGS)
);

export function highlightLayerOpacity(settings, key) {
    return Math.round(Math.min(settings.get_int(key), 100) * 2.55);
}

export const HIGHLIGHT_THEME = Object.freeze({
    DARK: 'dark',
    LIGHT: 'light',
    POPUP_LIGHT: 'popup-light',
});

// The stylesheet palette behind an actor. A light folder popup has its own
// Glass palette and keeps the dark Classic one, because it never sits below
// a panel with the light theme.
export function highlightTheme(actor) {
    for (let parent = actor; parent; parent = parent.get_parent()) {
        if (parent.has_style_class_name?.('simple-taskbar-app-folder-popup-light'))
            return HIGHLIGHT_THEME.POPUP_LIGHT;
        if (parent.has_style_class_name?.('simple-taskbar-theme-light'))
            return HIGHLIGHT_THEME.LIGHT;
    }

    return HIGHLIGHT_THEME.DARK;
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
function customHighlight(settings, tint = null, tintOpacity = TINT_OPACITY) {
    if (tint) {
        const color = parseCssColor(tint);
        return color
            ? {color, second: null, direction: 'vertical', opacity: tintOpacity}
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

function customBorder(settings, gain) {
    const keys = HIGHLIGHT_APPEARANCE_SETTINGS;
    if (!settings.get_boolean(keys.borderCustomEnabled))
        return '';

    const color = parseCssColor(settings.get_string(keys.borderColor));
    const opacity = 1 - settings.get_int(keys.borderTransparency) / 100;
    return color ? rgba(color, opacity * gain) : '';
}

function stockClassicColor(state, light, gain) {
    if (state === 'focus')
        return rgba(light ? [74, 80, 92, 1] : [238, 238, 238, 1], gain);

    const level = state === 'pressed' ? (light ? 0.17 : 0.18) : (light ? 0.09 : 0.1);
    return rgba(light ? [0, 0, 0, 1] : [238, 238, 236, 1], level * gain);
}

export function customClassicHighlightStyle(settings, state, tint = null, {
    strength = 100,
    light = false,
    renderScale = 1,
} = {}) {
    const scalesColor = strength > 100 && state !== 'focus';
    const gain = scalesColor ? strength / 100 : 1;
    const border = customBorder(settings, gain);
    const borderStyle = border ? `border: ${renderScale}px solid ${border};` : '';
    const highlight = customHighlight(settings, tint);
    if (!highlight) {
        const color = scalesColor ? stockClassicColor(state, light, gain) : '';
        return (color ? `background-color: ${color};` : '') + borderStyle;
    }

    const level = gain * {
        hover: highlight.opacity,
        pressed: highlight.opacity * CLASSIC_PRESSED_LEVEL,
        focus: 1,
    }[state];
    if (highlight.second) {
        return gradientBackgroundStyle(
            highlight.direction,
            rgba(highlight.color, level),
            rgba(highlight.second, level)
        ) + borderStyle;
    }

    return `background-color: ${rgba(highlight.color, level)};` + borderStyle;
}

function glassStyle(highlight, [start, end, border], gain, borderOverride) {
    const {color, second, direction, opacity} = highlight;
    return (direction ? `background-gradient-direction: ${direction}; ` : '') +
        `background-gradient-start: ${rgba(color, opacity * start * gain)}; ` +
        `background-gradient-end: ${rgba(second ?? color, opacity * end * gain)}; ` +
        `border-color: ${borderOverride || rgba(color, opacity * border * gain)};`;
}

function stockGlassHighlight(state, theme, panelButton, hovered) {
    const focused = state !== 'hover';
    if (theme === HIGHLIGHT_THEME.POPUP_LIGHT) {
        return {
            color: [0, 0, 0, 1],
            levels: focused ? [0.14, 0.14, 0.12] : [0.09, 0.09, 0.09],
            opacity: 1,
        };
    }
    if (theme !== HIGHLIGHT_THEME.LIGHT) {
        return {
            color: [255, 255, 255, 1],
            levels: GLASS_LEVELS[panelButton && state === 'focusHover' ? 'focus' : state],
            opacity: 0.1,
        };
    }

    const focusHover = state === 'focusHover' || panelButton && hovered && focused;
    const value = focusHover ? 249 : focused ? 255 : 0;
    const level = focusHover ? 0.5 : focused ? 0.7 : 0.09;
    return {color: [value, value, value, 1], levels: [level, level, level], opacity: 1};
}

export function customGlassHighlightStyle(
    settings,
    {hovered, focused, pressed = false, strength = 100, theme = HIGHLIGHT_THEME.DARK,
        panelButton = false, tintOpacity, useCustom = true},
    tint = null
) {
    if (!hovered && !focused && !pressed)
        return '';

    const state = pressed ? 'pressed' : focused ? (hovered ? 'focusHover' : 'focus') : 'hover';
    const gain = Math.max(100, strength) / 100;
    const border = customBorder(settings, gain);
    const highlight = useCustom || tint ? customHighlight(settings, tint, tintOpacity) : null;
    if (highlight) {
        if (!highlight.second)
            highlight.direction = null;
        return glassStyle(highlight, GLASS_LEVELS[state], gain, border);
    }
    if (strength > 100) {
        const stockState = pressed
            ? panelButton ? 'focus' : focused ? (hovered ? 'focusHover' : 'focus') : 'hover'
            : state;
        const stock = stockGlassHighlight(stockState, theme, panelButton, hovered);
        return glassStyle(stock, stock.levels, gain, border);
    }

    return border ? `border-color: ${border};` : '';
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
