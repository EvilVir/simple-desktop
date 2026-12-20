// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {fragmentSnippet} from './fragmentSnippets.js';
import {gradientAxis} from './gradientAngle.js';
import {setUniforms} from './pipelineUniforms.js';
import {needsGradientPaint, surfaceCss, withAlpha} from './surfaceStyle.js';

const EFFECT_NAME = 'simple-taskbar-gradient';
const copies = new WeakMap();
const CORNERS = [St.Corner.TOPLEFT, St.Corner.TOPRIGHT, St.Corner.BOTTOMRIGHT, St.Corner.BOTTOMLEFT];
const DECLARATIONS = `
    uniform vec2 gradient_size;
    uniform vec2 gradient_direction;
    uniform vec4 gradient_radii;
    uniform vec4 gradient_start;
    uniform vec4 gradient_end;
    uniform vec4 gradient_border;
    uniform float gradient_border_width;
    uniform float gradient_midpoint;
    uniform float gradient_opacity;
`;
const FRAGMENT = `
    vec2 half_size = gradient_size * 0.5;
    vec2 position = cogl_tex_coord0_in.st * gradient_size - half_size;
    float line_length = dot(gradient_size, abs(gradient_direction));
    float t = clamp(0.5 + dot(position, gradient_direction) / line_length, 0.0, 1.0);
    float blend = t < gradient_midpoint
        ? 0.5 * t / gradient_midpoint
        : 0.5 + 0.5 * (t - gradient_midpoint) / (1.0 - gradient_midpoint);
    float radius = position.y < 0.0
        ? (position.x < 0.0 ? gradient_radii.x : gradient_radii.y)
        : (position.x < 0.0 ? gradient_radii.w : gradient_radii.z);
    vec2 corner = abs(position) - half_size + vec2(radius);
    float edge = length(max(corner, 0.0)) + min(max(corner.x, corner.y), 0.0) - radius;
    float aa = max(fwidth(edge) * 0.5, 0.01);
    float coverage = radius > 0.0 ? 1.0 - smoothstep(-aa, aa, edge) : 1.0;
    vec4 color = mix(gradient_start, gradient_end, blend);
    color.rgb *= color.a;
    if (gradient_border_width > 0.0) {
        float inner = edge + gradient_border_width;
        float border_coverage = smoothstep(-aa, aa, inner);
        vec4 border = gradient_border * border_coverage;
        color = vec4(border.rgb * gradient_border.a, border.a) + color * (1.0 - border.a);
    }
    cogl_color_out = color * (coverage * gradient_opacity);
`;

function createPipeline() {
    // Paint the fill directly without allocating a child or redirecting the actor.
    const context = (global.stage.context?.get_backend() ?? global.backend).get_cogl_context();
    const result = Cogl.Pipeline.new(context);
    result.set_blend('RGBA = ADD (SRC_COLOR, DST_COLOR * (1-SRC_COLOR[A]))');
    // A texture layer keeps the normalized coordinates in the rectangle.
    result.set_layer_texture(0, Cogl.Texture2D.new_from_data(
        context, 1, 1, Cogl.PixelFormat.RGBA_8888_PRE, 4, new Uint8Array([255, 255, 255, 255])));
    result.add_snippet(fragmentSnippet(DECLARATIONS, FRAGMENT));
    return result;
}

let template;

function rgba(color, scale) {
    const [red, green, blue, alpha] = withAlpha(color, scale);
    return [red / 255, green / 255, blue / 255, alpha];
}

class GradientEffect extends Clutter.Effect {
    static {
        GObject.registerClass(this);
    }

    sync(surface, scale) {
        this.surface = surface;
        this.scale = scale;
        const {angle, midpoint} = surface.gradient;
        const radians = angle * Math.PI / 180;
        // The St fallback already swaps stops for a reversed gradient.
        const [start, end] = gradientAxis(angle).reversed
            ? [surface.end, surface.start]
            : [surface.start, surface.end];
        this._colors = {
            gradient_border: surface.insetBorder ? rgba(surface.insetBorder, scale) : [0, 0, 0, 0],
            gradient_direction: [Math.sin(radians), -Math.cos(radians)],
            gradient_start: rgba(start, scale),
            gradient_end: rgba(end, scale),
            gradient_midpoint: [midpoint / 100],
        };
        this.queue_repaint();
    }

    vfunc_paint_node(node, paintContext, flags) {
        const actor = this.get_actor();
        const [width, height] = actor.get_size();
        if (width > 0 && height > 0) {
            const theme = actor.get_theme_node();
            const themeScale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
            const radii = CORNERS.map(corner => Math.min(theme.get_border_radius(corner), width / 2, height / 2));
            template ??= createPipeline();
            // A copy of the template, kept and given the uniforms of each
            // paint.
            const pipeline = this._pipeline ??= template.copy();
            setUniforms(pipeline, {
                ...this._colors,
                gradient_size: [width, height],
                gradient_radii: radii,
                gradient_border_width: [this.surface.insetBorder ? this.surface.borderWidth * themeScale : 0],
                gradient_opacity: [actor.get_paint_opacity() / 255],
            }, template);
            const fill = Clutter.PipelineNode.new(pipeline);
            fill.add_texture_rectangle(new Clutter.ActorBox({x1: 0, y1: 0, x2: width, y2: height}), 0, 0, 1, 1);
            node.add_child(fill);
        }
        super.vfunc_paint_node(node, paintContext, flags);
    }
}

export function syncSurfaceGradient(actor, surface, scale = 1) {
    for (const copy of copies.get(actor) ?? [])
        syncSurfaceGradient(copy, surface, scale);
    const effect = actor.get_effect(EFFECT_NAME);
    if (!needsGradientPaint(surface)) {
        if (effect)
            actor.remove_effect(effect);
        return false;
    }

    const painter = effect ?? new GradientEffect();
    if (!effect)
        actor.add_effect_with_name(EFFECT_NAME, painter);
    painter.sync(surface, scale);
    return true;
}

// Lets the template go, when the extension is disabled.
export function clearGradientPaint() {
    template = null;
}

export function paintSurfaceCss(actor, surface, options = {}) {
    const painted = syncSurfaceGradient(actor, surface, options.scale);
    return surfaceCss(surface, {...options, painted});
}

export function highlightCss(actor, look) {
    syncSurfaceGradient(actor, look?.surface, look?.scale);
    return look?.style ?? '';
}

// Magnification paints a separate copy of the highlight below the icon clone.
export function mirrorSurfaceGradient(actor, copy) {
    if (!copies.has(actor))
        copies.set(actor, new Set());
    copies.get(actor).add(copy);
    const effect = actor.get_effect(EFFECT_NAME);
    syncSurfaceGradient(copy, effect?.surface, effect?.scale);
    return () => copies.get(actor).delete(copy);
}
