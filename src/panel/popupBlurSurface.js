// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Graphene from 'gi://Graphene';
import St from 'gi://St';

import {NativeBlurSurface} from './nativeBlurSurface.js';

const PIXEL_EPSILON = 0.01;

// A popup is animated through the transform of the actor that holds it, which
// neither its allocation nor a threshold on its changes can follow. The blur
// therefore takes the geometry the popup is painted at, in every frame, and
// is moved inward to whole physical pixels, because the edges of a blur
// texture that is not aligned to them are drawn differently from frame to
// frame while the popup moves.
export class PopupBlurSurface extends NativeBlurSurface {
    enable() {
        super.enable();
        for (let actor = this._parent; actor; actor = actor.get_parent()) {
            actor.connectObject(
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

    destroy(options) {
        for (let actor = this._parent; actor; actor = actor.get_parent())
            actor.disconnectObject(this);
        super.destroy(options);
    }

    _syncGeometry() {
        super._syncGeometry(true);
    }

    _targetRect() {
        return this._snapToPixels(super._targetRect());
    }

    // The rect, in the coordinates of the actor that holds the blur, is moved
    // inward by the distance its edges are from whole physical pixels on the
    // stage, which is measured with the transform of that actor, so that the
    // transform is read in the same frame it is painted in.
    _snapToPixels(rect) {
        if (!this._parent.get_stage() || rect.width <= 0 || rect.height <= 0)
            return rect;

        const start = this._parent.apply_transform_to_point(new Graphene.Point3D({
            x: rect.x,
            y: rect.y,
            z: 0,
        }));
        const end = this._parent.apply_transform_to_point(new Graphene.Point3D({
            x: rect.x + rect.width,
            y: rect.y + rect.height,
            z: 0,
        }));
        const scaleX = (end.x - start.x) / rect.width;
        const scaleY = (end.y - start.y) / rect.height;
        if (!(scaleX > 0 && scaleY > 0))
            return rect;

        const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        const first = value => Math.ceil(value * scale - PIXEL_EPSILON) / scale;
        const last = value => Math.floor(value * scale + PIXEL_EPSILON) / scale;
        const x = rect.x + (first(start.x) - start.x) / scaleX;
        const y = rect.y + (first(start.y) - start.y) / scaleY;
        const right = rect.x + rect.width + (last(end.x) - end.x) / scaleX;
        const bottom = rect.y + rect.height + (last(end.y) - end.y) / scaleY;
        return {...rect, x, y, width: Math.max(0, right - x), height: Math.max(0, bottom - y)};
    }
}
