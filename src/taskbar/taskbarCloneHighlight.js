// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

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

function cssColor(color) {
    return `rgba(${color.red}, ${color.green}, ${color.blue}, ${(color.alpha / 255).toFixed(3)})`;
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
        this._fadeEndId = 0;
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
            this._copies.push({layer, chain, copy, look: null, radius: null, fadeEnd: 0, startStyle: null, unlinkGradient});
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
        if (this._fadeEndId) {
            GLib.Source.remove(this._fadeEndId);
            this._fadeEndId = 0;
        }
        if (this._laterId) {
            global.compositor.get_laters().remove(this._laterId);
            this._laterId = 0;
        }
        for (const {layer, chain, copy, unlinkGradient} of this._copies) {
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

            entry.startStyle = this._nodeStyle(previous, themeScale, 0);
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

    // A new style starts the fade over from the look it names, so while
    // the copy fades into a new look its corners keep their radius, which
    // the zoom changes on every frame, and follow once the fade is done.
    _syncCopyStyle(entry, node, zoom, themeScale) {
        const {copy} = entry;
        const fade = node.get_transition_duration();
        const look = this._nodeStyle(node, themeScale, fade);
        const radius = Math.round(node.get_border_radius(St.Corner.TOPLEFT) / themeScale * zoom);
        const now = GLib.get_monotonic_time();
        // A shown copy restyles at once, so the look it starts from gives
        // the next look something to fade from.
        let fromLook = entry.look;
        if (entry.startStyle) {
            copy.set_style(`${entry.startStyle}border-radius: ${radius}px;`);
            fromLook = entry.startStyle;
            entry.startStyle = null;
        }
        if (look !== entry.look) {
            entry.look = look;
            // Only a change from a shown look fades.
            entry.fadeEnd = fromLook ? now + fade * 1000 : 0;
        } else if (radius === entry.radius) {
            return;
        } else if (now < entry.fadeEnd) {
            this._queueSyncAfter(entry.fadeEnd - now);
            return;
        }
        entry.radius = radius;
        copy.set_style(`${look}border-radius: ${radius}px;`);
    }

    _queueSyncAfter(microseconds) {
        if (this._fadeEndId)
            return;

        this._fadeEndId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, Math.ceil(microseconds / 1000), () => {
            this._fadeEndId = 0;
            this._queueSync();
            return GLib.SOURCE_REMOVE;
        });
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

    // The computed look of the layer, which the copy cannot get from the
    // stylesheet outside the item. Lengths are in stylesheet pixels.
    // The look of a theme node without its corner radius.
    _nodeStyle(node, themeScale, fade) {
        const [gradient, start, end] = node.get_background_gradient();
        const direction = GRADIENT_DIRECTIONS.get(gradient);
        let style = `background-color: ${cssColor(node.get_background_color())}; `;
        if (direction) {
            style += `background-gradient-direction: ${direction}; ` +
                `background-gradient-start: ${cssColor(start)}; ` +
                `background-gradient-end: ${cssColor(end)}; `;
        }
        const border = node.get_border_width(St.Side.TOP) / themeScale;
        if (border > 0)
            style += `border: ${border}px solid ${cssColor(node.get_border_color(St.Side.TOP))}; `;
        // A layer that fades between its looks has the copy fade with it.
        if (fade > 0)
            style += `transition-duration: ${fade}ms; `;
        return style;
    }
}
