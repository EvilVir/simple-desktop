// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GObject from 'gi://GObject';

import {backdropOffscreen, framebufferPipeline, framebufferPoint} from '../shared/highlightEffectPaint.js';

// Fades a background blur for the Transparency of a background. Shell draws
// such a blur at full strength whatever the opacity it is painted with, so
// what is behind it is copied before the blur and drawn over it again, as
// strong as the blur is transparent. A frame that redraws a part of it copies
// and draws that part, pixel for pixel, so it needs no repair.
export class NativeBlurFadeEffect extends Clutter.Effect {
    static {
        GObject.registerClass(this);
    }

    constructor() {
        super();
        this._opacity = 1;
        this._copy = null;
        this._pipeline = null;
    }

    setOpacity(opacity) {
        if (opacity === this._opacity)
            return;
        this._opacity = opacity;
        this.queue_repaint();
    }

    _createPipeline(framebuffer) {
        const pipeline = Cogl.Pipeline.new(framebuffer.get_context());
        pipeline.set_layer_filters(0, Cogl.PipelineFilter.NEAREST, Cogl.PipelineFilter.NEAREST);
        pipeline.set_layer_wrap_mode(0, Cogl.PipelineWrapMode.CLAMP_TO_EDGE);
        pipeline.set_blend('RGBA = ADD (SRC_COLOR * (CONSTANT[A]), DST_COLOR * (1-CONSTANT[A]))');
        return pipeline;
    }

    vfunc_paint_node(node, paintContext, flags) {
        const [width, height] = this.get_actor().get_size();
        const framebuffer = paintContext.get_framebuffer();
        const start = framebufferPoint(framebuffer, 0, 0);
        const end = framebufferPoint(framebuffer, width, height);
        const left = Math.max(Math.floor(start[0]), 0);
        const top = Math.max(Math.floor(start[1]), 0);
        const right = Math.min(Math.ceil(end[0]), framebuffer.get_width());
        const bottom = Math.min(Math.ceil(end[1]), framebuffer.get_height());
        if (!(right > left && bottom > top)) {
            super.vfunc_paint_node(node, paintContext, flags);
            return;
        }

        const copy = this._copy = backdropOffscreen(this._copy, right - left, bottom - top);
        const layer = Clutter.LayerNode.new_to_framebuffer(copy.framebuffer, framebufferPipeline());
        const blit = Clutter.BlitNode.new(framebuffer);
        blit.add_blit_rectangle(left, top, 0, 0, right - left, bottom - top);
        layer.add_child(blit);
        node.add_child(layer);
        super.vfunc_paint_node(node, paintContext, flags);

        const pipeline = this._pipeline ??= this._createPipeline(framebuffer);
        pipeline.set_layer_texture(0, copy.texture);
        pipeline.set_blend_constant(new Cogl.Color({alpha: Math.round((1 - this._opacity) * 255)}));
        // From framebuffer pixels back to the actor.
        const scaleX = (end[0] - start[0]) / width;
        const scaleY = (end[1] - start[1]) / height;
        const over = Clutter.PipelineNode.new(pipeline);
        over.add_texture_rectangle(new Clutter.ActorBox({
            x1: (left - start[0]) / scaleX,
            y1: (top - start[1]) / scaleY,
            x2: (right - start[0]) / scaleX,
            y2: (bottom - start[1]) / scaleY,
        }), 0, 0, (right - left) / copy.width, (bottom - top) / copy.height);
        node.add_child(over);
    }

    vfunc_set_actor(actor) {
        super.vfunc_set_actor(actor);
        if (!actor)
            this._copy = this._pipeline = null;
    }
}
