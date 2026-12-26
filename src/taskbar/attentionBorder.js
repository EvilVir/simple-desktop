// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Cairo from 'gi://cairo';
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {outlinePoint} from '../shared/iconOutline.js';
import {roundedRectangle} from './runningIndicator.js';

// The spark and trail fade out within this many milliseconds after a lap.
const FADE_DURATION = 350;
const MARK_FADE_DURATION = 120;

function setAttentionLayerOpacity(layer, opacity, fade) {
    if (!fade || !layer.mapped) {
        layer.remove_transition('opacity');
        layer.opacity = opacity;
        return;
    }

    // Syncing the mark again during a fade must not restart it.
    const fading = Boolean(layer.get_transition('opacity'));
    if (fading ? layer._taskbarAttentionFadeTarget === opacity : layer.opacity === opacity)
        return;

    layer._taskbarAttentionFadeTarget = opacity;
    layer.ease({
        opacity,
        duration: MARK_FADE_DURATION,
        mode: Clutter.AnimationMode.EASE_OUT_QUAD,
    });
}

// The mark of an item that wants attention. It fades in and out like the
// border, and declares the fields that fade keeps on it.
export const AttentionMark = GObject.registerClass(
class AttentionMark extends St.Widget {
    constructor(params) {
        super(params);
        this._declareTaskbarState();
    }

    _declareTaskbarState() {
        declareAttentionFade(this);
    }
});

// The opacity a fading layer goes to, and whether it fades out to hide.
function declareAttentionFade(layer) {
    layer._taskbarAttentionFadeTarget = undefined;
    layer._taskbarAttentionFadingOut = false;
}

export function showAttentionLayer(layer, opacity) {
    if (!layer.visible)
        layer.opacity = 0;
    layer._taskbarAttentionFadingOut = false;
    layer.show();
    setAttentionLayerOpacity(layer, opacity, true);
}

export function hideAttentionLayer(layer, fade = true, afterHide = null) {
    const hide = () => {
        layer._taskbarAttentionFadingOut = false;
        layer.hide();
        afterHide?.();
    };
    if (!fade || !layer.visible) {
        layer.remove_transition('opacity');
        hide();
        return;
    }

    if (layer._taskbarAttentionFadingOut)
        return;

    layer._taskbarAttentionFadingOut = true;
    setAttentionLayerOpacity(layer, 0, true);
    const transition = layer.get_transition('opacity');
    if (transition) {
        transition.connect('completed', () => {
            if (layer._taskbarAttentionFadingOut)
                hide();
        });
    } else {
        hide();
    }
}

// The pieces of a rounded rectangle run clockwise from the middle of its top
// edge, each with its length and the point at a fraction of it.
function borderPieces(x, y, width, height, radius) {
    const right = x + width;
    const bottom = y + height;
    const middle = x + width / 2;
    const quarter = Math.PI / 2;
    const line = (x1, y1, x2, y2) => ({
        length: Math.hypot(x2 - x1, y2 - y1),
        at: t => [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t],
    });
    const arc = (centerX, centerY, start) => ({
        length: radius * quarter,
        at: t => [
            centerX + radius * Math.cos(start + quarter * t),
            centerY + radius * Math.sin(start + quarter * t),
        ],
    });
    return [
        line(middle, y, right - radius, y),
        arc(right - radius, y + radius, -quarter),
        line(right, y + radius, right, bottom - radius),
        arc(right - radius, bottom - radius, 0),
        line(right - radius, bottom, x + radius, bottom),
        arc(x + radius, bottom - radius, quarter),
        line(x, bottom - radius, x, y + radius),
        arc(x + radius, y + radius, 2 * quarter),
        line(x + radius, y, middle, y),
    ];
}

function pointAt(pieces, distance) {
    for (const piece of pieces) {
        if (distance <= piece.length)
            return piece.at(piece.length > 0 ? distance / piece.length : 0);
        distance -= piece.length;
    }
    return pieces[pieces.length - 1].at(1);
}

