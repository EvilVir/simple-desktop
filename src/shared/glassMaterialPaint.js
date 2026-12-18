// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Graphene from 'gi://Graphene';
import Mtk from 'gi://Mtk';
import St from 'gi://St';

import {HIGHLIGHT_FADE_DURATION} from './highlightFadeDuration.js';
import {holdCachingRedirect, releaseCachingRedirect} from './paintRedirects.js';

// The Glass hover and focus effect: a Liquid Glass material below the look
// of a highlight layer. Each paint copies the framebuffer below the layer,
// with a margin around it, into a texture, and draws it back through the
// rounded shape of the layer: bent outward at the rim as through the edge of
// a thick lens, its colours split there, blurred with the blur of the
// style. The layer's own look (the background and border of its style, or
// the theme's) paints over it, and a specular rim lit from the top left
// goes on top.

const EFFECT_NAME = 'simple-taskbar-glass-material';
const CORNERS = [St.Corner.TOPLEFT, St.Corner.TOPRIGHT, St.Corner.BOTTOMRIGHT, St.Corner.BOTTOMLEFT];
// Chromatic aberration: how much further the red and less far the blue bend.
const DISPERSION = 0.35;
const MAX_BLUR = 8;
const DECLARATIONS = `
    uniform vec2 glass_size;
    uniform vec2 glass_texture_size;
    uniform vec2 glass_origin;
    uniform vec4 glass_radii;
    uniform float glass_bend;
    uniform float glass_band;
    uniform float glass_dispersion;
    uniform float glass_blur;
    uniform float glass_opacity;
    uniform float glass_rim;

    float glass_edge(vec2 position, vec2 half_size) {
        float radius = position.y < 0.0
            ? (position.x < 0.0 ? glass_radii.x : glass_radii.y)
            : (position.x < 0.0 ? glass_radii.w : glass_radii.z);
        vec2 corner = abs(position) - half_size + vec2(radius);
        return length(max(corner, 0.0)) + min(max(corner.x, corner.y), 0.0) - radius;
    }

    vec3 glass_sample(vec2 point) {
        vec2 uv = clamp((point + glass_origin) / glass_texture_size, vec2(0.0), vec2(1.0));
        return texture2D(cogl_sampler0, uv).rgb;
    }

    vec3 glass_blurred(vec2 point) {
        if (glass_blur < 0.5)
            return glass_sample(point);
        vec3 sum = glass_sample(point);
        for (int i = 0; i < 12; i++) {
            float angle = float(i) * 2.39996;
            float distance = glass_blur * sqrt((float(i) + 0.5) / 12.0);
            sum += glass_sample(point + vec2(cos(angle), sin(angle)) * distance);
        }
        return sum / 13.0;
    }
`;
const FRAGMENT = `
    vec2 half_size = glass_size * 0.5;
    vec2 point = cogl_tex_coord0_in.st * glass_size;
    vec2 position = point - half_size;
    float edge = glass_edge(position, half_size);
    float aa = max(fwidth(edge) * 0.5, 0.5);
    float inside = 1.0 - smoothstep(-aa, aa, edge);
    vec2 step_x = vec2(0.5, 0.0);
    vec2 normal = vec2(
        glass_edge(position + step_x, half_size) - glass_edge(position - step_x, half_size),
        glass_edge(position + step_x.yx, half_size) - glass_edge(position - step_x.yx, half_size));
    normal /= max(length(normal), 1e-4);
    // 0 inside the flat middle, 1 at the edge, along a circular profile.
    float depth = clamp(1.0 + edge / glass_band, 0.0, 1.0);
    vec2 bend = normal * glass_bend * (1.0 - sqrt(max(1.0 - depth * depth, 0.0)));
    vec3 color = vec3(
        glass_blurred(point + bend * (1.0 + glass_dispersion)).r,
        glass_blurred(point + bend).g,
        glass_blurred(point + bend * (1.0 - glass_dispersion)).b);
    color += vec3(0.06) * depth * depth;
    float alpha = inside * glass_opacity;
    cogl_color_out = vec4(min(color, 1.0) * alpha, alpha);
`;
// The specular rim, drawn over the look of the layer.
const RIM_FRAGMENT = `
    vec2 half_size = glass_size * 0.5;
    vec2 position = cogl_tex_coord0_in.st * glass_size - half_size;
    float edge = glass_edge(position, half_size);
    float aa = max(fwidth(edge) * 0.5, 0.5);
    float inside = 1.0 - smoothstep(-aa, aa, edge);
    vec2 step_x = vec2(0.5, 0.0);
    vec2 normal = vec2(
        glass_edge(position + step_x, half_size) - glass_edge(position - step_x, half_size),
        glass_edge(position + step_x.yx, half_size) - glass_edge(position - step_x.yx, half_size));
    normal /= max(length(normal), 1e-4);
    float rim = inside * (1.0 - smoothstep(0.0, glass_rim, -edge));
    float light = 0.9 * pow(max(dot(normal, normalize(vec2(-0.5, -0.85))), 0.0), 3.0) +
        0.4 * pow(max(dot(normal, normalize(vec2(0.5, 0.85))), 0.0), 3.0);
    float alpha = rim * light * glass_opacity;
    cogl_color_out = vec4(vec3(alpha), alpha);
`;

