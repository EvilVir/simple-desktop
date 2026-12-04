// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {NativeBlurSurface} from './nativeBlurSurface.js';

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
        if (!this._content)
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
