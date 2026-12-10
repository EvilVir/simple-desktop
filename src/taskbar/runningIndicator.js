// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Cairo from 'cairo';
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {
    MAX_RUNNING_INDICATORS,
    runningIndicatorIsPill,
    runningIndicatorPositionIsHorizontal,
} from '../shared/runningIndicatorSettings.js';
import {cssRgba, surfaceCss, withAlpha} from '../shared/surfaceStyle.js';

const ANIMATION_DURATION = 150;
const SEGMENT_GAP = 2;
const PILL_CONTAINER_LENGTH = 20;
const PILL_SINGLE_LENGTH = 8;
const PILL_MULTIPLE_LENGTH = 18;
const PILL_RADIUS = 999;
const ANIMATED_PROPERTIES = ['width', 'height', 'x', 'y', 'opacity'];

const FALLBACK_COLOR = [141, 141, 141, 1];

// A paint is what a style draws on the indicator: start and end colors as
// [r, g, b, a] with the direction of their gradient (null for a flat fill),
// and the border with its width. A null start takes the color of the theme
// at the given opacity, and a null paint is the color of the theme.

// The paint of a style of an indicator, or null for the color of the theme.
// A background left to the theme keeps the theme color at the transparency
// of the style.
export function indicatorPaint(styles, style, options = {}) {
    const surface = styles.surfaceOf(style, options);
    if (!surface)
        return null;

    return {
        start: surface.start,
        end: surface.end,
        direction: surface.direction,
        border: surface.border,
        borderWidth: surface.borderWidth,
        opacity: 1 - style.background.transparency / 100,
    };
}

function sourceStop(pattern, offset, [red, green, blue, alpha], scale) {
    pattern.addColorStopRGBA(offset, red * scale / 255, green * scale / 255,
        blue * scale / 255, alpha);
}

// Fills the current path with a paint, darkened by the scale, and edges it
// with the border of the paint. A gradient spans the whole area.
function fillPaint(cr, paint, bounds, scale = 1) {
    const {start, end, direction} = paint;
    if (direction) {
        const pattern = new Cairo.LinearGradient(0, 0,
            direction === 'horizontal' ? bounds.width : 0,
            direction === 'horizontal' ? 0 : bounds.height);
        sourceStop(pattern, 0, start, scale);
        sourceStop(pattern, 1, end, scale);
        cr.setSource(pattern);
    } else {
        const [red, green, blue, alpha] = start;
        cr.setSourceRGBA(red * scale / 255, green * scale / 255, blue * scale / 255, alpha);
    }
    if (!paint.border) {
        cr.fill();
        return;
    }

    cr.fillPreserve();
    const [red, green, blue, alpha] = paint.border;
    cr.setSourceRGBA(red / 255, green / 255, blue / 255, alpha);
    cr.setLineWidth(paint.borderWidth * bounds.scale);
    cr.stroke();
}

function drawRectangle(cr, horizontal, distance, length, size) {
    cr.newSubPath();
    if (horizontal)
        cr.rectangle(distance, 0, length, size);
    else
        cr.rectangle(0, distance, size, length);
}

function roundedRectangle(cr, x, y, width, height, radius) {
    const right = x + width;
    const bottom = y + height;
    cr.newSubPath();
    cr.arc(right - radius, y + radius, radius, -Math.PI / 2, 0);
    cr.arc(right - radius, bottom - radius, radius, 0, Math.PI / 2);
    cr.arc(x + radius, bottom - radius, radius, Math.PI / 2, Math.PI);
    cr.arc(x + radius, y + radius, radius, Math.PI, 3 * Math.PI / 2);
    cr.closePath();
}

function clipToGlass(cr, horizontal, position, glass, size, radius, cross) {
    const limit = Math.min(radius, cross / 2, glass.length / 2);
    if (limit <= 0)
        return;

    const crossStart = position === 'bottom' || position === 'right'
        ? size - cross
        : 0;
    roundedRectangle(
        cr,
        horizontal ? glass.start : crossStart,
        horizontal ? crossStart : glass.start,
        horizontal ? glass.length : cross,
        horizontal ? cross : glass.length,
        limit
    );
    cr.clip();
}

function colorAt(colors, index) {
    return colors[Math.min(index, colors.length - 1)];
}

