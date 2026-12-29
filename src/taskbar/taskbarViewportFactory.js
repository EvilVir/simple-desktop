// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {panelApplicationsEnabled} from '../shared/panelApplicationVisibility.js';
import {shadowRoom, syncPaintRoom, watchShadowReach} from '../shared/shadowRoom.js';

import {
    ApplicationOverflowController,
} from '../overflow/applicationOverflowController.js';
import {MaximumSizeClamp} from './maximumSizeClamp.js';
import {taskbarItemPlaces} from './taskbarIconStyles.js';

export const TaskbarViewport = GObject.registerClass(
class TaskbarViewport extends St.ScrollView {
    constructor(params = {}) {
        super(params);
        this._clamp = new MaximumSizeClamp();
        this._crossOverflow = null;
        this._shadowReach = 0;
        // Plain connections, which end with the adjustments of the view.
        for (const adjustment of [this.hadjustment, this.vadjustment]) {
            for (const property of ['value', 'upper', 'page-size']) {
                adjustment.connect(`notify::${property}`, () => {
                    if (this._shadowReach)
                        this._syncClip();
                });
            }
        }
    }

    // The padding of a bar around the taskbar: what the buttons draw into it,
    // such as a running indicator moved past the button by its offset, shows
    // instead of being clipped at the taskbar. Along the bar it still clips,
    // so the overflow scrolls.
    setCrossOverflow(start, end) {
        this._crossOverflow = start > 0 || end > 0 ? {start, end} : null;
        this._syncClip();
    }

    // How far the shadows of the items reach. Along the bar they show past
    // the first and the last item (shadowRoom.js).
    setShadowReach(reach) {
        this._shadowReach = reach;
        for (const actor of [this, this.child])
            syncPaintRoom(actor, reach);
        this._syncClip();
    }

    _syncClip() {
        const overflow = this._crossOverflow;
        const room = this._shadowReach > 0;
        const content = this.child;
        if (content instanceof St.Viewport)
            content.clip_to_view = !overflow && !room;
        if (!overflow && !room) {
            if (this.has_clip)
                this.remove_clip();
            this.clip_to_allocation = true;
            return;
        }
        this.clip_to_allocation = false;
        const [width, height] = this.get_allocation_box().get_size();
        const {start, end} = overflow ?? {start: 0, end: 0};
        const {left, right, top, bottom} = shadowRoom(this, this._shadowReach);
        if (content?.orientation === Clutter.Orientation.VERTICAL)
            this.set_clip(-start, -top, width + start + end, height + top + bottom);
        else
            this.set_clip(-left, -start, width + left + right, height + start + end);
    }

    vfunc_allocate(box) {
        super.vfunc_allocate(box);
        if (this._crossOverflow || this._shadowReach)
            this._syncClip();
    }

    setMaximumSize(size, vertical) {
        if (this._clamp.set(size, vertical))
            this.queue_relayout();
    }

    vfunc_get_preferred_width(forHeight) {
        const [, naturalWidth] =
            super.vfunc_get_preferred_width(forHeight);
        return [0, this._clamp.width(naturalWidth)];
    }

    vfunc_get_preferred_height(forWidth) {
        const [, naturalHeight] =
            super.vfunc_get_preferred_height(forWidth);
        return [0, this._clamp.height(naturalHeight)];
    }
});

export function createTaskbarViewport({
    settings,
    taskbarController,
    previewController,
}) {
    const viewport = new TaskbarViewport({
        style_class: 'simple-taskbar-bin',
        hscrollbar_policy: St.PolicyType.NEVER,
        vscrollbar_policy: St.PolicyType.NEVER,
        enable_mouse_scrolling: true,
        clip_to_allocation: true,
        x_expand: false,
        y_expand: true,
    });
    viewport.add_child(taskbarController.actor);
    watchShadowReach(settings, taskbarItemPlaces(settings), reach => viewport.setShadowReach(reach), viewport);
    viewport.connect('destroy', () => settings.disconnectObject(viewport));
    const overflowController = new ApplicationOverflowController({
        settings,
        taskbarController,
        previewController,
        viewport,
    });
    overflowController.actor.visible =
        panelApplicationsEnabled(settings);
    return {viewport, overflowController};
}