const templates = {};

function cogl() {
    return (global.stage.context?.get_backend() ?? global.backend).get_cogl_context();
}

function template(name, fragment, textured) {
    if (templates[name])
        return templates[name];
    const pipeline = Cogl.Pipeline.new(cogl());
    if (textured) {
        pipeline.set_layer_filters(0, Cogl.PipelineFilter.LINEAR, Cogl.PipelineFilter.LINEAR);
        pipeline.set_layer_wrap_mode(0, Cogl.PipelineWrapMode.CLAMP_TO_EDGE);
    } else {
        pipeline.set_layer_texture(0, Cogl.Texture2D.new_from_data(
            cogl(), 1, 1, Cogl.PixelFormat.RGBA_8888_PRE, 4, new Uint8Array([255, 255, 255, 255])));
    }
    pipeline.set_blend('RGBA = ADD (SRC_COLOR, DST_COLOR * (1-SRC_COLOR[A]))');
    pipeline.add_snippet(Cogl.Snippet.new(Cogl.SnippetHook.FRAGMENT, DECLARATIONS, fragment));
    templates[name] = pipeline;
    return pipeline;
}

function uniforms(pipeline, values) {
    for (const [name, value] of Object.entries(values))
        pipeline.set_uniform_float(pipeline.get_uniform_location(name), value.length, 1, value);
}

// A point of the actor in the pixels of the framebuffer it paints into,
// from the top left, also inside an offscreen buffer or through a clone.
function framebufferPoint(framebuffer, x, y) {
    let point = new Graphene.Vec4();
    point.init(x, y, 0, 1);
    point = framebuffer.get_modelview_matrix().transform_vec4(point);
    point = framebuffer.get_projection_matrix().transform_vec4(point);
    const w = point.get_w();
    const [viewX, viewY, viewWidth, viewHeight] = framebuffer.get_viewport4fv();
    return [
        viewX + (point.get_x() / w + 1) / 2 * viewWidth,
        viewY + (1 - point.get_y() / w) / 2 * viewHeight,
    ];
}

class GlassMaterialEffect extends Clutter.Effect {
    static {
        GObject.registerClass(this);
    }

    constructor() {
        super();
        this._blurRadius = 0;
        // How much of the material shows: 1 while the highlight is in a
        // hover, pressed or focused state, fading to 0 when it leaves it.
        this.strength = 0;
        this._timeline = null;
        this._scale = 1;
        this._texture = null;
        this._repairId = 0;
        this._extents = new Mtk.Rectangle();
    }

    setBlur(radius) {
        if (radius === this._blurRadius)
            return;
        this._blurRadius = radius;
        this.queue_repaint();
    }

    setActive(active, fade) {
        const target = active ? 1 : 0;
        if (this._target === target)
            return;
        this._target = target;
        this._timeline?.stop();
        this._timeline = null;
        const actor = this.get_actor();
        if (!fade || !actor?.mapped || !St.Settings.get().enable_animations || !HIGHLIGHT_FADE_DURATION) {
            this.strength = target;
            this.queue_repaint();
            this.changed?.();
            return;
        }
        const from = this.strength;
        const timeline = new Clutter.Timeline({actor, duration: HIGHLIGHT_FADE_DURATION});
        timeline.connect('new-frame', () => {
            const progress = timeline.get_progress();
            this.strength = from + (target - from) * progress;
            this.queue_repaint();
        });
        timeline.connect('completed', () => {
            if (this._timeline !== timeline)
                return;
            this._timeline = null;
            this.strength = target;
            this.queue_repaint();
            this.changed?.();
        });
        this._timeline = timeline;
        this.changed?.();
        timeline.start();
    }

