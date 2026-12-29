// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {isAxisGradient, readGradient} from './gradientAngle.js';
import {fontDescriptionStyle} from './fontStyle.js';
import {textAlignCss} from './textAlign.js';
import {gradientBackgroundStyle, paintedBackgroundStyle} from './gradientStyle.js';
import {DEFAULT_PANEL_BACKGROUND} from './styleUtils.js';
import {themedKey} from './themedKeys.js';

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

function flatPanelSurface(color) {
    return Object.freeze({
        start: [...color, 1],
        end: [...color, 1],
        direction: null,
        border: null,
    });
}

export const FLAT_PANEL_SURFACE = Object.freeze({
    dark: flatPanelSurface(DEFAULT_PANEL_BACKGROUND.dark),
    light: flatPanelSurface(DEFAULT_PANEL_BACKGROUND.light),
});

// Keys a scope leaves out are not read: no transparency switch means the
// transparency always applies, and no custom border keeps the theme border.
export const SURFACE_KEYS = Object.freeze({
    taskbar: Object.freeze({
        customEnabled: 'custom-panel-color-enabled',
        color: 'custom-panel-color',
        gradientEnabled: 'custom-panel-gradient-enabled',
        gradientColor: 'custom-panel-gradient-color',
        direction: 'custom-panel-gradient-direction',
        transparencyEnabled: 'transparency-enabled',
        transparency: 'transparency-level',
        blurEnabled: 'native-blur-enabled',
        blurMode: 'native-blur-mode',
        blurRadius: 'native-blur-radius',
        blurOpacity: 'native-blur-opacity',
    }),
    folderPopup: Object.freeze({
        customEnabled: 'app-folder-popup-custom-color-enabled',
        color: 'app-folder-popup-color',
        gradientEnabled: 'app-folder-popup-gradient-enabled',
        gradientColor: 'app-folder-popup-gradient-color',
        direction: 'app-folder-popup-gradient-direction',
        transparency: 'app-folder-popup-transparency',
        borderCustomEnabled: 'app-folder-popup-border-custom-color-enabled',
        borderColor: 'app-folder-popup-border-color',
        borderTransparency: 'app-folder-popup-border-transparency',
        borderWidth: 'app-folder-popup-border-width',
        blurEnabled: 'app-folder-popup-blur-enabled',
        blurMode: 'app-folder-popup-blur-mode',
        blurRadius: 'app-folder-popup-blur-radius',
        blurOpacity: 'app-folder-popup-blur-opacity',
    }),
    highlight: Object.freeze({
        customEnabled: 'highlight-custom-color-enabled',
        color: 'highlight-color',
        gradientEnabled: 'highlight-gradient-enabled',
        gradientColor: 'highlight-gradient-color',
        direction: 'highlight-gradient-direction',
        transparency: 'highlight-transparency',
        borderCustomEnabled: 'highlight-border-custom-color-enabled',
        borderColor: 'highlight-border-color',
        borderTransparency: 'highlight-border-transparency',
        borderWidth: 'highlight-border-width',
        blurEnabled: 'highlight-blur-enabled',
        blurRadius: 'highlight-blur-radius',
        blurOpacity: 'highlight-blur-opacity',
    }),
    previewHighlight: Object.freeze({
        customEnabled: 'window-preview-highlight-custom-enabled',
        color: 'window-preview-highlight-color',
        gradientEnabled: 'window-preview-highlight-gradient-enabled',
        gradientColor: 'window-preview-highlight-gradient-color',
        direction: 'window-preview-highlight-gradient-direction',
        transparency: 'window-preview-highlight-transparency',
        borderCustomEnabled: 'window-preview-highlight-border-custom-color-enabled',
        borderColor: 'window-preview-highlight-border-color',
        borderTransparency: 'window-preview-highlight-border-transparency',
        borderWidth: 'window-preview-highlight-border-width',
    }),
    gridAltTabHighlight: Object.freeze({
        customEnabled: 'grid-alt-tab-highlight-custom-enabled',
        color: 'grid-alt-tab-highlight-color',
        gradientEnabled: 'grid-alt-tab-highlight-gradient-enabled',
        gradientColor: 'grid-alt-tab-highlight-gradient-color',
        direction: 'grid-alt-tab-highlight-gradient-direction',
        transparency: 'grid-alt-tab-highlight-transparency',
        borderCustomEnabled: 'grid-alt-tab-highlight-border-custom-color-enabled',
        borderColor: 'grid-alt-tab-highlight-border-color',
        borderTransparency: 'grid-alt-tab-highlight-border-transparency',
        borderWidth: 'grid-alt-tab-highlight-border-width',
    }),
});

function clamp(value, lower, upper) {
    return Math.min(Math.max(value, lower), upper);
}

export function parseColor(text) {
    const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+(\d+\.?\d*|\.\d+)(%?))?\s*\)$/i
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

function surfaceOpacity(settings, keys) {
    if (!keys.transparency ||
        keys.transparencyEnabled && !settings.get_boolean(keys.transparencyEnabled))
        return 1;

    return settingsOpacity(settings, keys.transparency);
}

// The keys that hold the values of the theme.
function themedSurfaceKeys(keys, light) {
    return Object.fromEntries(Object.entries(keys).map(([name, key]) =>
        [name, themedKey(key, light)]));
}

// The custom colour of a panel belongs to the text colour picked with it,
// which is the chosen panel theme even while the theme follows the system.
export function customPanelColorLight(settings) {
    return settings.get_string('panel-theme') === 'light';
}

