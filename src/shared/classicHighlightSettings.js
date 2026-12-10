// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {styleSignal} from './styleService.js';
import {cssRgba, parseColor as parseCssColor, surfaceCss, withAlpha} from './surfaceStyle.js';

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
    focusEnabled: 'classic-focus-highlight',
});

export const CLASSIC_HIGHLIGHT_SETTING_KEYS = Object.freeze(
    Object.values(CLASSIC_HIGHLIGHT_SETTINGS)
);

// The elements whose styles draw the highlight of an application icon: the
// pressed and open look, which also stands in for the hovered and focused
// looks without a style of their own.
const ICON_HIGHLIGHT_ELEMENTS = Object.freeze({
    base: 'iconHighlight',
    hover: 'iconHover',
    focus: 'iconFocused',
});

export const ICON_HIGHLIGHT_ELEMENT_IDS = Object.freeze(
    Object.values(ICON_HIGHLIGHT_ELEMENTS)
);

// The element that draws the highlight of an application icon in a folder
// popup, and the one drawn on each icon of the popup at rest.
export const FOLDER_POPUP_HIGHLIGHT_ELEMENT = 'folderPopupIconHighlight';
export const FOLDER_POPUP_ICON_ELEMENT = 'folderPopupIcon';

// A style change is reported as a change of a key "style:<id>", so lists of
// keys connected as changed::<key> can carry it.
function styleKey(elementId) {
    return styleSignal(elementId).slice('changed::'.length);
}

// The Classic focus layer of the stock look is drawn at 25% (the default of
// the old focus opacity setting); a style draws its own alpha.
const CLASSIC_FOCUS_LAYER_OPACITY = 64;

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

// The application icon highlight style stands in for a state without a
// style of its own at the factor the old custom color had there: the Glass
// gradient starts of the stock looks against their hover, 0.28 and 0.34
// against 0.16. The style is the pressed look itself.
const GLASS_STATE_SCALE = Object.freeze({
    hover: 1,
    pressed: 1,
    focus: 1.75,
    focusHover: 2.125,
});

const CLASSIC_STATE_SCALE = Object.freeze({
    hover: 1,
    pressed: 1,
    focus: 1.75,
});

// A Glass highlight whose style leaves the border to the theme is edged in
// its start color, at the border to fill ratio of the stock look (0.12 to
// 0.16).
const GLASS_BORDER_LEVEL = 0.75;

// How strong a tint color is drawn, where the hover highlight of the stock
// look has an alpha of 0.1.
const TINT_OPACITY = 0.4;

// Whether a highlight in this palette takes the light fallbacks of a style.
// A light folder popup does, although it keeps the dark Classic palette.
function highlightLight(theme) {
    return theme !== HIGHLIGHT_THEME.DARK;
}

// The style that draws a highlight state and the factor of its alpha, or
// null for the stock look. A style of the own element of the item (a panel
// button, the start button, an icon in a folder popup) draws every state
// exactly. Otherwise the hovered and focused styles draw their states
// exactly, and the application icon highlight stands in for them.
function highlightStyle(settings, own, state, scales) {
    const styles = settings.styles;
    const ownStyle = own ? styles.style(own) : null;
    if (ownStyle)
        return {style: ownStyle, scale: 1};

    const stateElement = state === 'hover'
        ? ICON_HIGHLIGHT_ELEMENTS.hover
        : state === 'pressed' ? null : ICON_HIGHLIGHT_ELEMENTS.focus;
    const stateStyle = stateElement ? styles.style(stateElement) : null;
    if (stateStyle)
        return {style: stateStyle, scale: 1};

    const base = styles.style(ICON_HIGHLIGHT_ELEMENTS.base);
    return base ? {style: base, scale: scales[state]} : null;
}

function highlightSurface(settings, own, state, scales, theme, dominant) {
    const look = highlightStyle(settings, own, state, scales);
    if (!look)
        return null;

    const surface = settings.styles.surfaceOf(look.style, {
        light: highlightLight(theme),
        dominant,
    });
    return {surface, scale: look.scale};
}

// Whether a style fills its layer opaquely at this state factor. A styled
// layer is drawn at opacity 255, so nothing below shows.
function styleOpaque(surface, scale) {
    return Boolean(surface.start) && Math.min(surface.start[3], surface.end[3]) * scale >= 1;
}

// The look of a styled layer: its inline style, whether it hides what is
// below, and the blur of its style.
function styledLook(style, surface, scale) {
    return {style, opaque: styleOpaque(surface, scale), blur: surface.blur, styled: true};
}

// The stock look and a tint keep the stylesheet, without a blur.
function stockLook(style) {
    return {style, opaque: false, blur: null, styled: false};
}

// Applies the inline style of a highlight layer. A layer that its style
// fills opaquely is flagged, and HighlightBlur leaves it without a blur, as
// an opaque popup gets none. The blur of the style is kept on the layer for
// HighlightBlur. Every style apply refreshes both, and a new style re-syncs
// the blur through style-changed.
export function setHighlightLayerStyle(layer, style, look = null) {
    layer._highlightOpaqueCustom = Boolean(look?.opaque);
    layer._highlightBlurStyle = look?.blur ?? null;
    layer.set_style(style);
}