function drawSplit(cr, horizontal, areaSize, size, colors, number, draw) {
    if (colors.length < 2 || number < 2) {
        draw(colors[0]);
        return;
    }

    for (let i = 0; i < number; i++) {
        const start = Math.round(i * areaSize / number);
        const end = Math.round((i + 1) * areaSize / number);
        cr.save();
        drawRectangle(cr, horizontal, start, end - start, size);
        cr.clip();
        draw(colorAt(colors, i));
        cr.restore();
    }
}

function drawMetro(cr, horizontal, areaSize, size, color, focused, bounds) {
    const blackenedLength = areaSize / 48;
    const darkenedLength = (focused ? 2 : 10) * areaSize / 48;
    const solidDarkLength = areaSize - darkenedLength;
    const solidLength = solidDarkLength - blackenedLength;

    drawRectangle(cr, horizontal, 0, solidLength, size);
    fillPaint(cr, color, bounds);

    drawRectangle(cr, horizontal, solidLength, blackenedLength, size);
    fillPaint(cr, color, bounds, 0.3);

    drawRectangle(cr, horizontal, solidDarkLength, darkenedLength, size);
    fillPaint(cr, color, bounds, 0.7);
}

function drawCiliora(cr, horizontal, areaSize, size, colors, number, bounds) {
    const mark = number > 1
        ? Math.max(1, Math.min(
            size,
            Math.floor(areaSize / (4 * (number - 1)))
        ))
        : size;
    const length = areaSize - mark * 2 * (number - 1);
    drawRectangle(cr, horizontal, 0, length, size);
    fillPaint(cr, colors[0], bounds);
    for (let i = 1; i < number; i++) {
        drawRectangle(cr, horizontal, length + i * 2 * mark - mark, mark, size);
        fillPaint(cr, colorAt(colors, i), bounds);
    }
}

function markSpacing(areaSize, size, number) {
    const spacing = Math.max(
        Math.ceil(size / 2),
        Math.ceil(areaSize / 18)
    );
    if (number < 2)
        return spacing;

    return Math.max(1, Math.min(
        spacing,
        Math.floor((areaSize - number) / (number - 1))
    ));
}

function markLength(areaSize, size, number, spacing, preferred) {
    const spaced = Math.floor(
        (areaSize - (number + 1) * spacing) / number
    );
    if (spaced >= Math.min(preferred, size))
        return Math.min(preferred, spaced);

    return Math.max(1, Math.min(
        preferred,
        Math.floor((areaSize - (number - 1) * spacing) / number)
    ));
}

function drawDots(cr, horizontal, areaSize, size, colors, number, spacing, bounds) {
    const radius = size / 2;
    const offset = Math.floor(
        (areaSize - number * size - (number - 1) * spacing) / 2
    );
    cr.translate(horizontal ? offset : 0, horizontal ? 0 : offset);
    for (let i = 0; i < number; i++) {
        cr.newSubPath();
        const distance = (2 * i + 1) * radius + i * spacing;
        cr.arc(
            horizontal ? distance : radius,
            horizontal ? radius : distance,
            radius,
            0,
            2 * Math.PI
        );
        fillPaint(cr, colorAt(colors, i), bounds);
    }
}

function drawRunningIndicator(area, state, colors) {
    const {count, style, position, focused, radius, cross, glass, scale} = state;
    const number = Math.min(count, MAX_RUNNING_INDICATORS);
    if (number < 1)
        return;

    const [areaWidth, areaHeight] = area.get_surface_size();
    if (areaWidth < 1 || areaHeight < 1)
        return;

    const horizontal = runningIndicatorPositionIsHorizontal(position);
    const areaSize = horizontal ? areaWidth : areaHeight;
    const size = horizontal ? areaHeight : areaWidth;
    const spacing = markSpacing(areaSize, size, number);
    const cr = area.get_context();
    const bounds = {width: areaWidth, height: areaHeight, scale};

    clipToGlass(cr, horizontal, position, glass, size, radius, cross);

    if (style === 'solid' || (style === 'metro' && number <= 1)) {
        drawSplit(cr, horizontal, areaSize, size, colors, number, color => {
            drawRectangle(cr, horizontal, 0, areaSize, size);
            fillPaint(cr, color, bounds);
        });
    } else if (style === 'metro') {
        drawSplit(cr, horizontal, areaSize, size, colors, number, color =>
            drawMetro(cr, horizontal, areaSize, size, color, focused, bounds));
    } else if (style === 'ciliora') {
        drawCiliora(cr, horizontal, areaSize, size, colors, number, bounds);
    } else if (style === 'dots') {
        drawDots(cr, horizontal, areaSize, size, colors, number, spacing, bounds);
    } else {
        let length;
        let offset = 0;
        if (style === 'segmented') {
            length = Math.ceil((areaSize - (number - 1) * spacing) / number);
        } else {
            const preferred = style === 'dashes'
                ? Math.max(size * 2, Math.floor(areaSize / 4) - spacing)
                : size;
            length = markLength(areaSize, size, number, spacing, preferred);
            offset = Math.floor(
                (areaSize - number * length - (number - 1) * spacing) / 2
            );
        }
        for (let i = 0; i < number; i++) {
            drawRectangle(
                cr,
                horizontal,
                offset + i * (length + spacing),
                length,
                size
            );
            fillPaint(cr, colorAt(colors, i), bounds);
        }
    }

    cr.$dispose();
}

