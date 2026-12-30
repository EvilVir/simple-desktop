// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Adw from 'gi://Adw';
import Pango from 'gi://Pango';
import PangoCairo from 'gi://PangoCairo';

import Cairo from 'cairo';

import {drawnBlendMode} from '../shared/backgroundBlend.js';
import {COLOR_SOURCE, FADED_COLOR_SOURCES} from '../shared/styles.js';
import {shadowOffset} from '../shared/styleEffects.js';
import {parseColor} from '../shared/surfaceStyle.js';
import {alignFraction} from '../shared/textAlign.js';
import {roundedRectangle} from './choiceCards.js';

// Paints one element of a style preview from a style: its fill, border,
// corners, padding, shadows and text. Cairo has no blur, so a shadow or a
// glow is a few rings with falling alpha, which reads the same at preview
// size. Colors are Cairo channels [red, green, blue, alpha] from 0 to 1.

const EFFECT_STEPS = 8;
const FALLBACK_ACCENT = [0.21, 0.52, 0.89, 1];
const DEFAULT_FONT_SIZE = 9;

export function cairoColor(text, fallback = null) {
    const color = typeof text === 'string' ? parseColor(text) : null;
    return color ? [color[0] / 255, color[1] / 255, color[2] / 255, color[3]] : fallback;
}

export function accentColor() {
    const accent = Adw.StyleManager.get_default().get_accent_color_rgba?.();
    return accent ? [accent.red, accent.green, accent.blue, 1] : FALLBACK_ACCENT;
}

function fade(color, transparency) {
    return color ? [color[0], color[1], color[2], color[3] * (1 - transparency / 100)] : null;
}

function mix(first, second, amount) {
    return first.map((channel, index) => channel + (second[index] - channel) * amount);
}

const NOTHING = [0, 0, 0, 0];

// The Blend modes of backgroundBlend.js:BLEND_MODES. The preview draws no
// surface effect, so the background mixes with what is behind the element.
const BLEND_OPERATORS = {
    normal: Cairo.Operator.OVER,
    multiply: Cairo.Operator.MULTIPLY,
    screen: Cairo.Operator.SCREEN,
    overlay: Cairo.Operator.OVERLAY,
    'soft-light': Cairo.Operator.SOFT_LIGHT,
    'color-dodge': Cairo.Operator.COLOR_DODGE,
    'color-burn': Cairo.Operator.COLOR_BURN,
    luminosity: Cairo.Operator.HSL_LUMINOSITY,
    color: Cairo.Operator.HSL_COLOR,
};

// The color of a part of a style ({source, color, colorTransparency}).
function sourceColor(part, themeColor, dominant) {
    const color = plainColor(part.source ?? COLOR_SOURCE.CUSTOM, part.color, themeColor, dominant);
    return FADED_COLOR_SOURCES.includes(part.source) ? fade(color, part.colorTransparency ?? 0) : color;
}

function plainColor(source, custom, themeColor, dominant) {
    switch (source) {
    case COLOR_SOURCE.NONE:
        return NOTHING;
    case COLOR_SOURCE.CUSTOM:
        return cairoColor(custom, themeColor);
    case COLOR_SOURCE.ACCENT:
        return accentColor();
    case COLOR_SOURCE.DOMINANT:
        return dominant ?? themeColor;
    default:
        return themeColor;
    }
}

// The color of the spark of an attention mark, as the Shell draws it
// (taskbarWindowAttention.js:_sparkColor); border is that of the mark, which a
// Custom spark without a color takes. option reads an option of the state.
export function sparkColor(option, keys, border, dominant) {
    const color = option(keys.sparkColor);
    return sourceColor({source: option(keys.sparkColorSource), color,
        colorTransparency: option(keys.sparkColorTransparency)}, border, dominant ?? border);
}

// The color of the progress fill, as the Shell draws it
// (taskbarOverlayController.js): that of the icon, of the indicators or its
// own. theme stands in for the one of the stylesheet.
export function progressFillColor(option, theme, dominant) {
    if (option('fill-icon-color') || option('follow-indicator-colors')) {
        return fade(option('fill-icon-color') ? dominant ?? theme : theme, option('fill-color-transparency'));
    }
    return cairoColor(option('color'), theme);
}

function effectColor(effect) {
    if (!effect)
        return null;
    return fade(sourceColor(effect, [0, 0, 0, 1]), effect.transparency);
}

// An end of a gradient: one of None takes the channels of the other, so the
// gradient fades into nothing, not into black.
export function gradientEnd(own, other) {
    return own?.some(Boolean) ? own : [...(other ?? NOTHING).slice(0, 3), 0];
}

