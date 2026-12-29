// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The shadows of a style: a shadow outside the shape of an element, a glow
// inside it, and the shadows of its icons and text. Each is null or
// {color, transparency, size, spread, offset, angle}, kept in a style key as JSON
// (an empty string for none). One that takes the accent color of GNOME also has
// source: 'accent', and one of no color source: 'none'; both keep their own
// color for when they are Custom again. The accent color has a
// colorTransparency of its own besides, where it is not opaque. The
// size is the width of a solid outline along the edge, the spread the width of
// the blur that fades it out. The shadow and the glow are painted by an effect
// on the actor that draws the element, from the corners of its theme node, so
// the shadow never shows through a translucent fill and the glow never leaves
// the shape. Icons and text take CSS shadows at size 0 and an outline shader
// property above 0.

import {POPUP_RADIUS_SCOPES} from './cornerRadius.js';

export const EFFECT_FIELDS = Object.freeze(['shadow', 'glow', 'iconShadow', 'textShadow']);
export const MAX_SHADOW_SIZE = 80;
export const MAX_SHADOW_SPREAD = 80;
// A shadow falls this far at most, to the side of its angle or, below zero,
// to the opposite one.
export const MAX_SHADOW_OFFSET = 40;
const DEFAULT_SHADOW_ANGLE = 180;
export const TEXT_SHADOW_OUTLINE_PROPERTY = '-simple-taskbar-text-shadow';
export const ICON_SHADOW_OUTLINE_PROPERTY = '-simple-taskbar-icon-shadow';

