// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {ActorGeometryWatch, PointerReachArea, actorShown} from './pointerReachArea.js';

// The rectangles between a button and the nearest corner of its monitor, in
// stage coordinates, leaving out the button: beside it towards the corner,
// over the height from the button to the corner, and between it and the
// edge of the corner. The button counts as far as the monitor shows it (a
// hovered button can reach a pixel past the edge); none while the monitor
// shows less than half of it, as when a hidden bar slid it away.
export function cornerRects(button, monitor) {
    const [x, y] = button.get_transformed_position();
    const [width, height] = button.get_transformed_size();
    const [left, top, right, bottom] = [monitor.x, monitor.y, monitor.x + monitor.width, monitor.y + monitor.height];
    const [x1, y1] = [Math.max(Math.round(x), left), Math.max(Math.round(y), top)];
    const [x2, y2] = [Math.min(Math.round(x + width), right), Math.min(Math.round(y + height), bottom)];
    if (x2 <= x1 || y2 <= y1 || 2 * (x2 - x1) * (y2 - y1) < width * height)
        return [];

    const cornerX = x1 + x2 > left + right ? right : left;
    const cornerY = y1 + y2 > top + bottom ? bottom : top;
    const [spanStart, spanEnd] = [Math.min(y1, cornerY), Math.max(y2, cornerY)];
    const [besideStart, besideEnd] = cornerX === right ? [x2, cornerX] : [cornerX, x1];
    const [edgeStart, edgeEnd] = cornerY === bottom ? [y2, cornerY] : [cornerY, y1];
    const rects = [];
    if (besideEnd > besideStart)
        rects.push({x: besideStart, y: spanStart, width: besideEnd - besideStart, height: spanEnd - spanStart});
    if (edgeEnd > edgeStart)
        rects.push({x: x1, y: edgeStart, width: x2 - x1, height: edgeEnd - edgeStart});
    return rects;
}

// Extend to corner: an invisible area gives the Show desktop button the
// pointer between it and the nearest corner of its monitor, so a pointer
// thrown into the corner hovers and clicks it, through the button's own
// handlers. The button keeps its look and size.
export class ShowDesktopCornerArea {
    constructor() {
        this._area = new PointerReachArea('simple-taskbar-show-desktop-corner', () => this._reaches());
        this._watch = new ActorGeometryWatch(() => this._sync());
    }

    // For tests.
    get area() {
        return this._area;
    }

    attach(button) {
        this._watch.watch(button);
    }

    detach() {
        this._watch.watch(null);
        this._area.setBounds(null);
    }

    destroy() {
        this.detach();
        this._watch.destroy();
        this._area.destroy();
    }

    _rects() {
        // The watch lets go of a destroyed button.
        const button = this._watch.actor;
        const monitor = actorShown(button) ? Main.layoutManager.findMonitorForActor(button) : null;
        return monitor ? cornerRects(button, monitor) : [];
    }

    _reaches() {
        return this._rects().map(rect => ({target: this._watch.actor, ...rect}));
    }

    _sync() {
        const rects = this._rects();
        if (!rects.length) {
            this._area.setBounds(null);
            return;
        }
        const x = Math.min(...rects.map(rect => rect.x));
        const y = Math.min(...rects.map(rect => rect.y));
        this._area.setBounds({
            x, y,
            width: Math.max(...rects.map(rect => rect.x + rect.width)) - x,
            height: Math.max(...rects.map(rect => rect.y + rect.height)) - y,
        });
    }
}