function resolveFill(background, theme, dominant) {
    const start = background.source === COLOR_SOURCE.THEME
        ? theme.fill?.start ?? theme.fill ?? null
        : sourceColor(background, null, dominant);
    if (!background.gradient.enabled) {
        // The theme fill keeps its own gradient, as the stylesheet draws it.
        if (background.source === COLOR_SOURCE.THEME && theme.fill?.start)
            return {...theme.fill, start: fade(theme.fill.start, background.transparency),
                end: fade(theme.fill.end, background.transparency)};
        return fade(start, background.transparency);
    }
    const {gradient} = background;
    const end = sourceColor(gradient, null, dominant);
    return {
        start: fade(gradientEnd(start, end), background.transparency),
        end: fade(gradientEnd(end, start), background.transparency),
        angle: gradient.angle,
        midpoint: gradient.midpoint,
    };
}

function resolveBorder(border, theme, dominant) {
    if (border.source === COLOR_SOURCE.THEME) {
        if (!theme.border)
            return null;
        // A style that only changes the width keeps the color of the theme.
        const width = border.width === 1 ? theme.border.width : border.width;
        return width ? {color: fade(theme.border.color, border.transparency), width} : null;
    }
    const color = sourceColor(border, null, dominant);
    return border.width && color ? {color: fade(color, border.transparency), width: border.width} : null;
}

// What an element draws: the theme look until it has a style, with the
// corners and padding it inherits. theme: {fill, border, text}, where fill
// is a color or {start, end, angle, midpoint}; shape: {radius, padding}.
export function resolveLook(style, theme, shape, dominant = null) {
    const look = {...theme, ...shape, font: null, shadow: null, glow: null, iconShadow: null, textShadow: null, themeTextTransparency: 0};
    if (!style)
        return look;
    const themeText = style.text.source === COLOR_SOURCE.THEME;
    return {
        ...look,
        // A styled element draws no line of the theme (the Show desktop
        // button): its border is the line.
        line: null,
        fill: resolveFill(style.background, theme, dominant),
        blendMode: drawnBlendMode(style),
        border: resolveBorder(style.border, theme, dominant),
        text: themeText ? theme.text :
            fade(sourceColor(style.text, theme.text, dominant), style.text.transparency),
        themeTextTransparency: themeText ? style.text.transparency : 0,
        font: style.font,
        textHalign: style.textHalign,
        textValign: style.textValign,
        shadow: style.shadow,
        glow: style.glow,
        iconShadow: style.iconShadow,
        textShadow: style.textShadow,
    };
}

export function insetRect({x, y, width, height}, padding) {
    if (!padding)
        return {x, y, width, height};
    return {
        x: x + padding.left,
        y: y + padding.top,
        width: Math.max(width - padding.left - padding.right, 1),
        height: Math.max(height - padding.top - padding.bottom, 1),
    };
}

function shapePath(cr, {x, y, width, height}, radius, grow = 0) {
    roundedRectangle(cr, x - grow, y - grow, width + 2 * grow, height + 2 * grow, Math.max(radius + grow, 0));
}

// The gradient of gradientPaint.js: a CSS angle across the box, the two
// colors meeting half way at the mid point.
function gradientSource({x, y, width, height}, {start, end, angle, midpoint}) {
    const radians = angle * Math.PI / 180;
    const dx = Math.sin(radians);
    const dy = -Math.cos(radians);
    const half = (Math.abs(width * dx) + Math.abs(height * dy)) / 2;
    const cx = x + width / 2;
    const cy = y + height / 2;
    const pattern = new Cairo.LinearGradient(cx - dx * half, cy - dy * half, cx + dx * half, cy + dy * half);
    pattern.addColorStopRGBA(0, ...start);
    pattern.addColorStopRGBA(midpoint / 100, ...mix(start, end, 0.5));
    pattern.addColorStopRGBA(1, ...end);
    return pattern;
}

function setFill(cr, rect, fill) {
    if (fill.start)
        cr.setSource(gradientSource(rect, {angle: 180, midpoint: 50, ...fill}));
    else
        cr.setSourceRGBA(...fill);
}

// A solid outline of the effect's size along the shape, then rings over its
// spread, the outermost faintest.
function paintRings(cr, rect, radius, effect, inside) {
    const color = effectColor(effect);
    const step = effect.spread / EFFECT_STEPS;
    cr.save();
    if (inside) {
        shapePath(cr, rect, radius);
        cr.clip();
        if (effect.size > 0) {
            cr.setLineWidth(effect.size);
            cr.setSourceRGBA(...color);
            shapePath(cr, rect, radius, -effect.size / 2);
            cr.stroke();
        }
        cr.setLineWidth(step + 0.5);
        for (let index = 0; index < EFFECT_STEPS; index++) {
            cr.setSourceRGBA(...color.slice(0, 3), color[3] * (1 - index / EFFECT_STEPS));
            shapePath(cr, rect, radius, -(effect.size + (index + 0.5) * step));
            cr.stroke();
        }
    } else {
        // Only outside the shape, so a translucent fill shows no shadow.
        cr.rectangle(rect.x - 100, rect.y - 100, rect.width + 200, rect.height + 200);
        shapePath(cr, rect, radius);
        cr.setFillRule(Cairo.FillRule.EVEN_ODD);
        cr.clip();
        const [dx, dy] = shadowOffset(effect);
        const shifted = {...rect, x: rect.x + dx, y: rect.y + dy};
        for (let index = EFFECT_STEPS; index > 0; index--) {
            cr.setSourceRGBA(...color.slice(0, 3), color[3] * 2 / EFFECT_STEPS);
            shapePath(cr, shifted, radius, effect.size + index * step);
            cr.fill();
        }
    }
    cr.restore();
}

