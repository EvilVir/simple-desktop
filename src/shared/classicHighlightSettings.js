// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import GLib from 'gi://GLib';

import {
    SURFACE_KEYS,
    cssRgba,
    needsGradientPaint,
    parseColor as parseCssColor,
    resolveSurface,
    settingsOpacity,
    surfaceCss,
    withAlpha,
} from './surfaceStyle.js';
import {
    HIGHLIGHT_STATES,
    HIGHLIGHT_STYLE_SCOPES,
    highlightScopeKeys,
    highlightStateKey,
    highlightStateKeys,
} from './highlightStyleScopes.js';
import {APP_BUTTON_RADIUS_KEY, FOLDER_ITEM_RADIUS_KEY, radiusKeysOf} from './cornerRadius.js';
import {FOLDER_POPUP_CELL_KEYS} from './folderPopupCellStyle.js';
import {highlightFadeCss} from './highlightFadeDuration.js';
import {themedKey, withThemedSiblings} from './themedKeys.js';

// None draws the look of the state as it is (and the glass gradient of the
// theme without a style); Glass adds the Liquid Glass material of
// glassMaterialPaint.js over it. Before Glass became a material, 'glass'
// named what None draws now, so a stored 'glass' reads as None. Classic is
// retired: it is no choice any more and a stored 'classic' reads as None
// (styleOptions.js:currentOptionValue, styleOptionMigration.js).
export const TASKBAR_HIGHLIGHT_STYLE = Object.freeze({
    NONE: 'none',
    GLASS: 'liquid-glass',
    CLASSIC: 'classic',
    LEGACY_GLASS: 'glass',
});

// The keys that pick the Hover and Focus Effect of the bar in use and the
// refraction width and chromatic aberration of its Glass.
export const BAR_HIGHLIGHT_STYLE_KEYS = Object.freeze(['taskbar-highlight-style', 'dock-highlight-style', 'dock-mode',
    'taskbar-glass-refraction-width', 'dock-glass-refraction-width',
    'taskbar-glass-chromatic-aberration', 'dock-glass-chromatic-aberration']);

// The Hover and Focus Effect of the bar in use: the dock's while the dock
// mode is on. An element of one bar reads the key through that bar's
// settings (dockPanelSettings.js routes it to the dock key).
export function barHighlightStyle(settings) {
    return settings.get_string(settings.get_boolean('dock-mode') ? 'dock-highlight-style' : 'taskbar-highlight-style');
}

// Whether the Glass material of glassMaterialPaint.js draws under the
// highlights of the bar in use.
export function glassMaterialEnabled(settings) {
    return barHighlightStyle(settings) === TASKBAR_HIGHLIGHT_STYLE.GLASS &&
        !settings.get_boolean('windows-xp-theme-enabled');
}

// The widest band at the edge where the Glass material of the bar in use
// bends what is behind it, in framebuffer pixels.
export function glassRefractionWidth(settings) {
    return settings.get_int(settings.get_boolean('dock-mode')
        ? 'dock-glass-refraction-width' : 'taskbar-glass-refraction-width');
}

// How far the Glass material of the bar in use splits the colours at its
// edge, in percent.
export function glassChromaticAberration(settings) {
    return settings.get_int(settings.get_boolean('dock-mode')
        ? 'dock-glass-chromatic-aberration' : 'taskbar-glass-chromatic-aberration');
}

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
    hoverOpacity: 'classic-highlight-appicon-hover-opacity',
    pressedOpacity: 'classic-highlight-appicon-pressed-opacity',
    focusEnabled: 'classic-focus-highlight',
    focusDominant: 'classic-focus-highlight-dominant',
    focusColor: 'classic-focus-highlight-color',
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
    borderWidth: 'highlight-border-width',
});

export const HIGHLIGHT_BLUR_SETTINGS = Object.freeze({
    enabled: 'highlight-blur-enabled',
    radius: 'highlight-blur-radius',
});