// The opacity argument replaces the transparency keys, for example while
// dynamic transparency is active. Without a custom colour the fallback theme
// is used, and a null fallback returns null so the stylesheet look stays.
// The values are read from the keys of the theme the surface is drawn in,
// or of keysLight for a surface whose values belong to another theme.
export function resolveSurface(settings, surfaceKeys, {
    light = false,
    keysLight = light,
    opacity = null,
    fallback = THEME_SURFACE,
} = {}) {
    const keys = themedSurfaceKeys(surfaceKeys, keysLight);
    const factor = opacity ?? surfaceOpacity(settings, keys);
    const color = keys.customEnabled && settings.get_boolean(keys.customEnabled)
        ? settingsColor(settings, keys.color)
        : null;
    let start, end, direction, gradient;
    if (color) {
        const gradientColor = keys.gradientEnabled &&
            settings.get_boolean(keys.gradientEnabled)
            ? settingsColor(settings, keys.gradientColor)
            : null;
        start = withAlpha(color, factor);
        end = gradientColor ? withAlpha(gradientColor, factor) : start;
        direction = gradientColor ? settings.get_string(keys.direction) : null;
        gradient = gradientColor ? readGradient(settings, keys.direction) : null;
    } else if (fallback) {
        const theme = fallback[light ? 'light' : 'dark'];
        start = withAlpha(theme.start, factor);
        end = withAlpha(theme.end, factor);
        direction = theme.direction;
    } else {
        return null;
    }

    const borderColor = keys.borderCustomEnabled &&
        settings.get_boolean(keys.borderCustomEnabled)
        ? settingsColor(settings, keys.borderColor)
        : null;
    const translucent = Math.min(start[3], end[3]) < 1;
    const radius = keys.blurRadius ? settings.get_int(keys.blurRadius) : 0;
    const blurOpacity = keys.blurOpacity ? settings.get_int(keys.blurOpacity) / 100 : 1;
    const textColor = keys.textEnabled && settings.get_boolean(keys.textEnabled)
        ? settingsColor(settings, keys.text)
        : null;
    return {
        custom: Boolean(color),
        start,
        end,
        direction,
        gradient,
        border: borderColor &&
            withAlpha(borderColor, settingsOpacity(settings, keys.borderTransparency)),
        borderWidth: keys.borderWidth ? settings.get_int(keys.borderWidth) : 0,
        translucent,
        blur: {
            enabled: Boolean(keys.blurEnabled) &&
                settings.get_boolean(keys.blurEnabled) &&
                radius > 0 &&
                blurOpacity > 0 &&
                translucent,
            mode: keys.blurMode ? settings.get_string(keys.blurMode) : 'dynamic',
            radius,
            opacity: blurOpacity,
        },
        text: {
            color: textColor,
            themeTransparency: keys.themeTextTransparency ? settings.get_int(keys.themeTextTransparency) : 0,
            font: keys.font ? settings.get_string(keys.font) : '',
            align: keys.textAlign ? settings.get_string(keys.textAlign) : '',
        },
    };
}

export function needsGradientPaint(surface) {
    const gradient = surface?.gradient;
    return Boolean(gradient && !isAxisGradient(gradient.angle, gradient.midpoint));
}

// St draws an inset box-shadow (the border a card draws inside itself)
// only over a border width of its own, a gradient or a fill it can see
// (st-theme-node-drawing.c, the prerender condition). A transparent
// gradient lets it draw on an element that has none of them.
export const INSET_BORDER_FILL = 'background-gradient-direction: vertical; ' +
    'background-gradient-start: rgba(0, 0, 0, 0); background-gradient-end: rgba(0, 0, 0, 0); ';

// A solid fill also sets the gradient direction to none, because
// background-color alone keeps a gradient set by a stylesheet rule. The scale
// multiplies the alpha of every colour, so a gradient keeps its proportions.
// A painted surface (gradientPaint.js) leaves St a transparent background;
// shadowed says the element has a box-shadow (paintedBackgroundStyle).
export function surfaceCss(surface, {priority = '', scale = 1, painted = false, shadowed = false} = {}) {
    let style = painted
        ? paintedBackgroundStyle({priority, shadowed})
        : surface.direction
            ? gradientBackgroundStyle(
                surface.direction,
                cssRgba(withAlpha(surface.start, scale)),
                cssRgba(withAlpha(surface.end, scale)),
                priority
            )
            : `background-gradient-direction: none${priority}; ` +
                `background-color: ${cssRgba(withAlpha(surface.start, scale))}${priority}; `;
    if (surface.border)
        style += `border-color: ${cssRgba(withAlpha(surface.border, scale))}${priority}; `;
    return style + surfaceTextCss(surface);
}

// The text color and font of a style, which the text of the surface
// inherits.
// The Shell applies this inherited property to the glyph actor.
export const THEME_TEXT_TRANSPARENCY_PROPERTY = '-simple-taskbar-text-transparency';

export function themeTextTransparencyCss(transparency, custom = false) {
    return transparency || custom ? `${THEME_TEXT_TRANSPARENCY_PROPERTY}: ${transparency}; ` : '';
}

export function surfaceTextCss(surface, {priority = ''} = {}) {
    const {color, themeTransparency = 0} = surface.text ?? {};
    let style = themeTextTransparencyCss(themeTransparency, Boolean(color));
    if (color)
        style += `color: ${cssRgba(color)}${priority}; `;
    if (surface.text?.font)
        style += `${fontDescriptionStyle(surface.text.font)} `;
    if (surface.text?.align)
        style += textAlignCss(surface.text.align);
    return style;
}
