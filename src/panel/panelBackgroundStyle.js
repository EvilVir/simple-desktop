// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {preservePanelBlurRadiusStyle, syncPanelBlurCornerRadius} from '../integration/blurMyShellRuntime.js';
import {panelPosition} from '../shared/panelPositionUtils.js';
import {FLAT_PANEL_SURFACE, SURFACE_KEYS, resolveSurface, surfaceCss} from '../shared/surfaceStyle.js';
import {syncPanelBlurClasses} from './panelStyleClasses.js';
import {dynamicTransparencyStyle} from './dynamicTransparency.js';

const DARK_BORDER_COLOR = '255, 255, 255';
const LIGHT_BORDER_COLOR = '0, 0, 0';
const BORDER_OPACITY = 0.20;
const BORDER_WIDTHS = [1, 2];
const PIXEL_EPSILON = 0.001;

export function panelBorderWidth(scale) {
    return BORDER_WIDTHS.find(width =>
        Math.abs(width * scale - Math.round(width * scale)) < PIXEL_EPSILON) ??
        BORDER_WIDTHS[0];
}

export function panelBorderStyle(settings, light, borderEnabled,
    fullBorder = false, important = false, borderWidth = 1) {
    const position = panelPosition(settings);
    const borderColor = light
        ? LIGHT_BORDER_COLOR
        : DARK_BORDER_COLOR;
    const priority = important ? ' !important' : '';
    let borderStyle =
        `border-top: 0${priority}; ` +
        `border-bottom: 0${priority}; ` +
        `border-left: 0${priority}; ` +
        `border-right: 0${priority}; `;
    if (borderEnabled && fullBorder) {
        borderStyle += `border: ${borderWidth}px solid ` +
            `rgba(${borderColor}, ${BORDER_OPACITY.toFixed(3)})` +
            `${priority}; `;
    } else if (borderEnabled) {
        const borderEdge = {
            top: 'bottom',
            bottom: 'top',
            left: 'right',
            right: 'left',
        }[position];
        borderStyle += `border-${borderEdge}: 1px solid ` +
            `rgba(${borderColor}, ${BORDER_OPACITY.toFixed(3)})` +
            `${priority}; `;
    }
    return borderStyle;
}

export function floatingBlurPanelStyle(settings, light, borderEnabled, radius) {
    return `border-radius: ${radius}px !important; ${panelBorderStyle(settings, light, borderEnabled, true, true)}`;
}

export function panelBackgroundStyle(settings, light, borderEnabled,
    originalStyle = '', fullBorder = false, dynamicOpacity = null,
    transitionDuration = 0, borderWidth = 1) {
    const borderStyle = panelBorderStyle(
        settings,
        light,
        borderEnabled && dynamicOpacity !== 0,
        fullBorder,
        false,
        borderWidth
    );
    const backgroundStyle = surfaceCss(resolveSurface(settings, SURFACE_KEYS.taskbar, {
        light,
        opacity: dynamicOpacity,
        fallback: FLAT_PANEL_SURFACE,
    }), {priority: ' !important'});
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

export function dynamicPanelBackgroundStyle(settings, {
    monitor,
    getGeometry,
    dynamic,
    light,
    borderEnabled,
    baseStyle,
    fullBorder,
    borderWidth = 1,
}) {
    const {dynamicOpacity, transitionDuration} = dynamicTransparencyStyle(settings, dynamic, monitor, getGeometry);
    return panelBackgroundStyle(settings, light, borderEnabled, baseStyle, fullBorder,
        dynamicOpacity, transitionDuration, borderWidth);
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
        return floating
            ? [baseStyle, floatingBlurPanelStyle(settings, light, borderEnabled, radius)].filter(Boolean).join('; ')
            : preservePanelBlurRadiusStyle(actor, baseStyle);
    }

    return dynamicPanelBackgroundStyle(settings, {
        monitor,
        getGeometry,
        dynamic,
        light,
        borderEnabled,
        baseStyle: [baseStyle, floating ? `border-radius: ${radius}px;` : ''].filter(Boolean).join('; '),
        fullBorder: floating,
    });
}
