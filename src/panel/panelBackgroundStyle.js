// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {preservePanelBlurRadiusStyle, syncPanelBlurCornerRadius} from '../integration/blurMyShellRuntime.js';
import {paintSurfaceCss, syncSurfaceGradient} from '../shared/gradientPaint.js';
import {panelPosition} from '../shared/panelPositionUtils.js';
import {
    FLAT_PANEL_SURFACE,
    SURFACE_KEYS,
    cssRgba,
    customPanelColorLight,
    resolveSurface,
    settingsColor,
    settingsOpacity,
    surfaceCss,
    withAlpha,
} from '../shared/surfaceStyle.js';
import {syncPanelBlurClasses} from './panelStyleClasses.js';
import {dynamicTransparencyStyle} from './dynamicTransparency.js';
import {panelLookSettings, syncPanelTouchedClass} from '../shared/panelTouchedKeys.js';

const BORDER_WIDTHS = [1, 2];
const PIXEL_EPSILON = 0.001;

function panelBorderColor(settings, light) {
    const [colorKey, transparencyKey] = light
        ? ['panel-border-light-color', 'panel-border-light-transparency']
        : ['panel-border-color', 'panel-border-transparency'];
    const color = settingsColor(settings, colorKey) ??
        (light ? [0, 0, 0, 1] : [255, 255, 255, 1]);
    return cssRgba(withAlpha(color, settingsOpacity(settings, transparencyKey)));
}

export function panelBorderWidth(scale) {
    return BORDER_WIDTHS.find(width =>
        Math.abs(width * scale - Math.round(width * scale)) < PIXEL_EPSILON) ??
        BORDER_WIDTHS[0];
}

// The width of the style is in pixels of the edge border; a full border
// multiplies it by borderWidth, which keeps it on whole device pixels.
export function panelBorderStyle(settings, light, borderEnabled,
    fullBorder = false, important = false, borderWidth = 1,
    borderColor = panelBorderColor(settings, light)) {
    const position = panelPosition(settings);
    const priority = important ? ' !important' : '';
    const width = settings.get_int('panel-border-width');
    let borderStyle =
        `border-top: 0${priority}; ` +
        `border-bottom: 0${priority}; ` +
        `border-left: 0${priority}; ` +
        `border-right: 0${priority}; `;
    if (borderEnabled && fullBorder) {
        borderStyle += `border: ${width * borderWidth}px solid ${borderColor}${priority}; `;
    } else if (borderEnabled) {
        const borderEdge = {
            top: 'bottom',
            bottom: 'top',
            left: 'right',
            right: 'left',
        }[position];
        borderStyle += `border-${borderEdge}: ${width}px solid ${borderColor}${priority}; `;
    }
    return borderStyle;
}

// Blur My Shell draws the background, so only the border is inline. In the
// Overview it stays as wide but transparent, like the stylesheet rule for it.
// The radius style of Blur My Shell can end in a semicolon, and St ignores
// everything after an empty declaration.
function blurPanelStyle(actor, settings, light, borderEnabled, baseStyle) {
    const borderStyle = panelBorderStyle(settings, light, borderEnabled, false, true, 1,
        actor.has_style_pseudo_class('overview') ? 'transparent' : undefined);
    const style = preservePanelBlurRadiusStyle(actor, baseStyle)?.replace(/[\s;]+$/, '');
    return style ? `${style}; ${borderStyle}` : borderStyle;
}

export function floatingBlurPanelStyle(settings, light, borderEnabled, radius) {
    return `border-radius: ${radius}px !important; ${panelBorderStyle(settings, light, borderEnabled, true, true)}`;
}

export function panelBackgroundStyle(settings, light, borderEnabled,
    originalStyle = '', fullBorder = false, dynamicOpacity = null,
    transitionDuration = 0, borderWidth = 1, actor = null) {
    const borderStyle = panelBorderStyle(
        settings,
        light,
        borderEnabled && dynamicOpacity !== 0,
        fullBorder,
        false,
        borderWidth
    );
    const surface = resolveSurface(settings, SURFACE_KEYS.taskbar, {
        light,
        keysLight: customPanelColorLight(settings),
        opacity: dynamicOpacity,
        fallback: FLAT_PANEL_SURFACE,
    });
    const options = {priority: ' !important'};
    const backgroundStyle = actor ? paintSurfaceCss(actor, surface, options) : surfaceCss(surface, options);
    const transitionStyle = transitionDuration > 0
        ? `transition-duration: ${transitionDuration}ms; `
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

// While a window touches the panel, it is drawn with the style for a
// touching window, and the actor gets a style class for the text of it.
export function dynamicPanelBackgroundStyle(settings, {
    actor = null,
    monitor,
    getGeometry,
    dynamic,
    light,
    borderEnabled,
    baseStyle,
    fullBorder,
    borderWidth = 1,
}) {
    const {dynamicOpacity, transitionDuration, touched} =
        dynamicTransparencyStyle(settings, dynamic, monitor, getGeometry);
    if (actor)
        syncPanelTouchedClass(actor, touched);
    if (touched) {
        settings = panelLookSettings(settings, true);
        borderEnabled = settings.get_boolean(light ? 'panel-border-light-enabled' : 'panel-border-enabled');
    }
    return panelBackgroundStyle(settings, light, borderEnabled, baseStyle, fullBorder,
        dynamicOpacity, transitionDuration, borderWidth, actor);
}

export function panelSurfaceStyle(actor, settings, {
    monitor,
    getGeometry,
    dynamic,
    light,
    borderEnabled,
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
        syncSurfaceGradient(actor, null);
        syncPanelTouchedClass(actor, dynamicTransparencyStyle(settings, dynamic, monitor, getGeometry).touched);
        return floating
            ? [baseStyle, floatingBlurPanelStyle(settings, light, borderEnabled, radius)].filter(Boolean).join('; ')
            : blurPanelStyle(actor, settings, light, borderEnabled, baseStyle);
    }

    return dynamicPanelBackgroundStyle(settings, {
        actor,
        monitor,
        getGeometry,
        dynamic,
        light,
        borderEnabled,
        baseStyle: [baseStyle, floating ? `border-radius: ${radius}px;` : ''].filter(Boolean).join('; '),
        fullBorder: floating,
    });
}
