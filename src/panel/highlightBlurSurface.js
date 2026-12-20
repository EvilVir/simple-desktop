// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Graphene from 'gi://Graphene';
import St from 'gi://St';

import {NativeBlurSurface} from './nativeBlurSurface.js';

const PIXEL_EPSILON = 0.01;

// Highlights are drawn larger and scaled down, so the blur follows the scale
// of its target around the target's pivot instead of its allocation.
export class HighlightBlurSurface extends NativeBlurSurface {
    enable() {
        super.enable();
        this._target.connectObject(
            'notify::scale-x', () => this._queueGeometry(),
            'notify::scale-y', () => this._queueGeometry(),
            'notify::pivot-point', () => this._queueGeometry(),
            this
        );
    }

    // A blur texture cannot have no size.
    _syncGeometry(exact = false) {
        super._syncGeometry(exact);
        if (!this._content || this._parked)
            return;

        const {width, height} = this._appliedGeometry ?? {width: 0, height: 0};
        this._content.visible = width >= 1 && height >= 1;
    }

    _targetRect() {
        const box = this._target.get_allocation_box();
        const [pivotX, pivotY] = this._target.get_pivot_point();
        const width = box.get_width();
        const height = box.get_height();
        const scaleX = this._target.scale_x;
        const scaleY = this._target.scale_y;
        return {
            x: box.x1 + pivotX * width * (1 - scaleX),
            y: box.y1 + pivotY * height * (1 - scaleY),
            width: width * scaleX,
            height: height * scaleY,
            scale: scaleX,
        };
    }
}

// Draws the blur of a highlight that is shown through a clone, below the
// clone container, at the place the clone paints the highlight.
export class ClonedHighlightBlurSurface extends HighlightBlurSurface {
    constructor({target, getMonitorIndex, cloneEntry}) {
        super({target, getMonitorIndex});
        this.cloneEntry = cloneEntry;
    }

    enable() {
        super.enable();
        this._bindClone();
    }

    // A parked surface lets its clone go; the next clone of its target
    // takes it back.
    park() {
        super.park();
        this._unbindClone();
    }

    unpark(cloneEntry) {
        this.cloneEntry = cloneEntry;
        this._bindClone();
        super.unpark();
    }

    _bindClone() {
        const {clone, cloneContainer} = this.cloneEntry;
        for (const actor of [clone, cloneContainer]) {
            actor.connectObject(
                'notify::allocation', () => this._queueGeometry(),
                'notify::scale-x', () => this._queueGeometry(),
                'notify::scale-y', () => this._queueGeometry(),
                'notify::translation-x', () => this._queueGeometry(),
                'notify::translation-y', () => this._queueGeometry(),
                'notify::pivot-point', () => this._queueGeometry(),
                'notify::position', () => this._queueGeometry(),
                this
            );
        }
        cloneContainer.connectObject('parent-set', () => this._reattach(), this);
    }

    _unbindClone() {
        if (!this.cloneEntry)
            return;

        const {clone, cloneContainer} = this.cloneEntry;
        clone.disconnectObject(this);
        cloneContainer.disconnectObject(this);
        this.cloneEntry = null;
    }

    destroy(options) {
        this._unbindClone();
        super.destroy(options);
    }

    _attachment() {
        const {cloneContainer} = this.cloneEntry;
        return {parent: cloneContainer.get_parent(), sibling: cloneContainer};
    }

    // The clone moves and scales on its own, so every change is followed.
    _syncGeometry() {
        super._syncGeometry(true);
    }

    // The properties of the highlight are mirrored, but its transform is the
    // transform of the clone, which is already part of the geometry.
    _mirroredProperties() {
        return ['visible', 'opacity'];
    }

    _reattach() {
        const {cloneContainer} = this.cloneEntry;
        const parent = cloneContainer.get_parent();
        if (!parent || parent === this._parent)
            return;

        this._parent.disconnectObject(this);
        this.actor.get_parent()?.remove_child(this.actor);
        this._parent = parent;
        parent.insert_child_below(this.actor, cloneContainer);
        parent.connectObject('notify::allocation', () => this._queueGeometry(), this);
        this._queueGeometry();
    }

    // The edges of a blur texture that is not aligned to the pixels are
    // drawn differently from frame to frame while the clone animates, so
    // they are moved inward to whole physical pixels, which also keeps the
    // blur inside the highlight.
    _targetRect() {
        const rect = this._cloneRect();
        const [originX, originY] = this._parent.get_transformed_position();
        const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        const snap = (origin, start, size) => {
            const first = Math.ceil((origin + start) * scale - PIXEL_EPSILON) / scale;
            const last = Math.floor((origin + start + size) * scale + PIXEL_EPSILON) / scale;
            return [first - origin, Math.max(0, last - first)];
        };
        const [x, width] = snap(originX, rect.x, rect.width);
        const [y, height] = snap(originY, rect.y, rect.height);
        return {...rect, x, y, width, height};
    }

    _cloneRect() {
        const {source, clone} = this.cloneEntry;
        const target = this._target;
        const [width, height] = target.get_allocation_box().get_size();
        const corners = [[0, 0], [width, height]].map(([x, y]) => {
            const inSource = target.apply_relative_transform_to_point(
                source, new Graphene.Point3D({x, y, z: 0}));
            return clone.apply_relative_transform_to_point(this._parent, inSource);
        });
        const x = Math.min(corners[0].x, corners[1].x);
        const y = Math.min(corners[0].y, corners[1].y);
        const rectWidth = Math.abs(corners[1].x - corners[0].x);
        return {
            x,
            y,
            width: rectWidth,
            height: Math.abs(corners[1].y - corners[0].y),
            scale: width > 0 ? rectWidth / width : 1,
        };
    }
}
