// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import GLib from 'gi://GLib';

import {
    INSET_BORDER_FILL,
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
import {OPEN_STYLED_KEY} from './styleGroupData.js';
import {surfaceEffectKeys} from './surfaceEffectPlaces.js';
import {elementStyleKey} from './elementStylePlaces.js';
import {NEUTRAL_ICON_COLOR} from './iconColor.js';
import {APP_BUTTON_RADIUS_KEY, FOLDER_ITEM_RADIUS_KEY, radiusKeysOf} from './cornerRadius.js';
import {highlightFadeCss} from './highlightFadeDuration.js';
import {themedKey, withThemedSiblings} from './themedKeys.js';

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

export const APP_HIGHLIGHT_SETTINGS = Object.freeze({
    hoverEnabled: 'classic-highlight-appicon-hover',
    borderRadius: 'classic-highlight-appicon-hover-border-radius',
    focusEnabled: 'classic-focus-highlight',
    focusDominant: 'classic-focus-highlight-dominant',
});

const HIGHLIGHT_APPEARANCE_SETTINGS = Object.freeze({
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
    opacity: 'highlight-blur-opacity',
});

export const HIGHLIGHT_THEME = Object.freeze({
    DARK: 'dark',
    LIGHT: 'light',
    POPUP_LIGHT: 'popup-light',
});

// The stylesheet palette behind an actor. A light folder popup has its own
// palette, because it never sits below a panel with the light theme.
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
    const hover = settings.get_boolean(APP_HIGHLIGHT_SETTINGS.hoverEnabled);
    const focus = settings.get_boolean(APP_HIGHLIGHT_SETTINGS.focusEnabled);
    return item => hover || focus && Boolean(item._taskbarFocused);
}

export const APP_HIGHLIGHT_SETTING_KEYS = Object.freeze(
    Object.values(APP_HIGHLIGHT_SETTINGS)
);

export const HIGHLIGHT_APPEARANCE_SETTING_KEYS = Object.freeze(
    Object.values(HIGHLIGHT_APPEARANCE_SETTINGS)
);

// Alpha of the gradient start, gradient end and border as multiples of the
// hover alpha, taken from the stock highlight (0.16, 0.09 and 0.12 at
// the stock 0.1).
const HIGHLIGHT_LEVELS = Object.freeze({
    hover: [1.6, 0.9, 1.2],
    pressed: [2.8, 1.2, 2.2],
    focus: [2.8, 1.2, 2.2],
    focusHover: [3.4, 1.8, 2.8],
});

// A custom color is drawn like a popup background, with one alpha factor per
// state for both gradient stops and the border, so a single color stays flat
// and a gradient keeps the two stops it was given. The factors are the
// gradient starts of the stock looks against their hover: 0.28 and 0.34
// against 0.16.
const HIGHLIGHT_STATE_SCALE = Object.freeze({
    hover: 1,
    pressed: 1.75,
    focus: 1.75,
    focusHover: 2.125,
});

// A custom highlight without a border color of its own is edged in its
// start color, at the border to fill ratio of the stock look (0.12 to 0.16).
const HIGHLIGHT_BORDER_LEVEL = 0.75;

// How strong a tint color is drawn, where the hover highlight of the stock
// look has an alpha of 0.1.
const TINT_OPACITY = 0.4;

function keyAlpha(settings, key) {
    return parseCssColor(settings.get_string(key))?.[3] ?? 1;
}

