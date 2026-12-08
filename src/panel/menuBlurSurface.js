// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Graphene from 'gi://Graphene';

import {PopupBlurSurface} from './popupBlurSurface.js';

// A menu box is drawn inside its box pointer, which paints offscreen and
// allocates only its own children, and the box pointer carries the open and
// close animation. The blur is therefore a sibling directly below the box
// pointer, takes its visibility and opacity, and follows the box through the
// transform of the box pointer in every frame.
export class MenuBlurSurface extends PopupBlurSurface {
    constructor({menu, getMonitorIndex}) {
        super({target: menu.box, getMonitorIndex});
        this._boxPointer = menu._boxPointer;
    }

    enable() {
        super.enable();
        for (const actor of [this._boxPointer, this._boxPointer.bin]) {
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
    }

    // A menu raises its box pointer after it announces that it opens, so the
    // blur is restacked once that has happened.
    update(params) {
        super.update(params);
        this._queueGeometry();
    }

    destroy(options) {
        this._boxPointer.disconnectObject(this);
        this._boxPointer.bin.disconnectObject(this);
        this._boxPointer = null;
        super.destroy(options);
    }

    _attachment() {
        return {parent: this._boxPointer.get_parent(), sibling: this._boxPointer};
    }

    _mirrorSource() {
        return this._boxPointer;
    }

    // The transform of the box pointer is already part of the geometry.
    _mirroredProperties() {
        return ['visible', 'opacity'];
    }

    _syncGeometry() {
        this._restack();
        super._syncGeometry();
    }

    _restack() {
        if (this.actor.get_next_sibling() !== this._boxPointer &&
            this._boxPointer.get_parent() === this._parent)
            this._parent.set_child_below_sibling(this.actor, this._boxPointer);
    }

    _targetRect() {
        const box = this._target;
        const [width, height] = box.get_allocation_box().get_size();
        const corners = [[0, 0], [width, height]].map(([x, y]) =>
            box.apply_relative_transform_to_point(
                this._parent,
                new Graphene.Point3D({x, y, z: 0})
            ));
        const rectWidth = Math.abs(corners[1].x - corners[0].x);
        return this._snapToPixels({
            x: Math.min(corners[0].x, corners[1].x),
            y: Math.min(corners[0].y, corners[1].y),
            width: rectWidth,
            height: Math.abs(corners[1].y - corners[0].y),
            scale: width > 0 ? rectWidth / width : 1,
        });
    }
}
