// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Graphene from 'gi://Graphene';
import Meta from 'gi://Meta';
import St from 'gi://St';

import {nodePaint} from '../shared/highlightSettings.js';
import {mirrorSurfaceGradient} from '../shared/gradientPaint.js';
import {mirrorHighlightEffect} from '../shared/highlightEffectPaint.js';
import {mirrorStyleEffects, syncStyleEffects} from '../shared/styleEffectPaint.js';

const GRADIENT_DIRECTIONS = new Map([
    [St.GradientType.VERTICAL, 'vertical'],
    [St.GradientType.HORIZONTAL, 'horizontal'],
    [St.GradientType.RADIAL, 'radial'],
]);

// St eases the transitions of a theme node the same way.
const FADE_MODE = Clutter.AnimationMode.EASE_IN_OUT_QUAD;

// Tracks active clone owners per notification badge so an outer hover or
// attention clone takes precedence over a local click-animation overlay.
const badgeOwners = new WeakMap();

function cssColor([red, green, blue, alpha]) {
    return `rgba(${Math.round(red)}, ${Math.round(green)}, ${Math.round(blue)}, ${(alpha / 255).toFixed(3)})`;
}

function boxShadowCss(shadow, zoom, themeScale) {
    if (!shadow)
        return '';

    const scale = zoom / themeScale;
    const {color} = shadow;
    return `box-shadow: ${shadow.inset ? 'inset ' : ''}` +
        `${(shadow.xoffset * scale).toFixed(2)}px ${(shadow.yoffset * scale).toFixed(2)}px ` +
        `${(shadow.blur * scale).toFixed(2)}px ${(shadow.spread * scale).toFixed(2)}px ` +
        `${cssColor([color.red, color.green, color.blue, color.alpha])}; `;
}

// The look of a paint of a layer. Lengths are in stylesheet pixels.
function paintLook(paint, themeScale) {
    return {
        ...paint,
        gradient: GRADIENT_DIRECTIONS.get(paint.gradient) ?? null,
        border: paint.border / themeScale,
    };
}

const nodeLook = (node, themeScale) => paintLook(nodePaint(node), themeScale);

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

// A clone that shows an item enlarged scales the border of its highlight and
// notification badge with the item. The highlight layers are drawn instead by
// copies below the clone, and a bordered badge by a copy (with its label)
// above the clone, at the place and size the clone shows them, with the border
// at its configured width and the corner radius scaled with the zoom. The
// copies sit on whole pixels, so the border stays sharp while the clone moves.
export class TaskbarCloneHighlight {
    constructor({clone, container, source, layers = [], badge = null, deferToExisting = false, abovePopup = false}) {
        this._abovePopup = abovePopup;
        this._clone = clone;
        this._container = container;
        this._source = source;
        this._laterId = 0;
        this._copies = [];
        this._badge = null;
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
        if (badge && source.contains(badge))
            this._initBadge(badge, clone, container, source, deferToExisting);
        if (!this._copies.length && !this._badge)
            return;

        this._startFromPreviousLooks();

        for (const actor of [clone, container]) {
            actor.connectObject(
                'notify::allocation', () => this._queueSync(),
                'notify::scale-x', () => this._queueSync(),
                'notify::scale-y', () => this._queueSync(),
                'notify::translation-x', () => this._queueSync(),
                'notify::translation-y', () => this._queueSync(),
                'notify::rotation-angle-z', () => this._queueSync(),
                'notify::rotation-angle-y', () => this._queueSync(),
                'notify::opacity', () => this._queueSync(),
                this
            );
        }
        this._sync();
    }