// The custom highlight color, resolved like a popup background: the picked
// color times 1 - transparency. Null while the highlight keeps the stock look
// of the stylesheet.
function resolveHighlightSurface(settings, keys, prefix, light, dominant) {
    const surface = resolveSurface(settings, keys, {fallback: null, light});
    if (!surface)
        return surface;

    const startDominant = settings.get_string(`${prefix}color-source`) === 'dominant';
    const endDominant = surface.direction &&
        settings.get_string(`${prefix}gradient-color-source`) === 'dominant';
    if (settings.get_string(`${prefix}color-source`) === 'none')
        surface.blur.unfilled = true;
    if (!startDominant && !endDominant)
        return surface;

    // Without a colour of the icon, that of a grey icon, not the Custom
    // colour parked below the source (fix list F11). The colour may come as
    // a function, called only here, where a source is Icon Dominant: the
    // icon is not read for the other sources.
    const iconColor = typeof dominant === 'function' ? dominant() : dominant;
    // Each key holds the alpha the colour of the icon is drawn with.
    const opacity = settingsOpacity(settings, themedKey(keys.transparency, light));
    const color = key => withAlpha(iconColor ?? NEUTRAL_ICON_COLOR, opacity * keyAlpha(settings, themedKey(key, light)));
    const start = startDominant ? color(keys.color) : surface.start;
    const end = endDominant ? color(keys.gradientColor) : surface.direction ? surface.end : start;
    return {...surface, start, end, translucent: Math.min(start[3], end[3]) < 1, dominant: true};
}

// The surface of a hover card place (elementStylePlaces.js:
// CARD_HOVER_PLACES) from its keys with the prefix, null without a colour of
// its own. Each colour whose source is Icon Dominant is that of the
// window's icon (fix list F33, F43): dominant gives it, for one card.
export function cardHoverSurface(settings, placeId, keys, prefix, light, dominant) {
    const surface = resolveHighlightSurface(settings, keys, prefix, light, dominant);
    if (!surface?.border || settings.get_string(elementStyleKey(placeId, 'borderSource')) !== 'dominant')
        return surface;

    return {...surface, border: iconBorderColor(settings, keys, light, dominant)};
}

// The color of a border whose source is Icon Dominant: that of the icon with
// the alpha its key holds.
function iconBorderColor(settings, keys, light, dominant) {
    const iconColor = typeof dominant === 'function' ? dominant() : dominant;
    const opacity = settingsOpacity(settings, themedKey(keys.borderTransparency, light)) *
        keyAlpha(settings, themedKey(keys.borderColor, light));
    return withAlpha(iconColor ?? NEUTRAL_ICON_COLOR, opacity);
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
        themeBorder: key('theme-border'),
    })];
})));

function stateStyleAssigned(settings, state) {
    return settings.get_boolean(highlightStateKey('highlight-', state, 'style-override'));
}

// The states whose style a state without one of its own takes, in order:
// the look each drew before it had a style of its own. An open highlight
// then takes the style of the state its caller opens on (openState).
const STATE_FALLBACKS = Object.freeze({
    'hover': [],
    'pressed': ['hover'],
    'focus-hover': ['hover'],
});

// The style of a highlight in a state, or null while the state is drawn
// from the highlight style. A state without a style of its own takes the
// style of its fallbacks. The surface is null for a style that keeps the
// theme background.
function stateHighlight(settings, state, light, dominant, openState) {
    const states = state === 'open'
        ? ['open', openState, ...STATE_FALLBACKS[openState]]
        : [state, ...STATE_FALLBACKS[state]];
    const assigned = states.find(candidate => stateStyleAssigned(settings, candidate));
    if (!assigned)
        return null;
    const keys = STATE_SURFACE_KEYS[assigned];
    const surface = resolveHighlightSurface(settings, keys, highlightStateKey('highlight-', assigned, ''), light, dominant);
    const iconBorder = settings.get_boolean(keys.borderCustomEnabled) &&
        settings.get_string(highlightStateKey('highlight-', assigned, 'border-color-source')) === 'dominant'
        ? iconBorderColor(settings, keys, light, dominant) : null;
    return {assigned, iconBorder, surface: surface && iconBorder ? {...surface, border: iconBorder} : surface};
}