function drawKey(style, count, focused) {
    if (style === 'solid')
        return style;
    if (style === 'metro')
        return count > 1 ? `metro:multiple:${focused}` : 'metro:single';
    return `${style}:${count}`;
}

export const RunningIndicator = GObject.registerClass(
class RunningIndicator extends St.Widget {
    constructor(styleClass, radiusSource = null) {
        super({
            style_class: styleClass,
            layout_manager: new Clutter.FixedLayout(),
            clip_to_allocation: false,
        });
        this._radiusSource = radiusSource;
        this._radiusOverride = null;
        this._colorSource = new St.Widget({
            style_class: `${styleClass}-color-source`,
            visible: false,
        });
        this._fadeArea = new St.DrawingArea({visible: false});
        this._area = new St.DrawingArea({visible: false});
        this._pill = new St.Widget({
            layout_manager: new Clutter.FixedLayout(),
            visible: false,
        });
        this._area.set_pivot_point(0, 0);
        this._fadeArea.set_pivot_point(0, 0);
        this._pill.set_pivot_point(0, 0);
        this._primary = new St.Widget({
            style_class: `${styleClass}-segment`,
        });
        this._secondary = new St.Widget({
            style_class: `${styleClass}-segment`,
            visible: false,
        });
        this._pill.add_child(this._primary);
        this._pill.add_child(this._secondary);
        this.add_child(this._colorSource);
        this.add_child(this._fadeArea);
        this.add_child(this._area);
        this.add_child(this._pill);
        this._style = 'rounded';
        this._position = 'bottom';
        this._renderScale = 1;
        this._length = 0;
        this._thickness = 0;
        this._cross = 0;
        this._inset = 0;
        this._count = 0;
        this._focused = false;
        this._indicatorPaint = null;
        this._paints = null;
        this._paintKey = null;
        this._segmentStyle = null;
        this._secondaryStyle = null;
        this._pillKey = null;
        this._drawKey = null;
        this._drawState = null;
        this._fadeState = null;
        this._fadeColors = null;
        this._paintedColors = null;
        this._area.connect('repaint', () => this._paint(this._area,
            this._drawState));
        this._fadeArea.connect('repaint', () => this._paint(this._fadeArea,
            this._fadeState));
    }

    setRenderScale(scale) {
        if (this._renderScale === scale)
            return;

        this._renderScale = scale;
        const inverseScale = 1 / scale;
        this._area.set_scale(inverseScale, inverseScale);
        this._fadeArea.set_scale(inverseScale, inverseScale);
        this._pill.set_scale(inverseScale, inverseScale);
        this._pillKey = null;

        if (this._length < 1)
            return;

        const horizontal = runningIndicatorPositionIsHorizontal(
            this._position
        );
        const width = horizontal ? this._length : this._thickness;
        const height = horizontal ? this._thickness : this._length;
        for (const area of [this._area, this._fadeArea])
            this._setPaintAreaSize(area, width, height);

        if (runningIndicatorIsPill(this._style)) {
            this._syncPill(false);
            return;
        }

        this._area.queue_repaint();
        this._fadeArea.queue_repaint();
    }

    update({x, y, length, thickness, cross, inset, position, style, count,
        focused, paint = null, paints = null, radius = null}, animate = false) {
        const horizontal = runningIndicatorPositionIsHorizontal(position);
        const width = horizontal ? length : thickness;
        const height = horizontal ? thickness : length;
        const moved = this._position !== position ||
            this._style !== style ||
            this._length !== length ||
            this._thickness !== thickness ||
            this._cross !== cross ||
            this._inset !== inset;

        this._position = position;
        this._style = style;
        this._length = length;
        this._thickness = thickness;
        this._cross = cross;
        this._inset = inset;
        this._count = Math.min(count, MAX_RUNNING_INDICATORS);
        this._focused = focused;
        this._radiusOverride = radius;
        this.set_position(x, y);
        this.set_size(width, height);
        for (const area of [this._area, this._fadeArea]) {
            this._setPaintAreaSize(area, width, height);
        }
        if (moved)
            this._pillKey = null;
        this._syncPaint(paint, paints);

        const pill = runningIndicatorIsPill(style);
        this._pill.visible = pill;
        this._area.visible = !pill;
        if (pill) {
            this._endFade();
            this._syncPill(animate && !moved);
            return;
        }

        const key = drawKey(style, this._count, focused);
        const previousKey = this._drawKey;
        const previousState = this._drawState;
        this._drawKey = key;
        this._drawState = {
            style,
            count: this._count,
            focused,
        };
        if (animate && !moved && previousKey !== null && previousKey !== key)
            this._startFade(previousState);
        else
            this._endFade();
        this._area.queue_repaint();
    }

    _startFade(previousState) {
        this._fadeState = previousState;
        this._fadeColors = this._paintedColors;
        this._area.remove_transition('opacity');
        this._fadeArea.remove_transition('opacity');
        this._fadeArea.visible = true;
        this._fadeArea.opacity = 255;
        this._fadeArea.queue_repaint();
        this._area.opacity = 0;
        this._area.ease({
            opacity: 255,
            duration: ANIMATION_DURATION,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
        });
        this._fadeArea.ease({
            opacity: 0,
            duration: ANIMATION_DURATION,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            onComplete: () => {
                this._fadeArea.visible = false;
                this._fadeState = null;
                this._fadeColors = null;
            },
        });
    }

    _endFade() {
        this._area.remove_transition('opacity');
        this._fadeArea.remove_transition('opacity');
        this._area.opacity = 255;
        this._fadeArea.visible = false;
        this._fadeState = null;
        this._fadeColors = null;
    }

    _syncPaint(paint, paints) {
        const key = JSON.stringify([paint, paints]);
        if (this._paintKey !== key) {
            this._indicatorPaint = paint;
            this._paints = paints;
            this._paintKey = key;
            this._area.queue_repaint();
            this._fadeArea.queue_repaint();
        }

        const segmentStyle = this._segmentCss(paint);
        const secondaryStyle = this._segmentCss(paints?.[1] ?? paint);
        if (this._segmentStyle === segmentStyle &&
            this._secondaryStyle === secondaryStyle)
            return;

        this._segmentStyle = segmentStyle;
        this._secondaryStyle = secondaryStyle;
        this._primary.set_style(segmentStyle);
        this._secondary.set_style(secondaryStyle);
    }

    // A pill segment draws a paint through CSS. One whose color is the
    // theme's keeps the stylesheet background.
    _segmentCss(paint) {
        let style = `border-radius: ${PILL_RADIUS}px; `;
        if (!paint)
            return style;

        if (paint.start)
            style += surfaceCss({...paint, border: null}, {borderWidth: false});
        if (paint.border) {
            style += `border: ${paint.borderWidth * this._renderScale}px solid ` +
                `${cssRgba(paint.border)};`;
        }
        return style;
    }

    _themeColor() {
        const color = this._colorSource.get_theme_node().get_background_color();
        return color.alpha
            ? [color.red, color.green, color.blue, color.alpha / 255]
            : FALLBACK_COLOR;
    }

    // The paint as drawn, with the color of the theme filled in.
    resolvePaint(paint) {
        if (paint?.start)
            return paint;

        const color = withAlpha(this._themeColor(), paint?.opacity ?? 1);
        return {
            start: color,
            end: color,
            direction: null,
            border: paint?.border ?? null,
            borderWidth: paint?.borderWidth ?? null,
        };
    }

    _resolvePaints() {
        return (this._paints ?? [this._indicatorPaint]).map(paint => this.resolvePaint(paint));
    }

    _syncPill(animate) {
        const horizontal = runningIndicatorPositionIsHorizontal(this._position);
        const even = this._length % 2 === 0;
        const parity = even ? 0 : 1;
        const container = PILL_CONTAINER_LENGTH + parity;
        const multiple = this._count > 1;
        let bar = PILL_SINGLE_LENGTH - parity;
        if (this._focused)
            bar = container;
        else if (multiple)
            bar = PILL_MULTIPLE_LENGTH - parity;

        const show = this._focused && multiple;
        const segmentGap = container % 2 === 0
            ? SEGMENT_GAP
            : SEGMENT_GAP + 1;
        const secondaryLength = Math.max(
            1,
            Math.floor((container - segmentGap) / 2)
        );
        const primaryLength = show
            ? bar - segmentGap - secondaryLength
            : bar;
        const primaryOffset = (container - bar) / 2;
        const secondaryOffset = show
            ? primaryOffset + primaryLength + segmentGap
            : primaryOffset + primaryLength;
        const key = `${container}:${primaryLength}:${primaryOffset}:` +
            `${secondaryOffset}:${show}`;
        if (this._pillKey === key)
            return;

        this._pillKey = key;
        const containerOffset = Math.floor((this._length - container) / 2);
        this._pill.set_position(
            horizontal ? containerOffset : 0,
            horizontal ? 0 : containerOffset
        );
        this._pill.set_size(
            (horizontal ? container : this._thickness) * this._renderScale,
            (horizontal ? this._thickness : container) * this._renderScale
        );
        this._setCrossExtent(this._primary);
        this._setCrossExtent(this._secondary);
        this._setMainExtent(this._secondary, secondaryLength);

        const mainPosition = horizontal ? 'x' : 'y';
        const mainSize = horizontal ? 'width' : 'height';

        if (!animate) {
            for (const property of ANIMATED_PROPERTIES) {
                this._primary.remove_transition(property);
                this._secondary.remove_transition(property);
            }
            this._setMainExtent(this._primary, primaryLength);
            this._setMainOffset(this._primary, primaryOffset);
            this._setMainOffset(this._secondary, secondaryOffset);
            this._secondary.opacity = 255;
            this._secondary.visible = show;
            return;
        }

        this._primary.ease({
            [mainSize]: primaryLength * this._renderScale,
            [mainPosition]: primaryOffset * this._renderScale,
            duration: ANIMATION_DURATION,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
        });

        if (show) {
            if (!this._secondary.visible) {
                this._setMainOffset(this._secondary, primaryOffset + bar);
                this._secondary.opacity = 0;
                this._secondary.visible = true;
            }
            this._secondary.ease({
                [mainPosition]: secondaryOffset * this._renderScale,
                opacity: 255,
                duration: ANIMATION_DURATION,
                mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            });
            return;
        }

        this._secondary.ease({
            [mainPosition]: secondaryOffset * this._renderScale,
            opacity: 0,
            duration: ANIMATION_DURATION,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            onComplete: () => {
                this._secondary.visible = false;
                this._secondary.opacity = 255;
            },
        });
    }

    _setMainExtent(segment, length) {
        length *= this._renderScale;
        if (runningIndicatorPositionIsHorizontal(this._position))
            segment.set_width(length);
        else
            segment.set_height(length);
    }

    _setMainOffset(segment, offset) {
        offset *= this._renderScale;
        if (runningIndicatorPositionIsHorizontal(this._position))
            segment.set_x(offset);
        else
            segment.set_y(offset);
    }

    _setCrossExtent(segment) {
        if (runningIndicatorPositionIsHorizontal(this._position)) {
            segment.set_height(this._thickness * this._renderScale);
            segment.set_y(0);
        } else {
            segment.set_width(this._thickness * this._renderScale);
            segment.set_x(0);
        }
    }

    _setPaintAreaSize(area, width, height) {
        area.set_position(0, 0);
        area.set_size(
            width * this._renderScale,
            height * this._renderScale
        );
    }

    _cornerRadius() {
        if (this._radiusOverride !== null)
            return this._radiusOverride;

        if (!this._radiusSource)
            return 0;

        return this._radiusSource.get_theme_node().get_border_radius(
            St.Corner.TOPLEFT
        ) / this._renderScale;
    }

    _paint(area, state) {
        if (!state || this._length < 1)
            return;

        const fading = area === this._fadeArea;
        let colors = fading ? this._fadeColors : null;
        if (!colors)
            colors = this._resolvePaints();
        if (!fading)
            this._paintedColors = colors;
        const [areaWidth, areaHeight] = area.get_surface_size();
        const horizontal = runningIndicatorPositionIsHorizontal(this._position);
        const scale = (horizontal ? areaWidth : areaHeight) / this._length;
        drawRunningIndicator(area, {
            count: state.count,
            style: state.style,
            focused: state.focused,
            position: this._position,
            radius: this._cornerRadius() * scale,
            scale,
            cross: this._cross * scale,
            glass: {
                start: -this._inset * scale,
                length: (this._length + this._inset * 2) * scale,
            },
        }, colors);
    }
});
