// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {preservePanelBlurRadiusStyle, syncPanelBlurCornerRadius} from '../integration/blurMyShellRuntime.js';
import {panelPosition} from '../shared/panelPositionUtils.js';
import {COLOR_SOURCE, normalizeStyle} from '../shared/styles.js';
import {FLAT_PANEL_SURFACE, cssRgba, surfaceCss} from '../shared/surfaceStyle.js';
import {syncPanelBlurClasses} from './panelStyleClasses.js';
import {dynamicTransparencyStyle} from './dynamicTransparency.js';

const BORDER_WIDTHS = [1, 2];
const PIXEL_EPSILON = 0.001;

// The look of the taskbar without a style: the flat panel colour at 20%
// transparency, without a border. In the dark theme the Dock also has a
// faint white border.
const DEFAULT_BACKGROUND = {source: COLOR_SOURCE.THEME, transparency: 20};
const DEFAULT_STYLE = normalizeStyle({background: DEFAULT_BACKGROUND});
const DEFAULT_DOCK_DARK_STYLE = normalizeStyle({
    background: DEFAULT_BACKGROUND,
    border: {source: COLOR_SOURCE.CUSTOM, color: 'rgb(255,255,255)', transparency: 80},
});

export function panelBorderWidth(scale) {
    return BORDER_WIDTHS.find(width =>
        Math.abs(width * scale - Math.round(width * scale)) < PIXEL_EPSILON) ??
        BORDER_WIDTHS[0];
}

// The style the panel draws and the opacity that replaces its transparency.
// A window touching the panel gives the touched style, or without one the
// resting look made opaque. Windows XP keeps the default look, opaque.
function panelStyle(settings, light, touched) {
    if (settings.get_boolean('windows-xp-theme-enabled'))
        return {style: DEFAULT_STYLE, opacity: 1, isDefault: true};

    const touchedStyle = touched ? settings.styles.style('taskbarTouched') : null;
    if (touchedStyle)
        return {style: touchedStyle, opacity: null, isDefault: false};

    const style = settings.styles.style('taskbar');
    return {
        style: style ?? (settings.isDock && !light ? DEFAULT_DOCK_DARK_STYLE : DEFAULT_STYLE),
        opacity: touched ? 1 : null,
        isDefault: !style,
    };
}

function lookOf(settings, light, touched, transitionDuration = 0) {
    const {style, opacity, isDefault} = panelStyle(settings, light, touched);
    return {
        surface: settings.styles.surfaceOf(style, {light, fallback: FLAT_PANEL_SURFACE, opacity}),
        isDefault,
        transitionDuration,
    };
}

// What the panel draws now, with or without a window touching it.
export function panelLook(settings, {light, dynamic = false, monitor = null, getGeometry = null}) {
    const {touched, transitionDuration} = dynamicTransparencyStyle(settings, dynamic, monitor, getGeometry);
    return lookOf(settings, light, touched, transitionDuration);
}

export function panelHasBorder(look) {
    return Boolean(look.surface.border);
}

// The blur the panel draws in either look, the resting one first. The theme
// does not matter here: both theme colours of the panel are opaque.
export function panelNativeBlur(settings) {
    const states = settings.get_boolean('transparency-on-unmaximized') ? [false, true] : [false];
    return states
        .map(touched => lookOf(settings, false, touched).surface.blur)
        .find(blur => blur.enabled) ?? null;
}

// The default look keeps the old widths: one pixel on the edge, and the full
// width all around a floating panel.
export function panelBorderStyle(settings, look, {
    fullBorder = false,
    important = false,
    fullWidth = 1,
    color = null,
} = {}) {
    const priority = important ? ' !important' : '';
    let borderStyle =
        `border-top: 0${priority}; ` +
        `border-bottom: 0${priority}; ` +
        `border-left: 0${priority}; ` +
        `border-right: 0${priority}; `;
    if (!panelHasBorder(look))
        return borderStyle;

    const width = look.isDefault
        ? fullBorder ? fullWidth : 1
        : look.surface.borderWidth;
    const border = `${width}px solid ${color ?? cssRgba(look.surface.border)}${priority}`;
    if (fullBorder) {
        borderStyle += `border: ${border}; `;
    } else {
        const borderEdge = {
            top: 'bottom',
            bottom: 'top',
            left: 'right',
            right: 'left',
        }[panelPosition(settings)];
        borderStyle += `border-${borderEdge}: ${border}; `;
    }
    return borderStyle;
}

// Blur My Shell draws the background, so only the border is inline. In the
// Overview it stays as wide but transparent, like the stylesheet rule for it.
// The radius style of Blur My Shell can end in a semicolon, and St ignores
// everything after an empty declaration.
function blurPanelStyle(actor, settings, look, baseStyle) {
    const borderStyle = panelBorderStyle(settings, look, {
        important: true,
        color: actor.has_style_pseudo_class('overview') ? 'transparent' : null,
    });
    const style = preservePanelBlurRadiusStyle(actor, baseStyle)?.replace(/[\s;]+$/, '');
    return style ? `${style}; ${borderStyle}` : borderStyle;
}

function floatingBlurPanelStyle(settings, look, radius) {
    return `border-radius: ${radius}px !important; ` +
        panelBorderStyle(settings, look, {fullBorder: true, important: true});
}

// The panel draws only the background of the surface: its border goes on
// one edge, and the text inside the panel keeps the colours of its items.
export function panelBackgroundStyle(settings, look, {
    originalStyle = '',
    fullBorder = false,
    fullWidth = 1,
} = {}) {
    const borderStyle = panelBorderStyle(settings, look, {fullBorder, fullWidth});
    const backgroundStyle = surfaceCss(
        {...look.surface, border: null, text: null},
        {priority: ' !important', borderWidth: false}
    );
    const transitionStyle = look.transitionDuration > 0
        ? `transition-duration: ${look.transitionDuration}ms; `
        : '';
    const transparencyStyle = backgroundStyle +
        borderStyle +
        transitionStyle +
        'box-shadow: none;';
    const separator = originalStyle.endsWith(';') ? ' ' : '; ';
    return originalStyle
        ? `${originalStyle}${separator}${transparencyStyle}`
        : transparencyStyle;
}

export function panelSurfaceStyle(actor, settings, {
    look,
    light,
    blurActive,
    nativeBlurActive = false,
    floating,
    radius,
    baseStyle = '',
}) {
    blurActive = blurActive && !nativeBlurActive;
    syncPanelBlurClasses(actor, blurActive, light);
    if (floating)
        syncPanelBlurCornerRadius(actor, radius);
    if (blurActive) {
        return floating
            ? [baseStyle, floatingBlurPanelStyle(settings, look, radius)].filter(Boolean).join('; ')
            : blurPanelStyle(actor, settings, look, baseStyle);
    }

    return panelBackgroundStyle(settings, look, {
        originalStyle: [baseStyle, floating ? `border-radius: ${radius}px;` : ''].filter(Boolean).join('; '),
        fullBorder: floating,
    });
}
