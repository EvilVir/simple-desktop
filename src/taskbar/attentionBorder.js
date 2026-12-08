// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Cairo from 'gi://cairo';
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

const BORDER_WIDTH = 2;
const SPARK_RADIUS = 5;
// The trail is as long as the stretch the spark covers in this part of a lap.
const TRAIL_LENGTH = 0.4;
// The trail left after a lap fades out within this many milliseconds.
const FADE_DURATION = 350;
// How much of the color the core of the spark keeps on a dark theme, the rest
// being white. On a light theme, where white does not shine, it keeps all.
const SPARK_CORE_COLOR = 0.3;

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
// drawn inside the glass rectangle of the mark, so nothing clips it.
export const AttentionBorder = GObject.registerClass(
class AttentionBorder extends St.DrawingArea {
    constructor(params) {
        super(params);

        this._radius = 0;
        this._renderScale = 1;
        this._scaleFactor = 1;
        this._color = [255, 255, 255];
        this._still = false;
        this._light = false;
        this._timeline = null;
        this._lapDuration = 0;
        this.connect('destroy', () => this._stopTimeline());
    }

    // It is redrawn only when the look changes, since the mark is synced
    // often while it stays the same.
    sync({radius, renderScale, scaleFactor, color, still, light}) {
        const changed = radius !== this._radius ||
            renderScale !== this._renderScale ||
            scaleFactor !== this._scaleFactor ||
            still !== this._still ||
            light !== this._light ||
            color.some((value, index) => value !== this._color[index]);
        this._radius = radius;
        this._renderScale = renderScale;
        this._scaleFactor = scaleFactor;
        this._color = color;
        this._still = still;
        this._light = light;
        this.visible = still || Boolean(this._timeline);
        if (changed)
            this.queue_repaint();
    }

    // Runs one lap of the given duration, lets the trail fade out and then
    // calls back. A lap that is stopped does not call back.
    playLap(duration, onDone) {
        this.stop();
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
                this.visible = this._still;
                onDone();
            },
            this
        );
        this.show();
        this.queue_repaint();
        timeline.start();
    }

    stop() {
        if (!this._timeline)
            return;

        this._stopTimeline();
        this.visible = this._still;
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
        const lineWidth = BORDER_WIDTH * scale;
        const inset = lineWidth / 2;
        const radius = Math.max(0, Math.min(this._radius * scale, width / 2, height / 2));
        if (width > lineWidth && height > lineWidth && (this._still || this._timeline)) {
            const [red, green, blue] = this._color.map(value => value / 255);
            roundedRectangle(cr, 0, 0, width, height, radius);
            cr.clip();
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

    // The spark leads the trail, whose light fades with the distance behind
    // it. After the lap the spark rests where it started, while the end of
    // the trail catches up and the rest fades out.
    _paintLap(cr, width, height, radius, color) {
        const scale = this._renderScale * this._scaleFactor;
        const lineWidth = BORDER_WIDTH * scale;
        const inset = lineWidth / 2;
        const pieces = borderPieces(
            inset,
            inset,
            width - lineWidth,
            height - lineWidth,
            Math.max(0, radius - inset)
        );
        const length = pieces.reduce((sum, piece) => sum + piece.length, 0);
        const elapsed = this._timeline.get_elapsed_time();
        const travelled = elapsed / this._lapDuration * length;
        const head = Math.min(travelled, length);
        const trail = TRAIL_LENGTH * length;
        const tail = Math.max(0, travelled - trail);
        const strength = elapsed > this._lapDuration
            ? Math.max(0, 1 - (elapsed - this._lapDuration) / FADE_DURATION)
            : 1;
        if (strength <= 0)
            return;

        const [red, green, blue] = color;
        const count = head > tail ? Math.ceil((head - tail) / scale) : 0;
        cr.setLineCap(Cairo.LineCap.BUTT);
        for (let index = 0; index < count; index++) {
            const from = tail + (head - tail) * index / count;
            const to = tail + (head - tail) * (index + 1) / count;
            const behind = 1 - (head - (from + to) / 2) / trail;
            cr.moveTo(...pointAt(pieces, from));
            cr.lineTo(...pointAt(pieces, to));
            cr.setSourceRGBA(red, green, blue, behind * behind * strength);
            cr.stroke();
        }

        const [x, y] = pointAt(pieces, head);
        const sparkRadius = SPARK_RADIUS * scale;
        const core = this._light
            ? color
            : color.map(value => value * SPARK_CORE_COLOR + 1 - SPARK_CORE_COLOR);
        const spark = new Cairo.RadialGradient(x, y, 0, x, y, sparkRadius);
        spark.addColorStopRGBA(0, ...core, strength);
        spark.addColorStopRGBA(0.35, red, green, blue, 0.9 * strength);
        spark.addColorStopRGBA(1, red, green, blue, 0);
        cr.setSource(spark);
        cr.arc(x, y, sparkRadius, 0, 2 * Math.PI);
        cr.fill();
    }
});
