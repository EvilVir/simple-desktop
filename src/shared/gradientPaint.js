// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {fragmentSnippet} from './fragmentSnippets.js';
import {gradientAxis} from './gradientAngle.js';
import {setUniforms} from './pipelineUniforms.js';
import {PAINT_LEVEL, addPainter} from './surfacePainters.js';
import {needsGradientPaint, surfaceCss, withAlpha} from './surfaceStyle.js';

export const GRADIENT_EFFECT = 'simple-taskbar-gradient';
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

// The box-shadow of the element, which St leaves out over the transparent
// gradient of a painted background (gradientStyle.js:
// paintedBackgroundStyle): a Gaussian blur of the shape (sigma half the
// blur radius, as St's), its corners grown by the spread, moved by the
// offset. The fill is drawn over it, as St draws a background over its
// shadow.
const SHADOW_DECLARATIONS = `
    uniform vec2 shadow_size;
    uniform vec2 shadow_origin;
    uniform vec2 shadow_rect;
    uniform vec4 shadow_radii;
    uniform vec4 shadow_color;
    uniform float shadow_sigma;
    uniform float shadow_opacity;

    vec2 shadow_erf(vec2 x) {
        vec2 s = sign(x);
        vec2 a = abs(x);
        x = 1.0 + (0.278393 + (0.230389 + 0.078108 * (a * a)) * a) * a;
        x *= x;
        return s - s / (x * x);
    }

    float shadow_row(float x, float y, float sigma, float corner, vec2 half_size) {
        float delta = min(half_size.y - corner - abs(y), 0.0);
        float curved = half_size.x - corner + sqrt(max(0.0, corner * corner - delta * delta));
        vec2 integral = 0.5 + 0.5 * shadow_erf((x + vec2(-curved, curved)) * (0.7071068 / sigma));
        return integral.y - integral.x;
    }
`;
const SHADOW_FRAGMENT = `
    vec2 half_size = shadow_size * 0.5;
    vec2 position = shadow_origin + cogl_tex_coord0_in.st * shadow_rect - half_size;
    float corner = position.y < 0.0
        ? (position.x < 0.0 ? shadow_radii.x : shadow_radii.y)
        : (position.x < 0.0 ? shadow_radii.w : shadow_radii.z);
    corner = min(corner, min(half_size.x, half_size.y));
    float alpha;
    if (shadow_sigma < 0.25) {
        vec2 q = abs(position) - half_size + vec2(corner);
        float edge = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - corner;
        alpha = 1.0 - smoothstep(-0.5, 0.5, edge);
    } else {
        float low = position.y - half_size.y;
        float high = position.y + half_size.y;
        float start = clamp(-3.0 * shadow_sigma, low, high);
        float end = clamp(3.0 * shadow_sigma, low, high);
        float step = (end - start) / 4.0;
        float y = start + step * 0.5;
        alpha = 0.0;
        for (int i = 0; i < 4; i++) {
            float g = exp(-(y * y) / (2.0 * shadow_sigma * shadow_sigma)) / (2.5066283 * shadow_sigma);
            alpha += shadow_row(position.x, position.y - y, shadow_sigma, corner, half_size) * g * step;
            y += step;
        }
    }
    alpha *= shadow_color.a * shadow_opacity;
    cogl_color_out = vec4(shadow_color.rgb * alpha, alpha);
`;

function createPipeline(declarations = DECLARATIONS, fragment = FRAGMENT) {
    // Paint the fill directly without allocating a child or redirecting the actor.
    const context = (global.stage.context?.get_backend() ?? global.backend).get_cogl_context();
    const result = Cogl.Pipeline.new(context);
    result.set_blend('RGBA = ADD (SRC_COLOR, DST_COLOR * (1-SRC_COLOR[A]))');
    // A texture layer keeps the normalized coordinates in the rectangle.
    result.set_layer_texture(0, Cogl.Texture2D.new_from_data(
        context, 1, 1, Cogl.PixelFormat.RGBA_8888_PRE, 4, new Uint8Array([255, 255, 255, 255])));
    result.add_snippet(fragmentSnippet(declarations, fragment));
    return result;
}