    get busy() {
        return this.strength > 0 || Boolean(this._timeline);
    }

    // In framebuffer pixels, from the smaller side of the shape.
    _metrics(side) {
        const bend = Math.min(Math.max(side * 0.28, 3), 18);
        const blur = Math.min(this._blurRadius / 4, MAX_BLUR);
        return {
            bend,
            band: Math.min(Math.max(side * 0.4, 5), 28),
            blur,
            margin: Math.ceil(bend * (1 + DISPERSION) + blur + 2),
        };
    }

    // The copy reaches past the shape by the margin, so damage there
    // redraws the layer.
    vfunc_modify_paint_volume(volume) {
        if (!this.busy)
            return true;
        const [width, height] = this.get_actor().get_size();
        const margin = this._metrics(Math.min(width, height) * this._scale).margin / this._scale;
        const origin = volume.get_origin();
        origin.x -= margin;
        origin.y -= margin;
        volume.set_origin(origin);
        volume.set_width(volume.get_width() + 2 * margin);
        volume.set_height(volume.get_height() + 2 * margin);
        return true;
    }

    _copyTexture(width, height) {
        if (this._texture?.width !== width || this._texture?.height !== height) {
            const texture = Cogl.Texture2D.new_with_size(cogl(), width, height);
            const framebuffer = Cogl.Offscreen.new_with_texture(texture);
            framebuffer.allocate();
            this._texture = {texture, framebuffer, pipeline: Cogl.Pipeline.new(cogl()), width, height};
        }
        return this._texture;
    }

    // The framebuffer outside the redraw clip still holds the material of
    // the last frame, which a copy must not read back, so a frame that
    // redraws a part of the copied area is followed by a redraw of all of it.
    _repairPartialRedraw(actor, paintContext, margin) {
        const clip = paintContext.get_redraw_clip();
        if (!clip || this._repairId)
            return;
        const [x, y] = actor.get_transformed_position();
        const [width, height] = actor.get_transformed_size();
        const rect = this._extents;
        rect.x = Math.floor(x - margin);
        rect.y = Math.floor(y - margin);
        rect.width = Math.ceil(width + 2 * margin);
        rect.height = Math.ceil(height + 2 * margin);
        if (clip.contains_rectangle(rect) !== Mtk.RegionOverlap.PART)
            return;
        this._repairId = GLib.idle_add(GLib.PRIORITY_HIGH_IDLE, () => {
            this._repairId = 0;
            this.get_actor()?.queue_redraw();
            return GLib.SOURCE_REMOVE;
        });
    }

    vfunc_paint_node(node, paintContext, flags) {
        const actor = this.get_actor();
        const [width, height] = actor.get_size();
        const framebuffer = paintContext.get_framebuffer();
        const start = framebufferPoint(framebuffer, 0, 0);
        const end = framebufferPoint(framebuffer, width, height);
        const scale = width > 0 ? (end[0] - start[0]) / width : 0;
        if (!(this.strength > 0) || !(scale > 0) || !(height > 0)) {
            super.vfunc_paint_node(node, paintContext, flags);
            return;
        }
        this._scale = scale;
        const metrics = this._metrics(Math.min(width, height) * scale);
        const {margin} = metrics;
        this._repairPartialRedraw(actor, paintContext, margin / scale);
        const x = Math.floor(start[0]) - margin;
        const y = Math.floor(start[1]) - margin;
        const copy = this._copyTexture(Math.ceil(end[0]) + margin - x, Math.ceil(end[1]) + margin - y);
        const left = Math.max(x, 0);
        const top = Math.max(y, 0);
        const right = Math.min(x + copy.width, framebuffer.get_width());
        const bottom = Math.min(y + copy.height, framebuffer.get_height());
        const layer = Clutter.LayerNode.new_to_framebuffer(copy.framebuffer, copy.pipeline);
        node.add_child(layer);
        if (right > left && bottom > top) {
            const blit = Clutter.BlitNode.new(framebuffer);
            blit.add_blit_rectangle(left, top, left - x, top - y, right - left, bottom - top);
            layer.add_child(blit);
        }

        const theme = actor.get_theme_node();
        const values = {
            glass_size: [width, height],
            glass_texture_size: [copy.width / scale, copy.height / scale],
            glass_origin: [(start[0] - x) / scale, (start[1] - y) / scale],
            glass_radii: CORNERS.map(corner => Math.min(theme.get_border_radius(corner), width / 2, height / 2)),
            glass_bend: [metrics.bend / scale],
            glass_band: [metrics.band / scale],
            glass_dispersion: [DISPERSION],
            glass_blur: [metrics.blur / scale],
            glass_opacity: [actor.get_paint_opacity() / 255 * this.strength],
            glass_rim: [1.5 / scale],
        };
        const box = new Clutter.ActorBox({x1: 0, y1: 0, x2: width, y2: height});
        const material = template('material', FRAGMENT, true).copy();
        material.set_layer_texture(0, copy.texture);
        uniforms(material, values);
        const materialNode = Clutter.PipelineNode.new(material);
        materialNode.add_texture_rectangle(box, 0, 0, 1, 1);
        node.add_child(materialNode);

        super.vfunc_paint_node(node, paintContext, flags);

        const rim = template('rim', RIM_FRAGMENT, false).copy();
        uniforms(rim, values);
        const rimNode = Clutter.PipelineNode.new(rim);
        rimNode.add_texture_rectangle(box, 0, 0, 1, 1);
        node.add_child(rimNode);
    }