// The popups keep their shadows in keys of their own, as they keep their
// corners (see cornerRadius.js); icons in a popup belong to its items.
export const POPUP_EFFECT_FIELDS = Object.freeze(['shadow', 'glow', 'textShadow']);
// The popups without a style of their own take these, as they take the
// global popup style.
const GLOBAL_POPUP_EFFECT_PREFIX = 'popup';
const kebab = text => text.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`);

// The key of an effect of a popup scope, or of the global popup style for a
// null scope.
export function popupEffectKey(scope, field) {
    return `${scope ?? GLOBAL_POPUP_EFFECT_PREFIX}-style-${kebab(field)}`;
}

function cardEffects(scope) {
    return Object.freeze(Object.fromEntries(EFFECT_FIELDS.map(field => [field, popupEffectKey(scope, field)])));
}

// The effect keys of each popup place, by field.
export const POPUP_EFFECT_KEYS = Object.freeze(Object.fromEntries(
    [...Object.entries(POPUP_RADIUS_SCOPES), ['popups', null]].map(([placeId, scope]) =>
        [placeId, Object.freeze(Object.fromEntries(POPUP_EFFECT_FIELDS.map(field =>
            [field, popupEffectKey(scope, field)])))])));

// The bar, the badges and the progress bars draw no element of their own either; their
// shadows also take keys of their own. The bar has a pair for each of its
// states.
export const BAR_EFFECT_KEYS = Object.freeze({shadow: 'bar-style-shadow', glow: 'bar-style-glow'});
export const BAR_TOUCHED_EFFECT_KEYS = Object.freeze({
    shadow: 'bar-touched-style-shadow',
    glow: 'bar-touched-style-glow',
});
export const BADGE_EFFECT_KEYS = Object.freeze({shadow: 'badge-style-shadow', glow: 'badge-style-glow'});

// The effect keys of each place with keys of its own, by field.
export const STYLE_EFFECT_KEYS = Object.freeze({
    ...POPUP_EFFECT_KEYS,
    previewHighlight: cardEffects('window-preview-highlight'),
    gridAltTabHighlight: cardEffects('grid-alt-tab-highlight'),
    taskbar: BAR_EFFECT_KEYS,
    taskbarTouched: BAR_TOUCHED_EFFECT_KEYS,
    notificationBadges: BADGE_EFFECT_KEYS,
});

// The source of the color of an effect; without one it is its own color.
const ACCENT_SOURCE = 'accent';
const NONE_SOURCE = 'none';
const NO_COLOR = 'rgba(0,0,0,0)';

// Three channels and at most an alpha, all numbers, as surfaceStyle.js:parseColor
// reads them.
const COLOR_PATTERN = /^rgba?\(\s*\d+[\s,]+\d+[\s,]+\d+(?:[\s,]+(?:\d+\.?\d*|\.\d+))?\s*\)$/;

function integer(value, lower, upper, fallback) {
    return Number.isInteger(value) ? Math.min(Math.max(value, lower), upper) : fallback;
}

// A copy holding only valid values, or null. An effect saved before it had
// a spread kept only the width of its blur, in its size. An effect of its own
// color holds no source, as before there was one, so a stored style reads and
// compares as it did.
export function normalizeEffect(raw) {
    if (!raw || typeof raw !== 'object')
        return null;
    const legacy = raw.spread === undefined && raw.size !== undefined;
    return {
        color: typeof raw.color === 'string' && COLOR_PATTERN.test(raw.color) ? raw.color : 'rgb(0,0,0)',
        transparency: integer(raw.transparency, 0, 100, 50),
        size: legacy ? 0 : integer(raw.size, 0, MAX_SHADOW_SIZE, 0),
        spread: integer(legacy ? raw.size : raw.spread, 0, MAX_SHADOW_SPREAD, 8),
        offset: integer(raw.offset, -MAX_SHADOW_OFFSET, MAX_SHADOW_OFFSET, 0),
        angle: integer(raw.angle, 0, 359, DEFAULT_SHADOW_ANGLE),
        ...[ACCENT_SOURCE, NONE_SOURCE].includes(raw.source) ? {source: raw.source} : {},
        ...integer(raw.colorTransparency, 0, 100, 0) ? {colorTransparency: integer(raw.colorTransparency, 0, 100, 0)} : {},
    };
}

// The value of a style key for an effect of a style, with the accent color in
// place of its source, so everything that draws the key gets a plain color.
export function effectText(effect, accent) {
    if (!effect)
        return '';
    const {source, colorTransparency = 0, ...own} = effect;
    if (source === NONE_SOURCE)
        return JSON.stringify({...own, color: NO_COLOR});
    if (source !== ACCENT_SOURCE)
        return JSON.stringify(own);
    const [red, green, blue] = accent.match(/[\d.]+/g);
    const color = colorTransparency ? `rgba(${red},${green},${blue},${(100 - colorTransparency) / 100})` : accent;
    return JSON.stringify({...own, color});
}

// The value of a text shadow key for a shadow whose letters paint nothing
// (the color None): the theme engine draws a shadow from its letters, so the
// extension draws it, at size 0 too (styleEffectPaint.js).
export function outlinedEffectText(text) {
    return text ? JSON.stringify({...JSON.parse(text), outlined: true}) : text;
}

// The effect a style key holds, with its color as [red, green, blue, alpha]
// and its transparency applied, or null.
export function readEffect(text) {
    if (!text)
        return null;
    let raw;
    try {
        raw = JSON.parse(text);
    } catch {
        return null;
    }
    const effect = normalizeEffect(raw);
    const parts = effect.color.match(/[\d.]+/g).map(Number);
    const alpha = (parts[3] ?? 1) * (1 - effect.transparency / 100);
    return {
        color: [parts[0], parts[1], parts[2], alpha],
        size: effect.size,
        spread: effect.spread,
        offset: effect.offset,
        angle: effect.angle,
        ...raw.outlined === true ? {outlined: true} : {},
    };
}

export function readStyleEffects(settings, keys) {
    return Object.fromEntries(Object.entries(keys).map(([field, key]) => [field, readEffect(settings.get_string(key))]));
}

// Compass angles start at up. Positive screen coordinates go right and down.
export function shadowOffset({offset, angle = DEFAULT_SHADOW_ANGLE}) {
    const radians = angle * Math.PI / 180;
    const pixel = value => Math.round(value * 1000) / 1000;
    return [pixel(Math.sin(radians) * offset), pixel(-Math.cos(radians) * offset)];
}

function rgbaCss([red, green, blue, alpha]) {
    return `rgba(${red}, ${green}, ${blue}, ${alpha.toFixed(3)})`;
}

function shadowCss(property, outlineProperty, effect) {
    if (!effect)
        return '';
    const [x, y] = shadowOffset(effect);
    const horizontal = x === 0 ? '0' : `${x}px`;
    if (effect.size > 0 || effect.outlined) {
        return `${property}: none; ` +
            `${outlineProperty}: ${horizontal} ${y}px ${effect.spread}px ${effect.size}px ${rgbaCss(effect.color)}; `;
    }
    return `${property}: ${horizontal} ${y}px ${effect.spread}px ${rgbaCss(effect.color)}; `;
}

// The text of an element and its children inherit a text shadow.
export function textShadowCss(effect) {
    return shadowCss('text-shadow', TEXT_SHADOW_OUTLINE_PROPERTY, effect);
}

// An icon takes its shadow only from its own style.
export function iconShadowCss(effect) {
    return shadowCss('icon-shadow', ICON_SHADOW_OUTLINE_PROPERTY, effect);
}