// The border of a state with a style of its own over the theme look of its
// state: its own border, or none while its Border is off; the theme border
// only while the style leaves the border to the theme.
function stateBorderStyle(settings, state, renderScale, iconBorder) {
    const keys = STATE_SURFACE_KEYS[state];
    if (!settings.get_boolean(keys.borderCustomEnabled))
        return settings.get_boolean(keys.themeBorder) ? '' : 'border-color: transparent; ';
    const width = `border-width: ${settings.get_int(keys.borderWidth) * renderScale}px; `;
    if (iconBorder)
        return `border-color: ${cssRgba(iconBorder)}; ${width}`;
    const color = parseCssColor(settings.get_string(keys.borderColor));
    const opacity = 1 - settings.get_int(keys.borderTransparency) / 100;
    return color ? `border-color: ${rgba(color, opacity)}; ${width}` : '';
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
// colors. A light folder popup does.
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
// unfilled tells it of a color of None, which paints nothing over its blur.
export function setHighlightLayerStyle(layer, style, opaque = false, unfilled = false) {
    layer._highlightOpaqueCustom = opaque;
    layer._highlightUnfilled = unfilled;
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

// A tint color replaces the highlight color and gradient, for example the
// attention color or the dominant color of an icon.
function tintHighlight(tint, tintOpacity = TINT_OPACITY) {
    const color = parseCssColor(tint);
    return color ? {color, opacity: tintOpacity} : null;
}

function rgba([red, green, blue, alpha], level) {
    return `rgba(${red}, ${green}, ${blue}, ${Math.min(1, alpha * level).toFixed(3)})`;
}

function customBorder(settings, light) {
    const keys = HIGHLIGHT_APPEARANCE_SETTINGS;
    if (!settings.get_boolean(themedKey(keys.borderCustomEnabled, light)))
        return '';

    const color = parseCssColor(settings.get_string(themedKey(keys.borderColor, light)));
    const opacity = 1 - settings.get_int(themedKey(keys.borderTransparency, light)) / 100;
    return color ? rgba(color, opacity) : '';
}

// The width of a custom border, in the pixels of the layer.
function customBorderWidth(settings, renderScale) {
    return settings.get_int(HIGHLIGHT_APPEARANCE_SETTINGS.borderWidth) * renderScale;
}

// The stock look and a tint keep their blur, so only a custom color reports
// an opaque fill.
function stockLook(style) {
    return {style, opaque: false};
}

function tintStyle(highlight, [start, end, border], borderOverride) {
    const {color, opacity} = highlight;
    return `background-gradient-start: ${rgba(color, opacity * start)}; ` +
        `background-gradient-end: ${rgba(color, opacity * end)}; ` +
        `border-color: ${borderOverride || rgba(color, opacity * border)};`;
}

// An open panel button looks the same with and without hover, as in the
// stock look. A border color of the style comes with its width, and the
// border of the stock look keeps the width of the layer.
function customHighlightStyle(surface, state, panelButton, renderScale) {
    const scale = HIGHLIGHT_STATE_SCALE[panelButton && state === 'focusHover' ? 'focus' : state];
    const width = surface.border ? `border-width: ${surface.borderWidth * renderScale}px; ` : '';
    return {
        style: surfaceCss({
            ...surface,
            border: surface.border ?? withAlpha(surface.start, HIGHLIGHT_BORDER_LEVEL),
        }, {scale, painted: needsGradientPaint(surface)}) + width,
        surface,
        scale,
        opaque: customHighlightOpaque(surface, scale),
    };
}

// The inline style of a highlight layer, whether the custom color
// fills the layer opaquely, and whether a state style draws it as it is, at
// full layer opacity. Pressing takes the pressed style, hovering the hover
// style, hovering a focused button the focused hover style, and an open
// panel button the open style, or while it has none that of openState:
// hover unless the caller asks for pressed.
export function customHighlightLook(settings, options, tint = null) {
    return withFade(settings, options, highlightLook(settings, options, tint));
}

function highlightLook(
    settings,
    {hovered, focused, pressed = false, theme = HIGHLIGHT_THEME.DARK,
        panelButton = false, open = panelButton && focused, openState = 'hover', tintOpacity,
        useCustom = true, renderScale = 1, dominant = null, themeOnly = false},
    tint
) {
    // dominant is the colour of the icon, or a function that reads it, which
    // only a state whose source is Icon Dominant calls
    // (resolveHighlightSurface).
    if (!hovered && !focused && !pressed)
        return stockLook('');

    const state = pressed ? 'pressed' : focused ? (hovered ? 'focusHover' : 'focus') : 'hover';
    // Only the theme look of the state, or its tint: the caller draws the
    // style of each state from its own surface.
    if (themeOnly) {
        const highlight = tint ? tintHighlight(tint, tintOpacity) : null;
        return stockLook(highlight ? tintStyle(highlight, HIGHLIGHT_LEVELS[state], '') : '');
    }
    const light = customColorsLight(theme);
    const visualState = pressed && !open ? 'pressed'
        : open ? 'open' : hovered ? (focused ? 'focus-hover' : 'hover') : null;
    const custom = useCustom && !tint;
    const own = (custom || dominant) && visualState
        ? stateHighlight(settings, visualState, light, dominant, openState) : null;
    if (own?.surface && (custom || own.surface.dominant))
        return {...customHighlightStyle(own.surface, 'hover', false, renderScale), exact: true};
    // A state with a style of its own that leaves its Background to the
    // theme draws the theme look of its state with its own border; never
    // the colours or the border of another state (the open Start button drew
    // the border of Hover, whatever Open had).
    if (own && custom)
        return stockLook(stateBorderStyle(settings, own.assigned, renderScale, own.iconBorder));

    const surface = (custom || dominant) && (!own || !custom)
        ? customHighlightSurface(settings, light, dominant) : null;
    if (surface && (custom || surface.dominant)) {
        const look = customHighlightStyle(surface, state, panelButton, renderScale);
        return surface.dominant ? {...look, dominant: true} : look;
    }

    const border = customBorder(settings, light);
    const width = border ? `border-width: ${customBorderWidth(settings, renderScale)}px; ` : '';
    const highlight = tint ? tintHighlight(tint, tintOpacity) : null;
    if (highlight)
        return stockLook(tintStyle(highlight, HIGHLIGHT_LEVELS[state], border) + width);

    return stockLook(border ? `border-color: ${border}; ${width}` : '');
}

const PREVIEW_HIGHLIGHT_SETTING_KEYS = Object.freeze(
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
// dominant gives the colour of the card's window icon.
export function previewHighlightLook(settings, state, light = false, dominant = null) {
    // A style whose Background comes from states without a style keeps the
    // look of the theme (stylePlaces.js:drawnPlaceStyle).
    const own = settings.get_string('window-preview-highlight-color-source') === 'theme' ? null
        : cardHoverSurface(settings, 'previewHighlight', SURFACE_KEYS.previewHighlight,
            'window-preview-highlight-', light, dominant);
    const surface = own ?? customHighlightSurface(settings, light);
    if (!surface)
        return null;

    const scale = PREVIEW_HIGHLIGHT_SCALE[state];
    // The preview item has no border width of its own, so its custom border
    // is drawn inside it and the window thumbnail does not move.
    const painted = needsGradientPaint(surface);
    // Over a fill of alpha 0 the border needs one St can see.
    const unseenFill = !surface.direction && surface.start[3] === 0;
    const border = own?.border && !painted
        ? (unseenFill ? INSET_BORDER_FILL : '') +
            `box-shadow: inset 0 0 0 ${own.borderWidth}px ${cssRgba(withAlpha(own.border, scale))}; `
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
    'window-preview-highlight-color-source',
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
    // The surface effects of the application, folder and Start buttons
    // and of the folder items.
    ...surfaceEffectKeys('appButtons'),
    ...surfaceEffectKeys('folderItems'),
    ...APP_HIGHLIGHT_SETTING_KEYS,
    OPEN_STYLED_KEY,
    ...radiusKeysOf(APP_BUTTON_RADIUS_KEY),
    ...radiusKeysOf(FOLDER_ITEM_RADIUS_KEY),
    ...HIGHLIGHT_APPEARANCE_SETTING_KEYS,
    'highlight-color-source',
    'highlight-gradient-color-source',
    ...HIGHLIGHT_STATE_SETTING_KEYS,
    ...HIGHLIGHT_SCOPE_SETTING_KEYS,
]));
