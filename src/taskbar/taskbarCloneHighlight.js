// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Graphene from 'gi://Graphene';
import Meta from 'gi://Meta';
import St from 'gi://St';

import {mirrorSurfaceGradient} from '../shared/gradientPaint.js';

const GRADIENT_DIRECTIONS = new Map([
    [St.GradientType.VERTICAL, 'vertical'],
    [St.GradientType.HORIZONTAL, 'horizontal'],
    [St.GradientType.RADIAL, 'radial'],
]);

// St eases the transitions of a theme node the same way.
const FADE_MODE = Clutter.AnimationMode.EASE_IN_OUT_QUAD;

const channels = color => [color.red, color.green, color.blue, color.alpha];

function cssColor([red, green, blue, alpha]) {
    return `rgba(${Math.round(red)}, ${Math.round(green)}, ${Math.round(blue)}, ${(alpha / 255).toFixed(3)})`;
}

// The paint of a layer: its background, gradient and border. Lengths are
// in stylesheet pixels.
function nodeLook(node, themeScale) {
    const [gradient, start, end] = node.get_background_gradient();
    return {
        background: channels(node.get_background_color()),
        gradient: GRADIENT_DIRECTIONS.get(gradient) ?? null,
        start: channels(start),
        end: channels(end),
        border: node.get_border_width(St.Side.TOP) / themeScale,
        borderColor: channels(node.get_border_color(St.Side.TOP)),
    };
}

function lookCss(look) {
    let style = `background-color: ${cssColor(look.background)}; `;
    if (look.gradient) {
        style += `background-gradient-direction: ${look.gradient}; ` +
            `background-gradient-start: ${cssColor(look.start)}; ` +
            `background-gradient-end: ${cssColor(look.end)}; `;
    }
    if (look.border > 0)
        style += `border: ${look.border}px solid ${cssColor(look.borderColor)}; `;
    return style;
}

// The look part way from one look to another. A look without a gradient
// fades its background into the stops, and one without a border its
// transparent border color into the other.
function mixLooks(from, to, progress) {
    const mix = (a, b) => a.map((value, index) => value + (b[index] - value) * progress);
    const stops = look => look.gradient ? [look.start, look.end] : [look.background, look.background];
    const borderColor = look => look.border > 0 ? look.borderColor : [...look.borderColor.slice(0, 3), 0];
    const [fromStart, fromEnd] = stops(from);
    const [toStart, toEnd] = stops(to);
    return {
        background: mix(from.background, to.background),
        gradient: to.gradient ?? from.gradient,
        start: mix(fromStart, toStart),
        end: mix(fromEnd, toEnd),
        border: from.border > 0 && to.border > 0
            ? from.border + (to.border - from.border) * progress
            : Math.max(from.border, to.border),
        borderColor: mix(borderColor(from), borderColor(to)),
    };
}

// A clone that shows an item enlarged scales the border of its highlight with
// the item. The highlight layers are drawn instead by copies below the clone,
// at the place and size the clone shows them, with the border at the width of
// the layer and the corner radius scaled with the zoom. The copies sit on
// whole pixels, so the border stays sharp while the clone moves.
export class TaskbarCloneHighlight {
    constructor({clone, container, source, layers}) {
        this._clone = clone;
        this._container = container;
        this._source = source;
        this._laterId = 0;
        this._copies = [];
        for (const layer of layers) {
            if (!layer || !source.contains(layer))
                continue;

            const chain = [];
            for (let actor = layer; actor !== source; actor = actor.get_parent())
                chain.push(actor);
            const copy = new St.Widget({reactive: false});
            copy.set_pivot_point(0, 0);
            container.insert_child_below(copy, clone);
            layer.connectObject(
                'style-changed', () => this._queueSync(),
                'notify::allocation', () => this._queueSync(),
                'notify::scale-x', () => this._queueSync(),
                'notify::scale-y', () => this._queueSync(),
                this
            );
            for (const actor of chain) {
                actor.connectObject(
                    'notify::opacity', () => this._queueSync(),
                    'notify::visible', () => this._queueSync(),
                    this
                );
            }
            const unlinkGradient = mirrorSurfaceGradient(layer, copy);
            this._copies.push({
                layer, chain, copy, unlinkGradient,
                target: null, targetCss: null, shown: null, style: null, fade: null, start: null,
            });
        }
        if (!this._copies.length)
            return;

        this._startFromPreviousLooks();

        for (const actor of [clone, container]) {
            actor.connectObject(
                'notify::allocation', () => this._queueSync(),
                'notify::scale-x', () => this._queueSync(),
                'notify::scale-y', () => this._queueSync(),
                'notify::translation-x', () => this._queueSync(),
                'notify::translation-y', () => this._queueSync(),
                'notify::opacity', () => this._queueSync(),
                this
            );
        }
        this._sync();
    }

    destroy() {
        if (this._laterId) {
            global.compositor.get_laters().remove(this._laterId);
            this._laterId = 0;
        }
        for (const entry of this._copies) {
            const {layer, chain, copy, unlinkGradient} = entry;
            this._stopFade(entry);
            unlinkGradient();
            layer.disconnectObject(this);
            for (const actor of chain)
                actor.disconnectObject(this);
            layer.set_opacity_override(-1);
            copy.destroy();
        }
        this._copies = [];
        this._clone.disconnectObject(this);
        this._container.disconnectObject(this);
        this._clone = null;
        this._container = null;
        this._source = null;
    }