let template;
let shadowTemplate;

// The outer box-shadow St leaves to the painter: the element has one and its
// background is a gradient of transparent stops (paintedBackgroundStyle).
function paintedShadow(theme) {
    const shadow = theme.get_box_shadow();
    if (!shadow || shadow.inset)
        return null;
    const [type, start, end] = theme.get_background_gradient();
    return type !== St.GradientType.NONE && start.alpha === 0 && end.alpha === 0 ? shadow : null;
}

// Whether the element has an outer box-shadow of its own, which a painted
// background has to keep under its fill (paintedBackgroundStyle).
export function hasOuterShadow(actor) {
    const shadow = actor.peek_theme_node?.()?.get_box_shadow() ?? null;
    return Boolean(shadow && !shadow.inset);
}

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
            const shadow = paintedShadow(theme);
            if (shadow)
                node.add_child(this._shadowNode(shadow, width, height, radii, actor.get_paint_opacity() / 255));
            const fill = Clutter.PipelineNode.new(pipeline);
            fill.add_texture_rectangle(new Clutter.ActorBox({x1: 0, y1: 0, x2: width, y2: height}), 0, 0, 1, 1);
            node.add_child(fill);
        }
        super.vfunc_paint_node(node, paintContext, flags);
    }

    _shadowNode(shadow, width, height, radii, opacity) {
        shadowTemplate ??= createPipeline(SHADOW_DECLARATIONS, SHADOW_FRAGMENT);
        const pipeline = this._shadowPipeline ??= shadowTemplate.copy();
        const {spread, blur, xoffset, yoffset} = shadow;
        const sigma = blur / 2;
        const reach = Math.ceil(3 * sigma) + 1;
        const [shapeWidth, shapeHeight] = [width + 2 * spread, height + 2 * spread];
        const x1 = xoffset - spread - reach;
        const y1 = yoffset - spread - reach;
        const rect = [shapeWidth + 2 * reach, shapeHeight + 2 * reach];
        const {red, green, blue, alpha} = shadow.color;
        setUniforms(pipeline, {
            shadow_size: [shapeWidth, shapeHeight],
            shadow_origin: [-reach, -reach],
            shadow_rect: rect,
            shadow_radii: radii.map(radius => radius > 0 ? radius + spread : 0),
            shadow_color: [red / 255, green / 255, blue / 255, alpha / 255],
            shadow_sigma: [sigma],
            shadow_opacity: [opacity],
        }, shadowTemplate);
        const result = Clutter.PipelineNode.new(pipeline);
        result.add_texture_rectangle(new Clutter.ActorBox({x1, y1, x2: x1 + rect[0], y2: y1 + rect[1]}), 0, 0, 1, 1);
        return result;
    }
}

export function syncSurfaceGradient(actor, surface, scale = 1) {
    for (const copy of copies.get(actor) ?? [])
        syncSurfaceGradient(copy, surface, scale);
    const effect = actor.get_effect(GRADIENT_EFFECT);
    if (!needsGradientPaint(surface)) {
        if (effect)
            actor.remove_effect(effect);
        return false;
    }

    const painter = effect ?? new GradientEffect();
    if (!effect)
        addPainter(actor, GRADIENT_EFFECT, painter, PAINT_LEVEL.FILL);
    painter.sync(surface, scale);
    return true;
}

// Lets the template go, when the extension is disabled.
export function clearGradientPaint() {
    template = null;
    shadowTemplate = null;
}

export function paintSurfaceCss(actor, surface, options = {}) {
    const painted = syncSurfaceGradient(actor, surface, options.scale);
    const shadowed = painted && (options.shadowed ?? hasOuterShadow(actor));
    return surfaceCss(surface, {...options, painted, shadowed});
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
    const effect = actor.get_effect(GRADIENT_EFFECT);
    syncSurfaceGradient(copy, effect?.surface, effect?.scale);
    return () => copies.get(actor).delete(copy);
}
