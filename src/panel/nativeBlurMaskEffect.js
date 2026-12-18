// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Cogl from 'gi://Cogl';
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Graphene from 'gi://Graphene';
import Shell from 'gi://Shell';

import * as Config from 'resource:///org/gnome/shell/misc/config.js';

const SHELL_VERSION = parseInt(Config.PACKAGE_VERSION);
const DECLARATIONS = `
uniform vec4 blur_mask_map;
uniform vec2 blur_mask_size;
uniform vec4 blur_mask_radii;
`;
// blur_mask_map turns a texture coordinate into a position on the shape:
// the texture spans .xy units of the shape and starts at .zw.
const MASK_FRAGMENT = `
    vec2 position = cogl_tex_coord0_in.st * blur_mask_map.xy + blur_mask_map.zw;
    vec2 half_size = blur_mask_size * 0.5;
    vec2 centred = position - half_size;
    float radius = centred.x < 0.0
        ? (centred.y < 0.0 ? blur_mask_radii.x : blur_mask_radii.w)
        : (centred.y < 0.0 ? blur_mask_radii.y : blur_mask_radii.z);
    radius = min(radius, min(half_size.x, half_size.y));
    vec2 corner = abs(centred) - (half_size - radius);
    float distance_to_edge = length(max(corner, 0.0)) + min(max(corner.x, corner.y), 0.0) - radius;
    float antialias = max(fwidth(distance_to_edge) * 0.5, 0.01);
    cogl_color_out *= 1.0 - smoothstep(-antialias, antialias, distance_to_edge);
`;
const UNIFORMS = ['blur_mask_map', 'blur_mask_size', 'blur_mask_radii'];

const MaskEffectBase = SHELL_VERSION >= 51
    ? GObject.registerClass(class NativeBlurMaskShader extends Clutter.ShaderEffect {
        vfunc_get_static_snippet() {
            return Cogl.Snippet.new(Cogl.SnippetHook.FRAGMENT, DECLARATIONS, MASK_FRAGMENT);
        }

        _uniform(name) {
            return name;
        }
    })
    : GObject.registerClass(class NativeBlurMaskShader extends Shell.GLSLEffect {
        vfunc_build_pipeline() {
            this.add_glsl_snippet(Cogl.SnippetHook.FRAGMENT, DECLARATIONS, MASK_FRAGMENT, false);
        }

        _uniform(name) {
            this._uniforms ??= Object.fromEntries(UNIFORMS.map(uniform =>
                [uniform, this.get_uniform_location(uniform)]));
            return this._uniforms[name];
        }
    });

// The static blur is drawn offscreen and kept there until its wallpaper
// changes, so its rounded corners are cut with an antialiased mask over the
// cached texture. Clip planes cut it with the stencil buffer, which some
// drivers leave stray pixels in around the corners of an offscreen texture.
export const NativeBlurMaskEffect = GObject.registerClass(
class NativeBlurMaskEffect extends MaskEffectBase {
    constructor() {
        super();
        this._shape = {
            x: 0, y: 0, width: 0, height: 0,
            topLeft: 0, topRight: 0, bottomRight: 0, bottomLeft: 0,
        };
        this._map = null;
        this._start = new Graphene.Point3D();
        this._end = new Graphene.Point3D();
    }

    setShape(shape) {
        if (Object.keys(shape).every(key => shape[key] === this._shape[key]))
            return;

        this._shape = shape;
        this._map = null;
        const {width, height, topLeft, topRight, bottomRight, bottomLeft} = shape;
        this.set_uniform_float(this._uniform('blur_mask_size'), 2, [width, height]);
        this.set_uniform_float(this._uniform('blur_mask_radii'), 4,
            [topLeft, topRight, bottomRight, bottomLeft]);
        this.queue_repaint();
    }

    // A blur texture cannot be smaller than a pixel, which a scale animation
    // of an ancestor reaches while it grows from or shrinks to nothing, and an
    // actor without a valid transform has no size at all.
    vfunc_paint(node, paintContext, flags) {
        if (this._syncMap())
            super.vfunc_paint(node, paintContext, flags);
    }

    // The actor's clip is the shape, so its offscreen texture covers the
    // shape's box on the stage, rounded as Clutter rounds paint boxes for
    // effects: to a whole size, ending at least 0.75 after the box and
    // starting 3 before that size.
    _syncMap() {
        const actor = this.get_actor();
        const {x, y, width, height} = this._shape;
        this._start.x = x;
        this._start.y = y;
        this._end.x = x + width;
        this._end.y = y + height;
        const start = actor.apply_transform_to_point(this._start);
        const end = actor.apply_transform_to_point(this._end);
        const stageWidth = end.x - start.x;
        const stageHeight = end.y - start.y;
        if (!(stageWidth >= 1 && stageHeight >= 1))
            return false;

        const spanX = Math.round(stageWidth) + 3;
        const spanY = Math.round(stageHeight) + 3;
        const textureX = Math.ceil(end.x + 0.75) - spanX;
        const textureY = Math.ceil(end.y + 0.75) - spanY;
        const scaleX = width / stageWidth;
        const scaleY = height / stageHeight;
        const map = [
            spanX * scaleX,
            spanY * scaleY,
            (textureX - start.x) * scaleX,
            (textureY - start.y) * scaleY,
        ];
        if (!this._map || map.some((value, index) => value !== this._map[index])) {
            this._map = map;
            this.set_uniform_float(this._uniform('blur_mask_map'), 4, map);
        }
        return true;
    }
});