    // A copy made while its layer fades into a new look, as when the icon is
    // magnified on hover, starts from the look the layer fades from, so the
    // copy fades too instead of showing the new look at once.
    _startFromPreviousLooks() {
        const themeScale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        const now = GLib.get_monotonic_time();
        for (const entry of this._copies) {
            const {layer} = entry;
            const previous = layer._highlightPreviousNode;
            if (!previous || !layer.get_stage())
                continue;

            const fade = layer.get_theme_node().get_transition_duration();
            if (fade <= 0 || now - layer._highlightStyleTime > fade * 1000)
                continue;

            entry.start = {
                look: nodeLook(previous, themeScale),
                elapsed: (now - layer._highlightStyleTime) / 1000,
            };
        }
    }

    _queueSync() {
        if (this._laterId)
            return;

        this._laterId = global.compositor.get_laters().add(
            Meta.LaterType.BEFORE_REDRAW,
            () => {
                this._laterId = 0;
                this._sync();
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    _sync() {
        if (!this._container.get_stage())
            return;

        const themeScale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        const pixel = this._container.get_resource_scale();
        const [originX, originY] = this._container.get_transformed_position();
        const snap = (origin, start, size) => {
            const first = Math.round((origin + start) * pixel) / pixel;
            const last = Math.round((origin + start + size) * pixel) / pixel;
            return [first - origin, Math.max(last - first, 0)];
        };
        for (const entry of this._copies) {
            const {layer, chain, copy} = entry;
            const [width, height] = layer.get_allocation_box().get_size();
            const opacity = Math.round(chain.reduce(
                (value, actor) => value * actor.opacity / 255,
                this._clone.opacity
            ));
            const shown = opacity > 0 && width > 0 && height > 0 &&
                chain.every(actor => actor.visible);
            copy.visible = shown;
            // The clone still paints the layer, unseen while the copy shows
            // it. A hidden ancestor, such as the glass host that the attention
            // animation replaces with a moving clone of it, leaves the layer
            // to that clone.
            layer.set_opacity_override(shown ? 0 : -1);
            if (!shown)
                continue;

            copy.opacity = opacity;
            const rect = this._layerRect(layer, width, height);
            const [x, snappedWidth] = snap(originX, rect.x, rect.width);
            const [y, snappedHeight] = snap(originY, rect.y, rect.height);
            copy.set_position(x, y);
            copy.set_scale(layer.scale_x, layer.scale_y);
            copy.set_size(snappedWidth / layer.scale_x, snappedHeight / layer.scale_y);
            const zoom = rect.width / (width * layer.scale_x);
            this._syncCopyStyle(entry, layer.get_theme_node(), zoom, themeScale);
        }
    }

    // A new style of the layer restarts a transition of St from the look it
    // names, and the zoom changes the corner radius of the copy on every
    // frame, so the copy fades between the looks of its layer by itself,
    // with the radius of the moment.
    _syncCopyStyle(entry, node, zoom, themeScale) {
        const target = nodeLook(node, themeScale);
        const targetCss = lookCss(target);
        if (targetCss !== entry.targetCss) {
            const start = entry.start;
            entry.start = null;
            this._startFade(entry, start?.look ?? entry.shown, node.get_transition_duration(), start?.elapsed ?? 0);
            entry.target = target;
            entry.targetCss = targetCss;
        }
        const look = entry.fade
            ? mixLooks(entry.fade.from, entry.target, entry.fade.timeline.get_progress())
            : entry.target;
        entry.shown = look;
        const radius = Math.round(node.get_border_radius(St.Corner.TOPLEFT) / themeScale * zoom);
        const style = `${entry.fade ? lookCss(look) : entry.targetCss}border-radius: ${radius}px;`;
        if (style === entry.style)
            return;

        entry.style = style;
        entry.copy.set_style(style);
    }

    // Only a change from a shown look fades, for as long as the layer does,
    // continuing a fade the layer began before the copy was made.
    _startFade(entry, from, duration, elapsed) {
        this._stopFade(entry);
        if (!from || duration <= 0 || elapsed >= duration || !St.Settings.get().enable_animations)
            return;

        const timeline = new Clutter.Timeline({actor: entry.copy, duration, progress_mode: FADE_MODE});
        entry.fade = {from, timeline};
        timeline.connectObject(
            'new-frame', () => this._sync(),
            'completed', () => {
                this._stopFade(entry);
                this._sync();
            },
            this
        );
        timeline.start();
        if (elapsed > 0)
            timeline.advance(elapsed);
    }

    _stopFade(entry) {
        if (!entry.fade)
            return;

        entry.fade.timeline.disconnectObject(this);
        entry.fade.timeline.stop();
        entry.fade = null;
    }

    // The rect of the layer in the container, where the clone paints it. A
    // clone paints its source scaled to its own size, which its transform
    // does not include.
    _layerRect(layer, width, height) {
        const [sourceWidth, sourceHeight] = this._source.get_size();
        const [cloneWidth, cloneHeight] = this._clone.get_size();
        const scaleX = sourceWidth > 0 ? cloneWidth / sourceWidth : 1;
        const scaleY = sourceHeight > 0 ? cloneHeight / sourceHeight : 1;
        const corners = [[0, 0], [width, height]].map(([x, y]) => {
            const point = layer.apply_relative_transform_to_point(
                this._source, new Graphene.Point3D({x, y, z: 0}));
            return this._clone.apply_relative_transform_to_point(
                this._container,
                new Graphene.Point3D({x: point.x * scaleX, y: point.y * scaleY, z: 0})
            );
        });
        const x = Math.min(corners[0].x, corners[1].x);
        const y = Math.min(corners[0].y, corners[1].y);
        return {
            x,
            y,
            width: Math.max(corners[0].x, corners[1].x) - x,
            height: Math.max(corners[0].y, corners[1].y) - y,
        };
    }
}
