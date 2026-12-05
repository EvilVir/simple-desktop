// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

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
    hoverColor: 'classic-highlight-appicon-hover-background-color',
    pressedColor: 'classic-highlight-appicon-pressed-background-color',
    borderRadius: 'classic-highlight-appicon-hover-border-radius',
    focusEnabled: 'classic-focus-highlight',
    focusDominant: 'classic-focus-highlight-dominant',
    focusColor: 'classic-focus-highlight-color',
    focusOpacity: 'classic-focus-highlight-opacity',
});

export const GLASS_HIGHLIGHT_SETTINGS = Object.freeze({
    hoverColor: 'glass-highlight-hover-color',
    pressedColor: 'glass-highlight-pressed-color',
    focusColor: 'glass-highlight-focus-color',
});

export const HIGHLIGHT_BLUR_SETTINGS = Object.freeze({
    enabled: 'highlight-blur-enabled',
    radius: 'highlight-blur-radius',
});

export const HIGHLIGHT_BLUR_SETTING_KEYS = Object.freeze(
    Object.values(HIGHLIGHT_BLUR_SETTINGS)
);

export function taskbarItemHighlightTest(settings) {
    const hover = settings.get_boolean(CLASSIC_HIGHLIGHT_SETTINGS.hoverEnabled);
    const focus = settings.get_boolean(CLASSIC_HIGHLIGHT_SETTINGS.focusEnabled);
    return item => hover || focus && Boolean(item._taskbarFocused);
}

export function customClassicHighlightColorStyle(settings, key) {
    if (!settings.get_user_value(key))
        return '';

    return `background-color: ${settings.get_string(key)};`;
}

export const CLASSIC_HIGHLIGHT_SETTING_KEYS = Object.freeze(
    Object.values(CLASSIC_HIGHLIGHT_SETTINGS)
);

export const GLASS_HIGHLIGHT_SETTING_KEYS = Object.freeze(
    Object.values(GLASS_HIGHLIGHT_SETTINGS)
);

// Alpha of the gradient start, gradient end and border as multiples of the
// alpha of the chosen colour, taken from the stock glass highlight.
const GLASS_LEVELS = Object.freeze({
    hover: [1, 9 / 16, 3 / 4],
    focus: [1, 3 / 7, 11 / 14],
    focusHover: [17 / 14, 9 / 14, 1],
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

function glassColorStyle(settings, key, levels) {
    if (!settings.get_user_value(key))
        return '';

    const color = parseCssColor(settings.get_string(key));
    if (!color)
        return '';

    const [red, green, blue, alpha] = color;
    const tint = level =>
        `rgba(${red}, ${green}, ${blue}, ${Math.min(1, alpha * level).toFixed(3)})`;
    return 'background-gradient-direction: vertical; ' +
        `background-gradient-start: ${tint(levels[0])}; ` +
        `background-gradient-end: ${tint(levels[1])}; ` +
        `border-color: ${tint(levels[2])};`;
}

// Returns an empty string while the colour that applies to the state is not
// customised, so the stylesheet keeps drawing the stock glass highlight.
export function customGlassHighlightStyle(settings, {hovered, focused, pressed = false}) {
    if (pressed) {
        const style = glassColorStyle(
            settings,
            GLASS_HIGHLIGHT_SETTINGS.pressedColor,
            GLASS_LEVELS.hover
        );
        if (style)
            return style;
    }
    if (focused) {
        return glassColorStyle(
            settings,
            GLASS_HIGHLIGHT_SETTINGS.focusColor,
            hovered ? GLASS_LEVELS.focusHover : GLASS_LEVELS.focus
        );
    }
    if (hovered) {
        return glassColorStyle(
            settings,
            GLASS_HIGHLIGHT_SETTINGS.hoverColor,
            GLASS_LEVELS.hover
        );
    }
    return '';
}

export const TASKBAR_HIGHLIGHT_SETTING_KEYS = Object.freeze([
    'taskbar-highlight-style',
    ...CLASSIC_HIGHLIGHT_SETTING_KEYS,
    ...GLASS_HIGHLIGHT_SETTING_KEYS,
]);

export const HIGHLIGHT_DIALOG_SETTING_KEYS = Object.freeze([
    ...HIGHLIGHT_SIZE_SETTING_KEYS,
    ...HIGHLIGHT_LENGTH_SETTING_KEYS,
    ...CLASSIC_HIGHLIGHT_SETTING_KEYS,
    ...GLASS_HIGHLIGHT_SETTING_KEYS,
    ...HIGHLIGHT_BLUR_SETTING_KEYS,
]);