    _initBadge(badge, clone, container, source, deferToExisting) {
        const chain = [];
        for (let actor = badge; actor && actor !== source; actor = actor.get_parent())
            chain.push(actor);
        const copy = new St.Widget({reactive: false, visible: false});
        copy.set_pivot_point(0, 0);
        if (clone.get_parent() === container)
            container.insert_child_above(copy, clone);
        else
            container.add_child(copy);
        const label = badge.child;
        const labelClone = label
            ? new Clutter.Clone({source: label, reactive: false, visible: false})
            : null;
        if (labelClone) {
            labelClone.set_pivot_point(0, 0);
            container.insert_child_above(labelClone, copy);
            label.connectObject(
                'notify::allocation', () => this._queueSync(),
                'notify::translation-x', () => this._queueSync(),
                'notify::translation-y', () => this._queueSync(),
                'notify::scale-x', () => this._queueSync(),
                'notify::scale-y', () => this._queueSync(),
                this
            );
        }
        badge.connectObject(
            'style-changed', () => this._queueSync(),
            'notify::allocation', () => this._queueSync(),
            this
        );
        for (const actor of chain) {
            actor.connectObject(
                'notify::opacity', () => this._queueSync(),
                'notify::visible', () => this._queueSync(),
                'notify::scale-x', () => this._queueSync(),
                'notify::scale-y', () => this._queueSync(),
                'notify::translation-x', () => this._queueSync(),
                'notify::translation-y', () => this._queueSync(),
                'notify::rotation-angle-z', () => this._queueSync(),
                'notify::rotation-angle-y', () => this._queueSync(),
                this
            );
        }
        const unlinkGradient = mirrorSurfaceGradient(badge, copy);
        this._badge = {
            layer: badge, label, chain, copy, labelClone, unlinkGradient,
            style: null,
        };
        let owners = badgeOwners.get(badge);
        if (!owners) {
            owners = [];
            badgeOwners.set(badge, owners);
        }
        const previousTop = owners.at(-1) ?? null;
        if (deferToExisting)
            owners.unshift(this);
        else if (!this._abovePopup && previousTop?._abovePopup)
            owners.splice(-1, 0, this);
        else
            owners.push(this);
        if (previousTop && previousTop !== owners.at(-1))
            previousTop._queueSync();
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
        if (this._badge) {
            const {layer, label, chain, copy, labelClone, unlinkGradient} = this._badge;
            this._badge = null;
            unlinkGradient();
            syncStyleEffects(copy, {});
            layer.disconnectObject(this);
            label?.disconnectObject(this);
            for (const actor of chain)
                actor.disconnectObject(this);
            labelClone?.destroy();
            copy.destroy();
            const owners = badgeOwners.get(layer);
            if (owners) {
                const index = owners.indexOf(this);
                if (index >= 0)
                    owners.splice(index, 1);
                if (!owners.length) {
                    badgeOwners.delete(layer);
                    layer.set_opacity_override(-1);
                } else {
                    owners.at(-1)._queueSync();
                }
            } else {
                layer.set_opacity_override(-1);
            }
        }
        this._clone?.disconnectObject(this);
        this._container?.disconnectObject(this);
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
            const previous = layer._highlightPreviousPaint;
            if (!previous || !layer.get_stage())
                continue;

            const fade = layer.get_theme_node().get_transition_duration();
            if (fade <= 0 || now - layer._highlightStyleTime > fade * 1000)
                continue;

            entry.start = {
                look: paintLook(previous, themeScale),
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
        // The source leaves the stage with a taskbar that is hidden or moves to
        // another box of the panel; off it there is no transform to read.
        if (!this._container?.get_stage() || !this._source.get_stage())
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
            // it. A hidden ancestor, such as the highlight host that the attention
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
            mirrorHighlightEffect(layer, copy);
        }
        if (this._badge)
            this._syncBadge(this._badge, themeScale, originX, originY, snap);
    }