    vfunc_set_actor(actor) {
        super.vfunc_set_actor(actor);
        if (!actor && this._repairId) {
            GLib.source_remove(this._repairId);
            this._repairId = 0;
        }
        if (!actor) {
            this._timeline?.stop();
            this._timeline = null;
        }
    }
}

// Each layer with the material: its effect and the ancestors whose caching
// redirect it holds while it shows, because the framebuffer below an actor
// painted into a cached offscreen buffer holds nothing of the backdrop.
const materials = new Map();

function syncHolds(layer, material) {
    const shown = layer.mapped && layer.opacity > 0 && material.effect.busy;
    if (shown && !material.held) {
        material.held = [];
        for (let actor = layer.get_parent(); actor; actor = actor.get_parent()) {
            if (holdCachingRedirect(actor))
                material.held.push(actor);
        }
    } else if (!shown && material.held) {
        material.held.forEach(releaseCachingRedirect);
        material.held = null;
    }
}

function removeMaterial(layer) {
    const material = materials.get(layer);
    if (!material)
        return;
    materials.delete(layer);
    layer.disconnectObject(material);
    material.effect.changed = null;
    material.held?.forEach(releaseCachingRedirect);
    // A destroyed actor already let go of its effects.
    if (material.effect.get_actor() === layer)
        layer.remove_effect(material.effect);
}

// Gives a highlight layer the Glass material, or takes it away with
// enabled false. The material shows while active (the highlight is in a
// hover, pressed, focused or open state) and fades with fade.
// blurRadius is the blur of the style the layer draws, 0 for none.
export function syncGlassMaterial(layer, enabled, {active = false, fade = false, blurRadius = 0} = {}) {
    if (!enabled) {
        removeMaterial(layer);
        return;
    }
    let material = materials.get(layer);
    if (!material) {
        material = {effect: new GlassMaterialEffect(), held: null};
        material.effect.changed = () => syncHolds(layer, material);
        materials.set(layer, material);
        layer.add_effect_with_name(EFFECT_NAME, material.effect);
        layer.connectObject(
            'notify::mapped', () => syncHolds(layer, material),
            'notify::opacity', () => syncHolds(layer, material),
            'destroy', () => removeMaterial(layer),
            material);
    }
    material.effect.setBlur(blurRadius);
    material.effect.setActive(active, fade);
    syncHolds(layer, material);
}

// Gives a copy that draws a layer in its place (taskbarCloneHighlight.js)
// the material of the layer, in the same state.
export function mirrorGlassMaterial(layer, copy) {
    const effect = materials.get(layer)?.effect;
    syncGlassMaterial(copy, Boolean(effect), {active: effect?._target === 1, blurRadius: effect?._blurRadius ?? 0});
}

// Takes the material from every layer, when the extension is disabled.
export function clearGlassMaterials() {
    for (const layer of [...materials.keys()])
        removeMaterial(layer);
}