export const HIGHLIGHT_BLUR_SETTING_KEYS = Object.freeze(
    Object.values(HIGHLIGHT_BLUR_SETTINGS)
);

// A custom color carries the strength in its alpha, so its layer stays opaque
// and a blur below it keeps its full strength, as below a popup.
export function highlightLayerOpacity(settings, key, custom = false) {
    if (custom)
        return 255;

    return Math.round(Math.min(settings.get_int(key), 100) * 2.55);
}

// The Classic focus key keeps the layer opacity it always stored, where the
// default 25 is the normal highlight, so its strength is that value times 4.
export function classicFocusStrength(settings) {
    return settings.get_int(CLASSIC_HIGHLIGHT_SETTINGS.focusOpacity) * 4;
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

const CLASSIC_HIGHLIGHT_SETTING_KEYS = Object.freeze(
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

// A custom color is drawn like a popup background, with one alpha factor per
// state for both gradient stops and the border, so a single color stays flat
// and a gradient keeps the two stops it was given. The factors are the
// gradient starts of the stock looks against their hover: Glass 0.28 and 0.34
// against 0.16, Classic pressed 0.18 against 0.1. The stock Classic focus is
// an opaque color faded as a whole, so it takes the Glass focus factor.
const GLASS_STATE_SCALE = Object.freeze({
    hover: 1,
    pressed: 1.75,
    focus: 1.75,
    focusHover: 2.125,
});

const CLASSIC_STATE_SCALE = Object.freeze({
    hover: 1,
    pressed: 1.8,
    focus: 1.75,
});

// A custom Glass highlight without a border color of its own is edged in its
// start color, at the border to fill ratio of the stock look (0.12 to 0.16).
const GLASS_BORDER_LEVEL = 0.75;

// How strong a tint color is drawn, where the hover highlight of the stock
// look has an alpha of 0.1.
const TINT_OPACITY = 0.4;

// The custom highlight color, resolved like a popup background: the picked
// color times 1 - transparency. Null while the highlight keeps the stock look
// of the stylesheet.
function resolveHighlightSurface(settings, keys, prefix, light, dominant) {
    const surface = resolveSurface(settings, keys, {fallback: null, light});
    if (!surface || !dominant)
        return surface;

    const startDominant = settings.get_string(`${prefix}color-source`) === 'dominant';
    const endDominant = surface.direction &&
        settings.get_string(`${prefix}gradient-color-source`) === 'dominant';
    if (!startDominant && !endDominant)
        return surface;

    const color = withAlpha(dominant, settingsOpacity(settings, themedKey(keys.transparency, light)));
    const start = startDominant ? color : surface.start;
    const end = endDominant ? color : surface.direction ? surface.end : start;
    return {...surface, start, end, translucent: Math.min(start[3], end[3]) < 1, dominant: true};
}

function customHighlightSurface(settings, light, dominant = null) {
    return resolveHighlightSurface(settings, SURFACE_KEYS.highlight, 'highlight-', light, dominant);
}

// The keys of the hover and pressed styles of the application icon highlight,
// which the settings of a scope or the default panel read as their own.
const STATE_SURFACE_KEYS = Object.freeze(Object.fromEntries(HIGHLIGHT_STATES.map(state => {
    const key = field => highlightStateKey('highlight-', state, field);
    return [state, Object.freeze({
        customEnabled: key('custom-color-enabled'),
        color: key('color'),
        gradientEnabled: key('gradient-enabled'),
        gradientColor: key('gradient-color'),
        direction: key('gradient-direction'),
        transparency: key('transparency'),
        borderCustomEnabled: key('border-custom-color-enabled'),
        borderColor: key('border-color'),
        borderTransparency: key('border-transparency'),
        borderWidth: key('border-width'),
    })];
})));

function stateStyleAssigned(settings, state) {
    return settings.get_boolean(highlightStateKey('highlight-', state, 'style-override'));
}

// The style of a hovered or pressed highlight, or null while the state is
// drawn from the highlight style. A pressed highlight without a style of
// its own takes the hover style. The surface is null for a style that
// keeps the theme background.
function stateHighlight(settings, state, light, dominant) {
    const states = state === 'pressed' ? ['pressed', 'hover'] : [state];
    const assigned = states.find(candidate => stateStyleAssigned(settings, candidate));
    return assigned
        ? {surface: resolveHighlightSurface(settings, STATE_SURFACE_KEYS[assigned],
            highlightStateKey('highlight-', assigned, ''), light, dominant)}
        : null;
}

// How long a highlight with a style takes to change into the look of
// another state. Each look carries it, the one at rest too, so the change
// to any of them fades. The look of the theme keeps its instant changes.

export function highlightFades(settings, theme = HIGHLIGHT_THEME.DARK, stateFadeDuration = 0) {
    return stateFadeDuration > 0 || Boolean(customHighlightSurface(settings, customColorsLight(theme))) ||
        HIGHLIGHT_STATES.some(state => stateStyleAssigned(settings, state));
}

export function highlightFadeStyle(settings, theme = HIGHLIGHT_THEME.DARK, stateFadeDuration = 0) {
    if (stateFadeDuration > 0)
        return `transition-duration: ${stateFadeDuration}ms; `;

    return highlightFades(settings, theme) ? highlightFadeCss() : '';
}

function withFade(settings, {theme, stateFadeDuration}, look) {
    return {...look, style: highlightFadeStyle(settings, theme, stateFadeDuration) + look.style};
}

// Whether a highlight in this palette uses the light values of the custom
// colors. A light folder popup does, although it keeps the dark Classic
// palette.
function customColorsLight(theme) {
    return theme !== HIGHLIGHT_THEME.DARK;
}

// Whether the custom color fills its layer opaquely at this state factor.
// The layer of a custom color is drawn at opacity 255, so nothing below shows.
function customHighlightOpaque(surface, scale) {
    return Math.min(surface.start[3], surface.end[3]) * scale >= 1;
}

const TRANSITION_DURATION = /transition-duration:[^;]*;?/g;

// St.Side and St.GradientType.NONE, without St, which preferences cannot load.
const SIDES = [0, 1, 2, 3];
const NO_GRADIENT = 0;

function nodeDrawsNothing(node) {
    return node.get_background_color().alpha === 0 &&
        node.get_background_gradient()[0] === NO_GRADIENT &&
        !node.get_background_image() && !node.get_box_shadow() &&
        node.get_outline_width() === 0 &&
        SIDES.every(side => node.get_border_width(side) === 0 ||
            node.get_border_color(side).alpha === 0);
}

const channels = color => [color.red, color.green, color.blue, color.alpha];

// The paint of a theme node that a copy of its layer fades from: the
// background, gradient and top border, in device pixels.
export function nodePaint(node) {
    const [gradient, start, end] = node.get_background_gradient();
    return {
        background: channels(node.get_background_color()),
        gradient,
        start: channels(start),
        end: channels(end),
        border: node.get_border_width(SIDES[0]),
        borderColor: channels(node.get_border_color(SIDES[0])),
    };
}

// What a theme node shows of its layer. St disposes every theme node when the
// theme changes, as when a stylesheet is loaded, so a layer keeps these values
// instead of its node.
function nodeShown(node) {
    return {
        duration: node.get_transition_duration(),
        paint: nodePaint(node),
        drewNothing: nodeDrawsNothing(node),
    };
}

// The look each layer had when the current frame began. A hover can reach
// a layer as several changes in one frame: the hover pseudo-class switches it
// to the stock hover look, and an icon that a magnified clone takes over
// loses its hover and gets it back. None of these looks is painted, so a
// layer judges its new look against the frame start, and the record is
// dropped when the stage is painted. An idle source would be starved while
// an animation keeps the stage redrawing.
const frameStarts = new Map();
let frameStartsPaintId = 0;

function frameStart(layer) {
    let start = frameStarts.get(layer);
    if (start)
        return start;

    start = {
        style: layer.get_style() ?? null,
        shown: layer._highlightShown ?? {...nodeShown(layer.get_theme_node()), drewNothing: false},
        previous: layer._highlightPreviousPaint,
        time: layer._highlightStyleTime,
    };
    frameStarts.set(layer, start);
    frameStartsPaintId ||= global.stage.connect('after-paint', () => {
        global.stage.disconnect(frameStartsPaintId);
        frameStartsPaintId = 0;
        frameStarts.clear();
    });
    return start;
}

// A layer showed nothing while it was hidden, transparent and not fading, or
// settled on a look that draws nothing, such as the rest look of a clock
// or of an application that is not running.
function layerShowedNothing(layer, start) {
    if (!layer.mapped || (layer.opacity === 0 && !layer.get_transition('opacity')))
        return true;

    const settled = !start.time ||
        GLib.get_monotonic_time() - start.time >= start.shown.duration * 1000;
    return settled && start.shown.drewNothing;
}

const withoutTransition = style => (style ?? '').replace(TRANSITION_DURATION, '');

// Applies the inline style of a highlight layer. A layer that the custom
// color fills opaquely is flagged, and HighlightBlur leaves it without a blur,
// as an opaque popup gets none. Every style apply refreshes the flag, and a
// new style re-syncs the blur through style-changed.
export function setHighlightLayerStyle(layer, style, opaque = false) {
    layer._highlightOpaqueCustom = opaque;
    if (!layer.get_stage()) {
        layer.set_style(style);
        return;
    }

    // A state morphs from the look that was shown. A layer that showed
    // nothing takes its new look at once, instead of St morphing it up from
    // transparent, or from the stock hover look, while its blur already shows
    // in full. A layer that ends the frame on the look it began with keeps
    // it, instead of morphing back from a look in between.
    const start = frameStart(layer);
    const current = layer.get_style() ?? null;
    const kept = withoutTransition(style) === withoutTransition(start.style);
    if (style && style !== current && (kept || layerShowedNothing(layer, start)))
        style = withoutTransition(style);
    // A copy made while the layer fades into this look, such as the one a
    // magnified icon draws, starts from the look before it.
    if (kept) {
        layer._highlightPreviousPaint = start.previous;
        layer._highlightStyleTime = start.time;
    } else if ((style ?? null) !== current) {
        layer._highlightPreviousPaint = start.shown.paint;
        layer._highlightStyleTime = GLib.get_monotonic_time();
    }
    layer.set_style(style);
    layer._highlightShown = nodeShown(layer.get_theme_node());
}

// Whether the custom highlight color draws a layer, which a tint replaces.
export function customHighlightShown(settings, tint = null, theme = HIGHLIGHT_THEME.DARK) {
    return !tint && Boolean(customHighlightSurface(settings, customColorsLight(theme)));
}

// A tint color replaces the highlight color and gradient, for example the
// attention color or the dominant color of an icon.
function tintHighlight(tint, tintOpacity = TINT_OPACITY) {
    const color = parseCssColor(tint);
    return color ? {color, opacity: tintOpacity} : null;
}

function rgba([red, green, blue, alpha], level) {
    return `rgba(${red}, ${green}, ${blue}, ${Math.min(1, alpha * level).toFixed(3)})`;
}

function customBorder(settings, gain, light) {
    const keys = HIGHLIGHT_APPEARANCE_SETTINGS;
    if (!settings.get_boolean(themedKey(keys.borderCustomEnabled, light)))
        return '';

    const color = parseCssColor(settings.get_string(themedKey(keys.borderColor, light)));
    const opacity = 1 - settings.get_int(themedKey(keys.borderTransparency, light)) / 100;
    return color ? rgba(color, opacity * gain) : '';
}

// The width of a custom border, in the pixels of the layer.
function customBorderWidth(settings, renderScale) {
    return settings.get_int(HIGHLIGHT_APPEARANCE_SETTINGS.borderWidth) * renderScale;
}

function stockClassicColor(state, light, gain) {
    if (state === 'focus')
        return rgba(light ? [74, 80, 92, 1] : [238, 238, 238, 1], gain);

    const level = state === 'pressed' ? (light ? 0.17 : 0.18) : (light ? 0.09 : 0.1);
    return rgba(light ? [0, 0, 0, 1] : [238, 238, 236, 1], level * gain);
}

const CLASSIC_STATE_COLOR_KEYS = Object.freeze({
    hover: CLASSIC_HIGHLIGHT_SETTINGS.hoverColor,
    pressed: CLASSIC_HIGHLIGHT_SETTINGS.pressedColor,
    focus: CLASSIC_HIGHLIGHT_SETTINGS.focusColor,
});

// The Classic color the user set for a state. A key counts only once it is
// set, so that the stylesheet keeps its light and dark colors, and only while
// the custom highlight color is off, which replaces it.
function userClassicColor(settings, state, light) {
    if (settings.get_boolean(themedKey(HIGHLIGHT_APPEARANCE_SETTINGS.customEnabled, light)))
        return null;

    const key = CLASSIC_STATE_COLOR_KEYS[state];
    return settings.get_user_value(key) !== null ? settings.get_string(key) : null;
}

// A strength above 100 raises the alpha of the user color, as it does for the
// stock one, and the color is used as written otherwise.
function scaledUserClassicColor(text, gain) {
    const color = gain === 1 ? null : parseCssColor(text);
    return color ? rgba(color, gain) : text;
}

// The stock look and a tint keep their blur, so only a custom color reports
// an opaque fill.
function stockLook(style) {
    return {style, opaque: false};
}

// The Classic layers have no border of their own, so a custom border is
// drawn with its width.
function customClassicStyle(surface, state, strength, renderScale) {
    const scale = CLASSIC_STATE_SCALE[state] * strength / 100;
    const style = surfaceCss({...surface, border: null}, {scale, painted: needsGradientPaint(surface)});
    const width = surface.borderWidth * renderScale;
    return {
        style: surface.border
            ? `${style}border: ${width}px solid ${cssRgba(withAlpha(surface.border, scale))};`
            : style,
        surface,
        scale,
        opaque: customHighlightOpaque(surface, scale),
    };
}

// The inline style of a Classic highlight layer, whether the custom color
// fills the layer opaquely, and whether a hover or pressed style draws it as
// it is, at full layer opacity. An open panel button takes the hover style.
export function customClassicHighlight(settings, state, tint = null, options = {}) {
    return withFade(settings, options, classicLook(settings, state, tint, options));
}

function classicLook(settings, state, tint, {
    strength = 100,
    theme = HIGHLIGHT_THEME.DARK,
    renderScale = 1,
    open = false,
    openState = 'hover',
    dominant = null,
} = {}) {
    const light = customColorsLight(theme);
    const visualState = state === 'focus' ? open ? openState : null : state;
    const own = visualState && (!tint || dominant)
        ? stateHighlight(settings, visualState, light, dominant) : null;
    if (own?.surface && (!tint || own.surface.dominant))
        return {...customClassicStyle(own.surface, 'hover', 100, renderScale), exact: true};

    const surface = (!tint || dominant) && !own
        ? customHighlightSurface(settings, light, dominant) : null;
    if (surface && (!tint || surface.dominant)) {
        const look = customClassicStyle(surface, state, strength, renderScale);
        return surface.dominant ? {...look, dominant: true} : look;
    }

    const scalesColor = strength > 100 && state !== 'focus';
    const gain = scalesColor ? strength / 100 : 1;
    const border = customBorder(settings, gain, light);
    const borderStyle = border
        ? `border: ${customBorderWidth(settings, renderScale)}px solid ${border};`
        : '';
    const highlight = tint ? tintHighlight(tint) : null;
    if (!highlight) {
        const userColor = userClassicColor(settings, state, light);
        const color = userColor !== null
            ? scaledUserClassicColor(userColor, gain)
            : scalesColor ? stockClassicColor(state, theme === HIGHLIGHT_THEME.LIGHT, gain) : '';
        return stockLook((color ? `background-color: ${color};` : '') + borderStyle);
    }

    const level = gain * {
        hover: highlight.opacity,
        pressed: highlight.opacity * CLASSIC_PRESSED_LEVEL,
        focus: 1,
    }[state];
    return stockLook(`background-color: ${rgba(highlight.color, level)};` + borderStyle);
}

function glassStyle(highlight, [start, end, border], gain, borderOverride) {
    const {color, opacity} = highlight;
    return `background-gradient-start: ${rgba(color, opacity * start * gain)}; ` +
        `background-gradient-end: ${rgba(color, opacity * end * gain)}; ` +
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

// An open panel button looks the same with and without hover, as in the
// stock look. A border color of the style comes with its width, and the
// border of the stock look keeps the width of the layer.
function customGlassStyle(surface, state, strength, panelButton, renderScale) {
    const scale = GLASS_STATE_SCALE[panelButton && state === 'focusHover' ? 'focus' : state] *
        strength / 100;
    const width = surface.border ? `border-width: ${surface.borderWidth * renderScale}px; ` : '';
    return {
        style: surfaceCss({
            ...surface,
            border: surface.border ?? withAlpha(surface.start, GLASS_BORDER_LEVEL),
        }, {scale, painted: needsGradientPaint(surface)}) + width,
        surface,
        scale,
        opaque: customHighlightOpaque(surface, scale),
    };
}

// The inline style of a Glass highlight layer, whether the custom color
// fills the layer opaquely, and whether a hover or pressed style draws it as
// it is, at full layer opacity. Pressing takes the pressed style, hovering
// the hover style, and an open panel button the style of its open state,
// hover unless the caller asks for pressed.
export function customGlassHighlight(settings, options, tint = null) {
    return withFade(settings, options, glassLook(settings, options, tint));
}

function glassLook(
    settings,
    {hovered, focused, pressed = false, strength = 100, theme = HIGHLIGHT_THEME.DARK,
        panelButton = false, open = panelButton && focused, openState = 'hover', tintOpacity,
        useCustom = true, renderScale = 1, dominant = null},
    tint
) {
    if (!hovered && !focused && !pressed)
        return stockLook('');

    const state = pressed ? 'pressed' : focused ? (hovered ? 'focusHover' : 'focus') : 'hover';
    const light = customColorsLight(theme);
    const visualState = pressed && !open ? 'pressed' : open ? openState : hovered ? 'hover' : null;
    const custom = useCustom && !tint;
    const own = (custom || dominant) && visualState
        ? stateHighlight(settings, visualState, light, dominant) : null;
    if (own?.surface && (custom || own.surface.dominant))
        return {...customGlassStyle(own.surface, 'hover', 100, false, renderScale), exact: true};

    const surface = (custom || dominant) && (!own || !custom)
        ? customHighlightSurface(settings, light, dominant) : null;
    if (surface && (custom || surface.dominant)) {
        const look = customGlassStyle(surface, state, strength, panelButton, renderScale);
        return surface.dominant ? {...look, dominant: true} : look;
    }

    const gain = Math.max(100, strength) / 100;
    const border = customBorder(settings, gain, light);
    const width = border ? `border-width: ${customBorderWidth(settings, renderScale)}px; ` : '';
    const highlight = tint ? tintHighlight(tint, tintOpacity) : null;
    if (highlight)
        return stockLook(glassStyle(highlight, GLASS_LEVELS[state], gain, border) + width);
    if (strength > 100) {
        const stockState = pressed
            ? panelButton ? 'focus' : focused ? (hovered ? 'focusHover' : 'focus') : 'hover'
            : state;
        const stock = stockGlassHighlight(stockState, theme, panelButton, hovered);
        return stockLook(glassStyle(stock, stock.levels, gain, border) + width);
    }

    return stockLook(border ? `border-color: ${border}; ${width}` : '');
}

export const PREVIEW_HIGHLIGHT_SETTING_KEYS = Object.freeze(
    Object.values(SURFACE_KEYS.previewHighlight)
);

// Alpha of the highlight of a keyboard-focused window preview as a multiple
// of the hovered one, taken from the stock look (0.16 against 0.12).
const PREVIEW_HIGHLIGHT_SCALE = Object.freeze({
    hover: 1,
    focus: 0.16 / 0.12,
});

// The highlight of a hovered or keyboard-focused window preview, drawn like a
// popup background: the preview color, or else the fill of the custom
// application icon highlight color. Null keeps the stylesheet look.
export function previewHighlightLook(settings, state, light = false) {
    const own = resolveSurface(settings, SURFACE_KEYS.previewHighlight, {fallback: null, light});
    const surface = own ?? customHighlightSurface(settings, light);
    if (!surface)
        return null;

    const scale = PREVIEW_HIGHLIGHT_SCALE[state];
    // The preview item has no border width of its own, so its custom border
    // is drawn inside it and the window thumbnail does not move.
    const painted = needsGradientPaint(surface);
    const border = own?.border && !painted
        ? `box-shadow: inset 0 0 0 ${own.borderWidth}px ${cssRgba(withAlpha(own.border, scale))}; `
        : '';
    return {
        style: surfaceCss({...surface, border: null}, {scale, painted}) + border,
        surface: {...surface, insetBorder: own?.border},
        scale,
    };
}

// The keys the highlight of a window preview is drawn from.
export const PREVIEW_HIGHLIGHT_STYLE_KEYS = Object.freeze(withThemedSiblings([
    ...PREVIEW_HIGHLIGHT_SETTING_KEYS,
    HIGHLIGHT_APPEARANCE_SETTINGS.customEnabled,
    HIGHLIGHT_APPEARANCE_SETTINGS.color,
    HIGHLIGHT_APPEARANCE_SETTINGS.gradientEnabled,
    HIGHLIGHT_APPEARANCE_SETTINGS.gradientColor,
    HIGHLIGHT_APPEARANCE_SETTINGS.gradientDirection,
    HIGHLIGHT_APPEARANCE_SETTINGS.transparency,
]));

// The keys of the hover and pressed styles of the application icon highlight.
export const HIGHLIGHT_STATE_SETTING_KEYS = Object.freeze(highlightStateKeys('highlight-'));

// The keys of every highlight that can override the application icon one.
export const HIGHLIGHT_SCOPE_SETTING_KEYS = Object.freeze(withThemedSiblings(
    Object.values(HIGHLIGHT_STYLE_SCOPES).flatMap(highlightScopeKeys)
));

export const TASKBAR_HIGHLIGHT_SETTING_KEYS = Object.freeze(withThemedSiblings([
    'taskbar-highlight-style',
    'taskbar-glass-refraction-width',
    'taskbar-glass-chromatic-aberration',
    ...CLASSIC_HIGHLIGHT_SETTING_KEYS,
    ...radiusKeysOf(APP_BUTTON_RADIUS_KEY),
    ...radiusKeysOf(FOLDER_ITEM_RADIUS_KEY),
    ...HIGHLIGHT_APPEARANCE_SETTING_KEYS,
    'highlight-color-source',
    'highlight-gradient-color-source',
    ...HIGHLIGHT_STATE_SETTING_KEYS,
    ...HIGHLIGHT_SCOPE_SETTING_KEYS,
    ...FOLDER_POPUP_CELL_KEYS,
]));

export const HIGHLIGHT_DIALOG_SETTING_KEYS = Object.freeze([
    ...HIGHLIGHT_SIZE_SETTING_KEYS,
    ...HIGHLIGHT_LENGTH_SETTING_KEYS,
    ...CLASSIC_HIGHLIGHT_SETTING_KEYS,
    ...HIGHLIGHT_APPEARANCE_SETTING_KEYS,
    ...HIGHLIGHT_BLUR_SETTING_KEYS,
]);