// The border effect of the attention mark: a spark that runs one lap
// clockwise around the border of the mark, leaving a trail of light that
// fades out behind it, or a still border while animations are off. It is
// drawn inside the highlight rectangle of the mark, so nothing clips it. With
// an outline the spark runs along the edge of the icon instead, and the actor
// has room for the glow around it.
export const AttentionBorder = GObject.registerClass(
class AttentionBorder extends St.DrawingArea {
    constructor(params) {
        super(params);
        this._declareTaskbarState();

        this._radius = 0;
        this._renderScale = 1;
        this._scaleFactor = 1;
        this._color = [255, 255, 255];
        this._still = false;
        this._light = false;
        this._timeline = null;
        this._lapDuration = 0;
        this._elapsed = 0;
        this._outline = null;
        this._outlineRect = null;
        this.connect('destroy', () => this._stopTimeline());
    }

    _declareTaskbarState() {
        declareAttentionFade(this);
    }

    // It is redrawn only when the look changes, since the mark is synced
    // often while it stays the same.
    sync({radius, renderScale, scaleFactor, color, still, light, opacity,
        borderWidth, sparkColor, sparkSize, sparkTrail, sparkGlow, outline = null, outlineRect = null}) {
        const previousSparkColor = this._sparkColor;
        const sparkColorChanged = sparkColor
            ? sparkColor.some((value, index) => value !== previousSparkColor?.[index])
            : Boolean(previousSparkColor);
        const changed = radius !== this._radius ||
            renderScale !== this._renderScale ||
            scaleFactor !== this._scaleFactor ||
            still !== this._still ||
            light !== this._light ||
            borderWidth !== this._borderWidth ||
            sparkColorChanged ||
            sparkSize !== this._sparkSize ||
            sparkTrail !== this._sparkTrail ||
            sparkGlow !== this._sparkGlow ||
            outline !== this._outline ||
            ['x', 'y', 'side'].some(name => outlineRect?.[name] !== this._outlineRect?.[name]) ||
            color.some((value, index) => value !== this._color[index]);
        const wasStill = this._still;
        this._radius = radius;
        this._renderScale = renderScale;
        this._scaleFactor = scaleFactor;
        this._color = color;
        this._still = still;
        this._light = light;
        this._opacity = opacity;
        this._borderWidth = borderWidth;
        this._sparkColor = sparkColor;
        this._sparkSize = sparkSize;
        this._sparkTrail = sparkTrail;
        this._sparkGlow = sparkGlow;
        this._outline = outline;
        this._outlineRect = outlineRect;
        if (still || this._timeline)
            showAttentionLayer(this, opacity);
        else if (wasStill)
            hideAttentionLayer(this, false);
        if (changed)
            this.queue_repaint();
    }

    // Runs one lap of the given duration, continues while fading out and
    // then calls back. A lap that is stopped does not call back.
    playLap(duration, onDone) {
        this._stopTimeline();
        this._lapDuration = duration;
        const timeline = new Clutter.Timeline({
            actor: this,
            duration: duration + FADE_DURATION,
        });
        this._timeline = timeline;
        timeline.connectObject(
            'new-frame', () => this.queue_repaint(),
            'stopped', (_timeline, finished) => {
                if (!finished)
                    return;

                timeline.disconnectObject(this);
                this._timeline = null;
                this._lapDuration = 0;
                if (!this._still)
                    hideAttentionLayer(this, false);
                onDone();
            },
            this
        );
        showAttentionLayer(this, this._opacity);
        this.queue_repaint();
        timeline.start();
    }

    stop() {
        if (!this._timeline)
            return;

        // Keep the last frame for the fade when a lap is interrupted.
        this._elapsed = this._timeline.get_elapsed_time();
        this._stopTimeline();
        if (!this._still)
            hideAttentionLayer(this);
    }

    _stopTimeline() {
        const timeline = this._timeline;
        if (!timeline)
            return;

        this._timeline = null;
        timeline.disconnectObject(this);
        timeline.stop();
    }

    vfunc_repaint() {
        const cr = this.get_context();
        const [width, height] = this.get_surface_size();
        const scale = this._renderScale * this._scaleFactor;
        const lineWidth = this._borderWidth * scale;
        const inset = lineWidth / 2;
        const radius = Math.max(0, Math.min(this._radius * scale, width / 2, height / 2));
        if (width > lineWidth && height > lineWidth && (this._still || this._lapDuration)) {
            const [red, green, blue] = this._color.map(value => value / 255);
            if (!this._outline) {
                roundedRectangle(cr, 0, 0, width, height, radius);
                cr.clip();
            }
            cr.setLineWidth(lineWidth);
            if (this._still) {
                roundedRectangle(
                    cr,
                    inset,
                    inset,
                    width - lineWidth,
                    height - lineWidth,
                    Math.max(0, radius - inset)
                );
                cr.setSourceRGBA(red, green, blue, 1);
                cr.stroke();
            } else {
                this._paintLap(cr, width, height, radius, [red, green, blue]);
            }
        }
        cr.$dispose();
    }

    // The path of the spark: its length, and the point at a distance along it.
    _path(width, height, radius, lineWidth) {
        if (this._outline) {
            const outline = this._outline;
            const {x, y, side} = this._outlineRect;
            return [outline.length * side, distance => {
                const [left, top] = outlinePoint(outline, distance / side);
                return [x + left * side, y + top * side];
            }];
        }

        const inset = lineWidth / 2;
        const pieces = borderPieces(
            inset,
            inset,
            width - lineWidth,
            height - lineWidth,
            Math.max(0, radius - inset)
        );
        return [pieces.reduce((sum, piece) => sum + piece.length, 0), distance => pointAt(pieces, distance)];
    }

    // The spark leads the trail, whose light fades with the distance behind
    // it. Keep distances continuous for the trail's length and opacity,
    // wrapping only when looking up a point on the border.
    _paintLap(cr, width, height, radius, color) {
        const scale = this._renderScale * this._scaleFactor;
        const lineWidth = this._borderWidth * scale;
        const [length, at] = this._path(width, height, radius, lineWidth);
        const elapsed = this._timeline?.get_elapsed_time() ?? this._elapsed;
        const travelled = elapsed / this._lapDuration * length;
        const trail = this._sparkTrail * length;
        const tail = Math.max(0, travelled - trail);
        const fade = elapsed > this._lapDuration
            ? Math.max(0, 1 - (elapsed - this._lapDuration) / FADE_DURATION)
            : 1;
        const sparkColor = this._sparkColor?.slice(0, 3).map(value => value / 255) ?? color;
        const strength = fade * (this._sparkColor?.[3] ?? 1);
        if (strength <= 0)
            return;

        const [red, green, blue] = sparkColor;
        const count = Math.ceil((travelled - tail) / scale);
        cr.setLineCap(Cairo.LineCap.BUTT);
        for (let index = 0; index < count; index++) {
            const from = tail + (travelled - tail) * index / count;
            const to = tail + (travelled - tail) * (index + 1) / count;
            const behind = 1 - (travelled - (from + to) / 2) / trail;
            cr.moveTo(...at(from % length));
            cr.lineTo(...at(to % length));
            cr.setSourceRGBA(red, green, blue, behind * behind * strength);
            cr.stroke();
        }

        const [x, y] = at(travelled % length);
        const sparkRadius = this._sparkSize * scale;
        const coreColor = (100 - this._sparkGlow) / 100;
        // White only makes the spark shine against a dark theme.
        const core = this._light
            ? sparkColor
            : sparkColor.map(value => value * coreColor + 1 - coreColor);
        const spark = new Cairo.RadialGradient(x, y, 0, x, y, sparkRadius);
        spark.addColorStopRGBA(0, ...core, strength);
        spark.addColorStopRGBA(0.35, red, green, blue, 0.9 * strength);
        spark.addColorStopRGBA(1, red, green, blue, 0);
        cr.setSource(spark);
        cr.arc(x, y, sparkRadius, 0, 2 * Math.PI);
        cr.fill();
    }
});
