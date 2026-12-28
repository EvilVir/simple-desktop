// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Graphene from 'gi://Graphene';
import Mtk from 'gi://Mtk';

import {
    addBeforeUpdateHook,
    isOwnFrame,
    joinRepairs,
    leaveRepairs,
    removeBeforeUpdateHook,
    repairAll,
} from '../shared/partialRedrawRepair.js';

const CORNER_CLIP_STEPS = 3;
const CORNER_CLIP_ANGLE = 90 / (CORNER_CLIP_STEPS + 1);
const CORNER_CLIP_INSET = 0.5;
const CORNERS = ['topLeft', 'topRight', 'bottomRight', 'bottomLeft'];
const REPAIR_TIME = 150000;
const REPAIR_TIME_MAX = 1200000;
const REPAIR_RETRIGGER_TIME = 100000;
const HOLD_TIME = 100000;

function tangentExtent(halfWidth, halfHeight, radius, angle) {
    return (halfWidth - radius) * Math.abs(Math.cos(angle)) +
        (halfHeight - radius) * Math.abs(Math.sin(angle)) +
        radius;
}

// The shapes are repaired together with the other effects that read the
// framebuffer around them (partialRedrawRepair.js).
const repairedEffects = new Set();
let holdUntil = 0;
// Whether the frame being painted came from a change, not from a repair. The
// repair expandDamage queues takes the frame over before it is painted.
let changedFrame = false;
// How many paints drew a shape from a partial redraw (for tests).
let partialRedraws = 0;

export function partialShapeRedraws() {
    return partialRedraws;
}

// A frame that is not a consequence of a repair redraws every shape in
// full, so no shape is ever drawn from a part of the stale frame around it.
// The damage that the repairs cause around the shapes is not a change that
// needs another one, or they would never stop.
function expandDamage() {
    changedFrame = !isOwnFrame();
    if (changedFrame || GLib.get_monotonic_time() < holdUntil)
        repairAll();
}

// Damage that does not come from the shapes, such as that of an animation
// over them, is redrawn in full in every frame until it has stopped for a
// moment, so the frame after a redraw is not left to redraw them in part.
export function holdShapeRedraws() {
    holdUntil = GLib.get_monotonic_time() + HOLD_TIME;
    repairAll();
}

// Damage of actors that change over the shapes without being a part of them
// (the hover clone hosts). Such a host also holds actors a repair redraws (a
// blur shape of a clone's highlight, the copy of a surface effect), so in a
// frame a repair caused its damage counts only when its caller saw it change
// (moved), or the repair would hold itself forever.
export function holdShapeRedrawsForDamage(moved = false) {
    if (moved || !isOwnFrame())
        holdShapeRedraws();
}

export class NativeBlurClipEffect extends Clutter.Effect {
    static {
        GObject.registerClass(this);
    }

    constructor(getRepairMonitor = null) {
        super();
        this._getRepairMonitor = getRepairMonitor;
        this._shape = {
            x: 0, y: 0, width: 0, height: 0,
            topLeft: 0, topRight: 0, bottomRight: 0, bottomLeft: 0,
        };
        this._cornerClip = null;
        this._rect = new Mtk.Rectangle();
        this._corner = new Graphene.Point3D();
        this._repairUntil = 0;
        this._repairTime = REPAIR_TIME;
    }

    // Changes of the surface itself are reported after this effect has
    // painted and redraw the whole shape for as long as they go on, so they
    // need no timed repair: the frame after a changed one, which the repairs
    // own, is redrawn in full too.
    redrawForSurfaceDamage() {
        if (!changedFrame)
            return;

        this._repairUntil = 0;
        repairAll();
    }

    vfunc_set_actor(actor) {
        super.vfunc_set_actor(actor);
        if (!this._getRepairMonitor)
            return;

        if (actor) {
            if (!repairedEffects.size)
                addBeforeUpdateHook(expandDamage);
            repairedEffects.add(this);
            joinRepairs(this);
        } else {
            repairedEffects.delete(this);
            leaveRepairs(this);
            if (!repairedEffects.size)
                removeBeforeUpdateHook(expandDamage);
        }
    }

    setShape(shape) {
        if (Object.keys(shape).every(key => shape[key] === this._shape[key]))
            return;

        this._shape = shape;
        this._cornerClip = null;
        this.queue_repaint();
    }

    vfunc_paint_node(node, paintContext, _flags) {
        const actor = this.get_actor();
        if (this._isCollapsed(actor))
            return;

        if (this._getRepairMonitor)
            this._repairPartialRedraw(actor, paintContext);
        this._addCornerClip(node).add_child(new Clutter.ActorNode(actor, -1));
    }