export function paintElement(cr, rect, look) {
    const radius = Math.min(look.radius ?? 0, rect.width / 2, rect.height / 2);
    if (look.shadow)
        paintRings(cr, rect, radius, look.shadow, false);
    if (look.fill) {
        shapePath(cr, rect, radius);
        setFill(cr, rect, look.fill);
        cr.setOperator(BLEND_OPERATORS[look.blendMode] ?? Cairo.Operator.OVER);
        cr.fill();
        cr.setOperator(Cairo.Operator.OVER);
    }
    if (look.glow)
        paintRings(cr, rect, radius, look.glow, true);
    if (look.border) {
        const {width, color} = look.border;
        cr.setLineWidth(width);
        cr.setSourceRGBA(...color);
        shapePath(cr, rect, radius, -width / 2);
        cr.stroke();
    }
}

// A soft blot behind an icon for its icon shadow.
export function paintIconShadow(cr, {x, y, size}, effect) {
    if (!effect)
        return;
    const color = effectColor(effect);
    const step = effect.spread / EFFECT_STEPS;
    const [dx, dy] = shadowOffset(effect);
    const rect = {x: x + size * 0.1 + dx, y: y + size * 0.1 + dy, width: size * 0.8, height: size * 0.8};
    for (let index = EFFECT_STEPS; index > 0; index--) {
        cr.setSourceRGBA(...color.slice(0, 3), color[3] * 2 / EFFECT_STEPS);
        shapePath(cr, rect, size * 0.2, index * step / 2);
        cr.fill();
    }
}

function fontDescription(font, size, bold) {
    const description = Pango.FontDescription.from_string(font?.family ?? 'Sans');
    description.set_size((font?.size ?? size) * Pango.SCALE);
    description.set_weight(font?.weight ?? (bold ? Pango.Weight.BOLD : Pango.Weight.NORMAL));
    description.set_style(font?.italic ? Pango.Style.ITALIC : Pango.Style.NORMAL);
    return description;
}

let measuring = null;

// The size of a label as paintLabel draws it in a font, so the previews
// size their sample elements to their text, translated or in a larger
// font.
export function labelSize(text, font, {size = DEFAULT_FONT_SIZE, bold = false} = {}) {
    measuring ??= PangoCairo.FontMap.get_default().create_context();
    const layout = Pango.Layout.new(measuring);
    layout.set_text(text, -1);
    layout.set_font_description(fontDescription(font, size, bold));
    const [, logical] = layout.get_pixel_extents();
    return {width: logical.width, height: logical.height};
}

// A label centered in rect (or starting at its left with align 'start'),
// clipped to it, in the text color, font and text shadow of the look. The
// text alignment of the look moves it within rect.
export function paintLabel(cr, text, rect, look, {size = DEFAULT_FONT_SIZE, bold = false, align = 'center'} = {}) {
    const layout = PangoCairo.create_layout(cr);
    layout.set_text(text, -1);
    layout.set_font_description(fontDescription(look.font, size, bold));
    const [, logical] = layout.get_pixel_extents();
    const xFraction = alignFraction(look.textHalign) ?? (align === 'center' ? 0.5 : 0);
    const yFraction = alignFraction(look.textValign) ?? 0.5;
    const x = rect.x + (rect.width - logical.width) * xFraction;
    const y = rect.y + (rect.height - logical.height) * yFraction;
    cr.save();
    cr.rectangle(rect.x - 4, rect.y - 4, rect.width + 8, rect.height + 8);
    cr.clip();
    const transparency = look.themeTextTransparency ?? 0;
    if (look.textShadow) {
        const color = fade(effectColor(look.textShadow), transparency);
        const spread = look.textShadow.spread / 4;
        const [shadowX, shadowY] = shadowOffset(look.textShadow);
        for (const [dx, dy] of [[-spread, 0], [spread, 0], [0, -spread], [0, spread], [0, 0]]) {
            cr.setSourceRGBA(...color.slice(0, 3), color[3] / 3);
            cr.moveTo(x + dx + shadowX, y + dy + shadowY);
            PangoCairo.show_layout(cr, layout);
        }
    }
    cr.setSourceRGBA(...fade(look.text, transparency));
    cr.moveTo(x, y);
    PangoCairo.show_layout(cr, layout);
    cr.restore();
}