    _syncBadge(entry, themeScale, originX, originY, snap) {
        const {layer, label, chain, copy, labelClone} = entry;
        if (badgeOwners.get(layer)?.at(-1) !== this) {
            copy.visible = false;
            if (labelClone)
                labelClone.visible = false;
            syncStyleEffects(copy, {});
            return;
        }

        const [width, height] = layer.get_allocation_box().get_size();
        const opacity = Math.round(chain.reduce(
            (value, actor) => value * actor.opacity / 255,
            this._clone.opacity
        ));
        const node = layer.get_stage() ? layer.get_theme_node() : null;
        const hasBorder = Boolean(node && node.get_border_width(St.Side.TOP) > 0);
        const box = hasBorder && width > 0 && height > 0 ? this._layerBox(layer, width, height) : null;
        const shown = Boolean(hasBorder && opacity > 0 && box &&
            box.width >= 0.5 && box.height >= 0.5 && chain.every(actor => actor.visible));
        copy.visible = shown;
        if (labelClone)
            labelClone.visible = shown;
        layer.set_opacity_override(shown ? 0 : -1);
        if (!shown) {
            syncStyleEffects(copy, {});
            return;
        }

        const bin = layer.get_parent();
        const restScaleX = bin?.scale_x > 0 ? bin.scale_x : 1;
        const restScaleY = bin?.scale_y > 0 ? bin.scale_y : 1;
        const rotated = Math.abs(box.angle) >= 0.01;
        let snapDx = 0;
        let snapDy = 0;
        if (!rotated) {
            const [x, snappedWidth] = snap(originX, box.x, box.width);
            const [y, snappedHeight] = snap(originY, box.y, box.height);
            copy.set_pivot_point(0, 0);
            copy.rotation_angle_z = 0;
            copy.set_position(x, y);
            copy.set_scale(restScaleX, restScaleY);
            copy.set_size(snappedWidth / restScaleX, snappedHeight / restScaleY);
            snapDx = x + snappedWidth / 2 - box.centerX;
            snapDy = y + snappedHeight / 2 - box.centerY;
        } else {
            const copyWidth = box.width / restScaleX;
            const copyHeight = box.height / restScaleY;
            copy.set_pivot_point(0.5, 0.5);
            copy.set_scale(restScaleX, restScaleY);
            copy.set_size(copyWidth, copyHeight);
            copy.set_position(box.centerX - copyWidth / 2, box.centerY - copyHeight / 2);
            copy.rotation_angle_z = box.angle;
        }
        copy.opacity = opacity;
        const zoom = box.width / (width * restScaleX);
        const look = nodeLook(node, themeScale);
        const radius = Math.round(node.get_border_radius(St.Corner.TOPLEFT) / themeScale * zoom);
        const style = `${lookCss(look)}${boxShadowCss(node.get_box_shadow(), zoom, themeScale)}border-radius: ${radius}px;`;
        if (style !== entry.style) {
            entry.style = style;
            copy.set_style(style);
        }
        mirrorStyleEffects(layer, copy, zoom);
        if (!labelClone || !label)
            return;

        const [labelWidth, labelHeight] = label.get_allocation_box().get_size();
        if (labelWidth <= 0 || labelHeight <= 0) {
            labelClone.visible = false;
            return;
        }
        const labelBox = this._layerBox(label, labelWidth, labelHeight);
        labelClone.opacity = opacity;
        if (!rotated) {
            labelClone.set_pivot_point(0, 0);
            labelClone.rotation_angle_z = 0;
            labelClone.set_position(labelBox.x + snapDx, labelBox.y + snapDy);
            labelClone.set_size(labelBox.width, labelBox.height);
        } else {
            labelClone.set_pivot_point(0.5, 0.5);
            labelClone.set_size(labelBox.width, labelBox.height);
            labelClone.set_position(
                labelBox.centerX - labelBox.width / 2,
                labelBox.centerY - labelBox.height / 2
            );
            labelClone.rotation_angle_z = labelBox.angle;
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

    _mapPoint(actor, x, y, scaleX, scaleY, relative) {
        const point = actor.apply_relative_transform_to_point(
            this._source, new Graphene.Point3D({x, y, z: 0}));
        const scaled = new Graphene.Point3D({x: point.x * scaleX, y: point.y * scaleY, z: 0});
        if (relative)
            return this._clone.apply_relative_transform_to_point(this._container, scaled);

        const stagePoint = this._clone.apply_transform_to_point(scaled);
        const [, cx, cy] = this._container.transform_stage_point(stagePoint.x, stagePoint.y);
        return {x: cx, y: cy};
    }

    // The oriented box of a descendant in container coordinates, keeping its
    // true dimensions and angle when rotated.
    _layerBox(actor, width, height) {
        const [sourceWidth, sourceHeight] = this._source.get_size();
        const [cloneWidth, cloneHeight] = this._clone.get_size();
        const scaleX = sourceWidth > 0 ? cloneWidth / sourceWidth : 1;
        const scaleY = sourceHeight > 0 ? cloneHeight / sourceHeight : 1;
        const relative = this._container.contains(this._clone);
        const origin = this._mapPoint(actor, 0, 0, scaleX, scaleY, relative);
        const xEnd = this._mapPoint(actor, width, 0, scaleX, scaleY, relative);
        const yEnd = this._mapPoint(actor, 0, height, scaleX, scaleY, relative);
        const far = this._mapPoint(actor, width, height, scaleX, scaleY, relative);
        const dx = xEnd.x - origin.x;
        const dy = xEnd.y - origin.y;
        const boxWidth = Math.hypot(dx, dy);
        const boxHeight = Math.hypot(yEnd.x - origin.x, yEnd.y - origin.y);
        const centerX = (origin.x + far.x) / 2;
        const centerY = (origin.y + far.y) / 2;
        return {
            x: centerX - boxWidth / 2,
            y: centerY - boxHeight / 2,
            centerX,
            centerY,
            width: boxWidth,
            height: boxHeight,
            angle: Math.atan2(dy, dx) * 180 / Math.PI,
        };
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