// The opacity of a highlight layer: a style carries its strength in its
// alpha, so its layer stays opaque, and a blur below it keeps its full
// strength, as below a popup.
export function highlightLayerOpacity(look, classicFocus = false) {
    return classicFocus && !look?.styled ? CLASSIC_FOCUS_LAYER_OPACITY : 255;
}

// A tint color replaces the highlight look, for example the attention color.
function tintHighlight(tint, tintOpacity = TINT_OPACITY) {
    const color = parseCssColor(tint);
    return color ? {color, opacity: tintOpacity} : null;
}

function rgba([red, green, blue, alpha], level) {
    return `rgba(${red}, ${green}, ${blue}, ${Math.min(1, alpha * level).toFixed(3)})`;
}

// The Classic layers have no border of their own, so a border of the style
// is drawn with its width.
function styledClassic(surface, scale, renderScale) {
    const style = surfaceCss({...surface, border: null}, {scale, borderWidth: false});
    return styledLook(surface.border
        ? `${style}border: ${(surface.borderWidth ?? 1) * renderScale}px solid ` +
            `${cssRgba(withAlpha(surface.border, scale))};`
        : style, surface, scale);
}

// The inline style of a Classic highlight layer, and whether its style fills
// the layer opaquely. own is the element whose style draws every state of
// the item, and dominant the color of its icon.
export function customClassicHighlight(settings, state, tint = null, {
    theme = HIGHLIGHT_THEME.DARK,
    renderScale = 1,
    own = null,
    dominant = null,
} = {}) {
    const highlight = tint ? tintHighlight(tint) : null;
    if (highlight) {
        const level = {
            hover: highlight.opacity,
            pressed: highlight.opacity * CLASSIC_PRESSED_LEVEL,
            focus: 1,
        }[state];
        return stockLook(`background-color: ${rgba(highlight.color, level)};`);
    }

    const look = highlightSurface(settings, own, state, CLASSIC_STATE_SCALE, theme, dominant);
    return look ? styledClassic(look.surface, look.scale, renderScale) : stockLook('');
}

export function customClassicHighlightStyle(settings, state, tint = null, options = {}) {
    return customClassicHighlight(settings, state, tint, options).style;
}

function glassStyle(highlight, [start, end, border]) {
    const {color, opacity} = highlight;
    return `background-gradient-start: ${rgba(color, opacity * start)}; ` +
        `background-gradient-end: ${rgba(color, opacity * end)}; ` +
        `border-color: ${rgba(color, opacity * border)};`;
}

function styledGlass(surface, scale, renderScale) {
    const border = surface.border ??
        (surface.start && surface.borderWidth === null
            ? withAlpha(surface.start, GLASS_BORDER_LEVEL)
            : null);
    let style = surfaceCss({...surface, border}, {scale, borderWidth: false});
    if (surface.borderWidth !== null)
        style += `border-width: ${surface.borderWidth * renderScale}px;`;
    return styledLook(style, surface, scale);
}

// The inline style of a Glass highlight layer, and whether its style fills
// the layer opaquely. An open panel button looks the same with and without
// hover, as in the stock look.
export function customGlassHighlight(
    settings,
    {hovered, focused, pressed = false, theme = HIGHLIGHT_THEME.DARK,
        panelButton = false, tintOpacity, own = null, dominant = null, renderScale = 1},
    tint = null
) {
    if (!hovered && !focused && !pressed)
        return stockLook('');

    const state = pressed ? 'pressed' : focused ? (hovered ? 'focusHover' : 'focus') : 'hover';
    const highlight = tint ? tintHighlight(tint, tintOpacity) : null;
    if (highlight)
        return stockLook(glassStyle(highlight, GLASS_LEVELS[state]));

    const styleState = panelButton && state === 'focusHover' ? 'focus' : state;
    const look = highlightSurface(settings, own, styleState, GLASS_STATE_SCALE, theme, dominant);
    return look ? styledGlass(look.surface, look.scale, renderScale) : stockLook('');
}

export function customGlassHighlightStyle(settings, options, tint = null) {
    return customGlassHighlight(settings, options, tint).style;
}

export const TASKBAR_HIGHLIGHT_SETTING_KEYS = Object.freeze([
    'taskbar-highlight-style',
    ...CLASSIC_HIGHLIGHT_SETTING_KEYS,
    ...[...ICON_HIGHLIGHT_ELEMENT_IDS, FOLDER_POPUP_HIGHLIGHT_ELEMENT, FOLDER_POPUP_ICON_ELEMENT]
        .map(styleKey),
]);

export const HIGHLIGHT_DIALOG_SETTING_KEYS = Object.freeze([
    ...HIGHLIGHT_SIZE_SETTING_KEYS,
    ...HIGHLIGHT_LENGTH_SETTING_KEYS,
    ...CLASSIC_HIGHLIGHT_SETTING_KEYS,
]);
