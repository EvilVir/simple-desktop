// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {
    MAX_RUNNING_INDICATORS,
    drawRunningIndicatorMarks,
    runningIndicatorIsPill,
    runningIndicatorPositionIsHorizontal,
} from '../shared/runningIndicatorSettings.js';

const ANIMATION_DURATION = 150;
const SEGMENT_GAP = 2;
const PILL_CONTAINER_LENGTH = 20;
const PILL_SINGLE_LENGTH = 8;
const PILL_MULTIPLE_LENGTH = 18;
const PILL_RADIUS = 999;
const ANIMATED_PROPERTIES = ['width', 'height', 'x', 'y', 'opacity'];

const [, FALLBACK_COLOR] = Cogl.Color.from_string('#8d8d8d');

function setColor(cr, color, scale = 1) {
    cr.setSourceRGBA(
        color.red * scale / 255,
        color.green * scale / 255,
        color.blue * scale / 255,
        color.alpha / 255
    );
}

export function roundedRectangle(cr, x, y, width, height, radius) {
    const right = x + width;
    const bottom = y + height;
    cr.newSubPath();
    cr.arc(right - radius, y + radius, radius, -Math.PI / 2, 0);
    cr.arc(right - radius, bottom - radius, radius, 0, Math.PI / 2);
    cr.arc(x + radius, bottom - radius, radius, Math.PI / 2, Math.PI);
    cr.arc(x + radius, y + radius, radius, Math.PI, 3 * Math.PI / 2);
    cr.closePath();
}

function clipToHighlight(cr, horizontal, position, highlight, size, radius, cross) {
    const limit = Math.min(radius, cross / 2, highlight.length / 2);
    if (limit <= 0)
        return;

    const crossStart = position === 'bottom' || position === 'right'
        ? size - cross
        : 0;
    roundedRectangle(
        cr,
        horizontal ? highlight.start : crossStart,
        horizontal ? crossStart : highlight.start,
        horizontal ? highlight.length : cross,
        horizontal ? cross : highlight.length,
        limit
    );
    cr.clip();
}

function colorAt(colors, index) {
    return colors[Math.min(index, colors.length - 1)];
}

function drawRunningIndicator(area, state, colors) {
    const {count, style, position, focused, radius, cross, highlight} = state;
    const number = Math.min(count, MAX_RUNNING_INDICATORS);
    if (number < 1)
        return;

    const [areaWidth, areaHeight] = area.get_surface_size();
    if (areaWidth < 1 || areaHeight < 1)
        return;

    const horizontal = runningIndicatorPositionIsHorizontal(position);
    const areaSize = horizontal ? areaWidth : areaHeight;
    const size = horizontal ? areaHeight : areaWidth;
    const cr = area.get_context();

    clipToHighlight(cr, horizontal, position, highlight, size, radius, cross);

    drawRunningIndicatorMarks(cr, {
        style, horizontal, length: areaSize, size, number, focused, colorCount: colors.length,
    }, (scale, index) => setColor(cr, colorAt(colors, index), scale));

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
        this._glassStart = 0;
        this._glassLength = 0;
        this._count = 0;
        this._focused = false;
        this._color = null;
        this._colors = null;
        this._colorsKey = null;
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

    update({x, y, length, thickness, cross, glassStart, glassLength, position, style, count,
        focused, color, colors = null, radius = null}, animate = false) {
        const horizontal = runningIndicatorPositionIsHorizontal(position);
        const width = horizontal ? length : thickness;
        const height = horizontal ? thickness : length;
        const moved = this._position !== position ||
            this._style !== style ||
            this._length !== length ||
            this._thickness !== thickness ||
            this._cross !== cross ||
            this._glassStart !== glassStart ||
            this._glassLength !== glassLength;

        this._position = position;
        this._style = style;
        this._length = length;
        this._thickness = thickness;
        this._cross = cross;
        this._glassStart = glassStart;
        this._glassLength = glassLength;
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
        this._syncColor(color, colors);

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

    _syncColor(color, colors) {
        const fill = color ? `background-color: ${color};` : null;
        const segmentStyle = `border-radius: ${PILL_RADIUS}px; ${fill ?? ''}`;
        const key = colors ? colors.join(',') : null;
        if (this._color !== color || this._colorsKey !== key) {
            this._color = color;
            this._colors = colors;
            this._colorsKey = key;
            this._colorSource.set_style(fill);
            this._area.queue_repaint();
            this._fadeArea.queue_repaint();
        }

        const secondaryColor = colors?.[1] ?? color;
        const secondaryFill = secondaryColor
            ? `background-color: ${secondaryColor};`
            : '';
        const secondaryStyle =
            `border-radius: ${PILL_RADIUS}px; ${secondaryFill}`;
        if (this._segmentStyle === segmentStyle &&
            this._secondaryStyle === secondaryStyle)
            return;

        this._segmentStyle = segmentStyle;
        this._secondaryStyle = secondaryStyle;
        this._primary.set_style(segmentStyle);
        this._secondary.set_style(secondaryStyle);
    }

    // The color the indicator is drawn in for a color setting (null for the
    // color of the theme), as [red, green, blue].
    resolveColor(value) {
        const color = this._resolveColors(value ? [value] : null)[0];
        return [color.red, color.green, color.blue];
    }

    _resolveColors(colors) {
        let theme = null;
        const resolve = value => {
            if (value) {
                const [ok, parsed] = Cogl.Color.from_string(value);
                if (ok)
                    return parsed;
            }
            if (!theme) {
                // Off the stage (a mode switch rebuilds the taskbar) the
                // source has no style: get_theme_node() would log an
                // St-CRITICAL and answer an empty node, so the fallback.
                theme = this._colorSource.get_stage()
                    ? this._colorSource.get_theme_node().get_background_color()
                    : FALLBACK_COLOR;
                // The color set may be one that paints nothing (None).
                if (!theme.alpha && !this._color)
                    theme = FALLBACK_COLOR;
            }
            return theme;
        };
        return colors ? colors.map(resolve) : [resolve(null)];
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
            colors = this._resolveColors(this._colors);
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
            cross: this._cross * scale,
            highlight: {
                start: this._glassStart * scale,
                length: this._glassLength * scale,
            },
        }, colors);
    }
});