    // A blur texture cannot be smaller than a pixel, which a scale animation
    // of an ancestor reaches while it grows from or shrinks to nothing, and an
    // actor without a valid transform has no size at all.
    _isCollapsed(actor) {
        const {x, y, width, height} = this._shape;
        this._corner.x = x;
        this._corner.y = y;
        const start = actor.apply_transform_to_point(this._corner);
        this._corner.x = x + width;
        this._corner.y = y + height;
        const end = actor.apply_transform_to_point(this._corner);
        return !(Math.abs(end.x - start.x) >= 1 && Math.abs(end.y - start.y) >= 1);
    }

    // Shell.BlurEffect samples the framebuffer below the whole shape, so a
    // redraw of only a part of it would blur the stale panel left around
    // that part. Such a frame is followed by full redraws until the changes
    // around the shape settle.
    _repairPartialRedraw(actor, paintContext) {
        const now = GLib.get_monotonic_time();
        if (now >= this._repairUntil && this._isPartialRedraw(actor, paintContext)) {
            partialRedraws++;
            this._repairTime = now - this._repairUntil < REPAIR_RETRIGGER_TIME
                ? Math.min(this._repairTime * 2, REPAIR_TIME_MAX)
                : REPAIR_TIME;
            this._repairUntil = now + this._repairTime;
        }
        if (now < this._repairUntil)
            repairAll();
    }

    _isPartialRedraw(actor, paintContext) {
        const redrawClip = paintContext.get_redraw_clip();
        const monitor = this._getRepairMonitor();
        if (!redrawClip || !monitor)
            return false;

        const [stageX, stageY] = actor.get_transformed_position();
        const x = stageX + this._shape.x;
        const y = stageY + this._shape.y;
        const left = Math.max(Math.ceil(x), monitor.x);
        const top = Math.max(Math.ceil(y), monitor.y);
        const right = Math.min(Math.floor(x + this._shape.width), monitor.x + monitor.width);
        const bottom = Math.min(Math.floor(y + this._shape.height), monitor.y + monitor.height);
        if (right <= left || bottom <= top)
            return false;

        this._rect.x = left;
        this._rect.y = top;
        this._rect.width = right - left;
        this._rect.height = bottom - top;
        return redrawClip.contains_rectangle(this._rect) !== Mtk.RegionOverlap.IN;
    }

    // Neither blur mode can be masked after it has painted, so the rounded
    // corners are cut off with rectangle clips rotated around the centre of
    // the shape. They are not antialiased and are inset to stay below the
    // antialiased edge of the surface.
    _addCornerClip(node) {
        if (CORNERS.every(corner => this._shape[corner] <= 0))
            return node;

        this._cornerClip ??= this._createCornerClip();
        for (const {transform, box} of this._cornerClip.steps) {
            const transformNode = new Clutter.TransformNode(transform);
            node.add_child(transformNode);
            node = new Clutter.ClipNode();
            node.add_rectangle(box);
            transformNode.add_child(node);
        }
        const restoreNode = new Clutter.TransformNode(this._cornerClip.restore);
        node.add_child(restoreNode);
        return restoreNode;
    }

    // Each side of a rotated clip touches the arc of the corner it faces. A
    // rotation by a positive angle turns the x axis towards the bottom right
    // corner and the y axis towards the bottom left one.
    _createCornerClip() {
        const {x, y, width, height} = this._shape;
        const extent = (corner, angle) => tangentExtent(
            width / 2,
            height / 2,
            Math.min(this._shape[corner], width / 2, height / 2),
            angle
        ) - CORNER_CLIP_INSET;
        const axis = Graphene.Vec3.z_axis();
        const centre = new Graphene.Point3D({x: x + width / 2, y: y + height / 2, z: 0});
        const steps = [];
        for (let step = 1; step <= CORNER_CLIP_STEPS; step++) {
            const angle = step * CORNER_CLIP_ANGLE * Math.PI / 180;
            const transform = new Graphene.Matrix().init_rotate(CORNER_CLIP_ANGLE, axis);
            if (step === 1)
                transform.translate(centre);
            steps.push({
                transform,
                box: new Clutter.ActorBox({
                    x1: -extent('topLeft', angle),
                    y1: -extent('topRight', angle + Math.PI / 2),
                    x2: extent('bottomRight', angle),
                    y2: extent('bottomLeft', angle + Math.PI / 2),
                }),
            });
        }
        const restore = new Graphene.Matrix().init_translate(
            new Graphene.Point3D({x: -centre.x, y: -centre.y, z: 0})
        );
        restore.rotate(-CORNER_CLIP_STEPS * CORNER_CLIP_ANGLE, axis);
        return {steps, restore};
    }
}
