// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Graphene from 'gi://Graphene';
import Mtk from 'gi://Mtk';
import St from 'gi://St';

import {fragmentSnippet} from './fragmentSnippets.js';
import {HIGHLIGHT_FADE_DURATION} from './highlightFadeDuration.js';
import {FILL_FADE, FILL_FADE_DECLARATIONS, WALLPAPER_LAYER, effectGlsl} from './highlightEffectGlsl.js';
import {WHOLE_EFFECT, effectDefaults} from './highlightEffects/index.js';
import {
    clearSources,
    followPointer,
    pointerDistance,
    pointerIn,
    useWallpaper,
    wallpaperTexture,
} from './highlightEffectSources.js';
import {fadedLayerOpacity} from './layerFade.js';
import {hasCachingRedirect, holdCachingRedirect, releaseCachingRedirect} from './paintRedirects.js';
import {isOwnFrame, joinRepairs, leaveRepairs, repairAll} from './partialRedrawRepair.js';
import {setUniforms} from './pipelineUniforms.js';
import {framebufferView, redrawnParts, viewNames} from './redrawClip.js';
import {PAINT_LEVEL, addPainter} from './surfacePainters.js';

// Draws the surface effect of a layer (a highlight layer, an element, a bar
// or a popup; highlightEffects/index.js) below its own look: the base part
// every effect shares. Each paint it may copy the framebuffer below the
// layer, with a margin around it, into a texture (the backdrop), and draws
// the effect's material through it in the rounded shape of the layer; the
// look of the layer (the background and border of its style, or the
// theme's) paints over it, and the effect's rim pass goes on top. A layer
// with children (an element that draws its highlight itself) has the rim
// drawn just before its content instead (HighlightRimEffect), so it never
// paints over icons or labels.

const CORNERS = [St.Corner.TOPLEFT, St.Corner.TOPRIGHT, St.Corner.BOTTOMRIGHT, St.Corner.BOTTOMLEFT];
const NO_NEEDS = Object.freeze({});

const templates = new Map();

function cogl() {
    return (global.stage.context?.get_backend() ?? global.backend).get_cogl_context();
}

function whiteTexture() {
    return Cogl.Texture2D.new_from_data(
        cogl(), 1, 1, Cogl.PixelFormat.RGBA_8888_PRE, 4, new Uint8Array([255, 255, 255, 255]));
}

function linearLayer(pipeline, layer) {
    pipeline.set_layer_filters(layer, Cogl.PipelineFilter.LINEAR, Cogl.PipelineFilter.LINEAR);
    pipeline.set_layer_wrap_mode(layer, Cogl.PipelineWrapMode.CLAMP_TO_EDGE);
}

// The pipeline of a pass ('material', 'rim', or 'gradientMaterial': the
// material faded under a gradient) of an effect: the backdrop
// copy (material with needs.backdrop) or a white texture on layer 0, the
// wallpaper on its own layer.
function template(definition, pass) {
    const name = `${definition.name}:${pass}`;
    if (templates.has(name))
        return templates.get(name);
    const needs = definition.needs ?? NO_NEEDS;
    const pipeline = Cogl.Pipeline.new(cogl());
    if (pass !== 'rim' && needs.backdrop)
        linearLayer(pipeline, 0);
    else
        pipeline.set_layer_texture(0, whiteTexture());
    if (needs.wallpaper)
        linearLayer(pipeline, WALLPAPER_LAYER);
    pipeline.set_blend('RGBA = ADD (SRC_COLOR, DST_COLOR * (1-SRC_COLOR[A]))');
    const declarations = effectGlsl(needs) + (definition.declarations ?? '');
    pipeline.add_snippet(pass === 'gradientMaterial'
        ? fragmentSnippet(declarations + FILL_FADE_DECLARATIONS, definition.material + FILL_FADE)
        : fragmentSnippet(declarations, definition[pass]));
    templates.set(name, pipeline);
    return pipeline;
}

// The effect keeps a copy of the template for each pass and gives it the
// textures and uniforms of each paint, instead of a copy in every paint.
// Each set of textured layers has its own copy, so a layer a paint leaves
// out (the wallpaper while there is none) is as in the template, and so are
// the uniforms only such a paint sets.
function passNode(effect, pass, values, box, textures) {
    const passTemplate = template(effect.definition, pass);
    const key = `${pass}:${textures.map(([layer]) => layer).join()}`;
    let pipeline = effect.pipelines.get(key);
    if (!pipeline) {
        pipeline = passTemplate.copy();
        effect.pipelines.set(key, pipeline);
    }
    for (const [layer, texture] of textures)
        pipeline.set_layer_texture(layer, texture);
    setUniforms(pipeline, values, passTemplate);
    const node = Clutter.PipelineNode.new(pipeline);
    node.add_texture_rectangle(box, 0, 0, 1, 1);
    return node;
}

// A point of the actor in the pixels of the framebuffer it paints into,
// from the top left, also inside an offscreen buffer or through a clone.
export function framebufferPoint(framebuffer, x, y) {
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

// The pipeline the layer nodes that draw into a texture take; they draw
// nothing with it.
let layerPipeline = null;

export function framebufferPipeline() {
    layerPipeline ??= Cogl.Pipeline.new(cogl());
    return layerPipeline;
}

function newOffscreen(width, height) {
    const texture = Cogl.Texture2D.new_with_size(cogl(), width, height);
    const framebuffer = Cogl.Offscreen.new_with_texture(texture);
    framebuffer.allocate();
    return {texture, framebuffer, width, height};
}

// The backdrop copy changes size in every frame of a zoom, so its texture
// grows in steps with room to spare and is kept while the copy fits; the
// copy takes its top left corner (effect_texture_bounds).
const BACKDROP_STEP = 32;
const BACKDROP_ROOM = 1.25;
// How many backdrop textures were made (for tests).
let backdropTextures = 0;

export function backdropTextureCount() {
    return backdropTextures;
}

export function backdropOffscreen(current, width, height) {
    if (current && current.width >= width && current.height >= height)
        return current;
    const size = (needed, kept = 0) =>
        Math.ceil(Math.max(needed * BACKDROP_ROOM, kept) / BACKDROP_STEP) * BACKDROP_STEP;
    backdropTextures++;
    return newOffscreen(size(width, current?.width), size(height, current?.height));
}

// An effect that blurs widely (metrics().downsample) reads its backdrop
// from a copy a power of two smaller, each texel the mean of the block of
// the backdrop it covers: its samples then each stand for a patch of the
// backdrop instead of one pixel, so sharp detail behind it (text, the edges
// of buttons) blurs smoothly instead of into dots and rings. The block is
// read with four linear taps, held inside the part of the backdrop the copy
// took (downsample_bounds), so the edge of a screen stays the backdrop's.
const DOWNSAMPLE_DECLARATIONS = `
    uniform vec2 downsample_texel;
    uniform vec4 downsample_bounds;
    uniform float downsample_offset;
`;

const DOWNSAMPLE_BODY = `
    vec2 centre = cogl_tex_coord0_in.st / downsample_texel;
    vec4 sum = vec4(0.0);
    for (int i = 0; i < 4; i++) {
        vec2 tap = centre + vec2(i == 0 || i == 2 ? -1.0 : 1.0, i < 2 ? -1.0 : 1.0) * downsample_offset;
        tap = clamp(tap, downsample_bounds.xy, downsample_bounds.zw);
        sum += texture2D(cogl_sampler0, tap * downsample_texel);
    }
    cogl_color_out = sum * 0.25;
`;

let downsampleTemplate = null;

function downsamplePipeline() {
    if (!downsampleTemplate) {
        downsampleTemplate = Cogl.Pipeline.new(cogl());
        linearLayer(downsampleTemplate, 0);
        downsampleTemplate.set_blend('RGBA = ADD (SRC_COLOR, 0)');
        downsampleTemplate.add_snippet(fragmentSnippet(DOWNSAMPLE_DECLARATIONS, DOWNSAMPLE_BODY));
    }
    return downsampleTemplate;
}

function downsampleOffscreen(current, copy, factor) {
    if (current?.source === copy && current.factor === factor)
        return current;
    const width = copy.width / factor;
    const height = copy.height / factor;
    const target = newOffscreen(width, height);
    target.framebuffer.orthographic(0, 0, width, height, -1, 100);
    return {...target, source: copy, factor};
}

function sameOpacity(first, second) {
    return first === second || first.over === second.over && first.angle === second.angle &&
        first.midpoint === second.midpoint && first.alphas.join() === second.alphas.join();
}

// The opacity on the way from one to another. A flat color has no angle: the
// fade takes that of the gradient at its other end.
function mixOpacity(from, to, progress) {
    if (from === to)
        return to;
    const mix = (start, end) => start + (end - start) * progress;
    const {angle = 0, midpoint = 50} = to.angle === undefined ? from : to;
    return {
        over: mix(from.over, to.over),
        alphas: from.alphas.map((alpha, index) => mix(alpha, to.alphas[index])),
        angle,
        midpoint,
    };
}

class HighlightEffect extends Clutter.Effect {
    static {
        GObject.registerClass(this);
    }

    constructor(definition) {
        super();
        this.definition = definition;
        this.needs = definition.needs ?? NO_NEEDS;
        // The values of the effect's options, by name.
        this.options = effectDefaults(definition);
        this._blurRadius = 0;
        // What the Transparency of the background leaves of the effect
        // (highlightEffects/index.js:WHOLE_EFFECT), fading to that of the
        // next state with its color.
        this._opacity = WHOLE_EFFECT;
        // How much of the effect shows: 1 while the highlight is in a
        // hover, pressed or focused state, fading to 0 when it leaves it.
        this.strength = 0;
        // How much of what it paints near the pointer at rest shows: 0 once
        // its element is in a state without the effect.
        this._presence = 1;
        // What the last sync asked for, which a fade is on its way to.
        this.target = {strength: 0, opacity: WHOLE_EFFECT, presence: 1};
        // Whether the pointer is within the reach of an effect that paints
        // at rest near it (needs.pointer.reach).
        this.near = false;
        // How many paints drew the effect, and how many partial redraws of
        // its backdrop it repaired (for tests).
        this.paints = 0;
        this.repairs = 0;
        this._timeline = null;
        this._clock = null;
        this._scale = 1;
        this._unit = 1;
        // The margin the last paint volume Clutter asked for was grown by.
        this._volumeMargin = 0;
        // The backdrop copies by the stage view they were taken from ('' for
        // any other framebuffer), each {copy, small, place}: place is where
        // its last clean copy was taken, or null.
        this._backdrops = new Map();
        this._downsample = null;
        this._usesWallpaper = false;
        this._repairId = 0;
        this._extents = new Mtk.Rectangle();
        // The actor before whose content the rim of a layer with children
        // goes, when it is not its first shown child.
        this.content = null;
        // Where the last paint drew the rim: the layer, the actor the rim
        // went before, or null.
        this.rimOwner = null;
        this._pendingRim = null;
        // The pipelines of the passes (passNode).
        this.pipelines = new Map();
    }

    get rimEffectName() {
        return `simple-taskbar-${this.definition.name}-rim`;
    }

    // The child the rim is drawn with: one that shows something. A scroll
    // view (the Alt-Tab list) puts its scroll bars first, unallocated while
    // they are not needed, so its rim went nowhere (fix list F32). A label
    // paints into a buffer of its own size, which cut the rim of a folder
    // popup off: it goes before the next child, if there is one.
    _contentActor(actor) {
        const shown = actor.get_children().filter(child => child.visible && child.width > 0 && child.height > 0);
        const owner = this.content?.visible ? this.content
            : shown.find(child => !hasCachingRedirect(child)) ?? shown[0];
        return owner?.get_effect(this.rimEffectName) ? owner : null;
    }

    setBlur(radius) {
        if (radius === this._blurRadius)
            return;
        this._blurRadius = radius;
        this._syncPaintVolume();
        this.queue_repaint();
    }

    setOptions(options) {
        if (Object.keys(options).every(name => this.options[name] === options[name]))
            return;
        this.options = {...options};
        this._syncPaintVolume();
        this.queue_repaint();
    }

    // Shows the effect while active, with what the Transparency of the
    // background leaves of it, at once or fading there. An effect that shows
    // nothing yet takes its opacity at once. A released one also stops
    // painting near the pointer.
    setActive(active, opacity, fade, released = false) {
        const target = {strength: active ? 1 : 0, opacity, presence: released ? 0 : 1};
        if (this.target.strength === target.strength && this.target.presence === target.presence &&
            sameOpacity(this.target.opacity, opacity))
            return;
        this.target = target;
        this._timeline?.stop();
        this._timeline = null;
        const actor = this.get_actor();
        const shown = this.strength > 0 || active || this.near;
        if (!fade || !shown || !actor?.mapped || !St.Settings.get().enable_animations || !HIGHLIGHT_FADE_DURATION) {
            this.strength = target.strength;
            this._presence = target.presence;
            this._opacity = opacity;
            this._syncPaintVolume();
            this.queue_repaint();
            this.changed?.();
            return;
        }
        const from = {strength: this.strength, presence: this._presence, opacity: this.strength > 0 || this.near ? this._opacity : opacity};
        this._opacity = from.opacity;
        const timeline = new Clutter.Timeline({actor, duration: HIGHLIGHT_FADE_DURATION});
        timeline.connect('new-frame', () => {
            const progress = timeline.get_progress();
            this.strength = from.strength + (target.strength - from.strength) * progress;
            this._presence = from.presence + (target.presence - from.presence) * progress;
            this._opacity = mixOpacity(from.opacity, opacity, progress);
            this.queue_repaint();
        });
        timeline.connect('completed', () => {
            if (this._timeline !== timeline)
                return;
            this._timeline = null;
            this.strength = target.strength;
            this._presence = target.presence;
            this._opacity = opacity;
            this._syncPaintVolume();
            this.queue_repaint();
            this.changed?.();
        });
        this._timeline = timeline;
        this._syncPaintVolume();
        this.changed?.();
        timeline.start();
    }

    get busy() {
        return this.strength > 0 || Boolean(this._timeline);
    }

    // Whether the effect paints: while it shows, or near the pointer.
    get painting() {
        return this.busy || this.near;
    }

    get clockRunning() {
        return Boolean(this._clock);
    }

    get reach() {
        return this.needs.pointer?.reach ?? 0;
    }

    // Starts and stops what the effect follows while it paints: the clock
    // and the wallpaper, and the pointer (always while mapped for an
    // effect that paints near it at rest).
    syncSources(actor, shown) {
        if (this.needs.pointer)
            followPointer(this, Boolean(actor?.mapped) && (shown || this.reach > 0));
        if (!shown && this.near) {
            this.near = false;
            this._syncPaintVolume();
        }
        // A hidden effect lets its backdrop copy go, also from the pipelines
        // that drew it.
        if (!shown) {
            this._backdrops.clear();
            this._downsample = null;
            this.pipelines.clear();
        }
        const wallpaper = Boolean(this.needs.wallpaper) && shown;
        if (wallpaper !== this._usesWallpaper) {
            this._usesWallpaper = wallpaper;
            useWallpaper(this, wallpaper);
        }
        const clock = Boolean(this.needs.clock) && shown && Boolean(actor?.mapped);
        if (clock && !this._clock) {
            this._clock = new Clutter.Timeline({actor, duration: 1000, repeat_count: -1});
            this._clock.connect('new-frame', () => this.queue_repaint());
            this._clock.start();
        } else if (!clock && this._clock) {
            this._clock.stop();
            this._clock = null;
        }
    }

    pointerMoved() {
        const actor = this.get_actor();
        if (!actor)
            return;
        if (this.reach > 0) {
            const near = actor.mapped && pointerDistance(actor) <= this.reach;
            if (near !== this.near) {
                this.near = near;
                this._syncPaintVolume();
                this.changed?.();
                this.queue_repaint();
                return;
            }
        }
        if (this.painting)
            this.queue_repaint();
    }

    // In framebuffer pixels, from the smaller side of the shape.
    _metrics(side) {
        return this.definition.metrics?.({side, unit: this._unit, blurRadius: this._blurRadius,
            options: this.options}) ?? {margin: 0};
    }

    // How far the copy reaches past the shape while the effect paints, in
    // layer pixels. A layer not on the stage yet (the box of a window
    // preview popup takes its style before the popup is added) has no size
    // to ask; Clutter asks for the paint volume again once it is laid out.
    _paintMargin() {
        const actor = this.get_actor();
        if (!actor?.get_stage() || !this.painting)
            return 0;
        const [width, height] = actor.get_size();
        return this._metrics(Math.min(width, height) * this._scale).margin / this._scale;
    }

    // Clutter keeps an actor's paint volume until the actor is laid out
    // again, so a change of the margin is passed on: otherwise damage in the
    // margin of an effect that started on a drawn layer does not redraw the
    // layer, and its partial redraw is never repaired.
    _syncPaintVolume() {
        if (this._paintMargin() !== this._volumeMargin)
            this.get_actor()?.invalidate_paint_volume?.();
    }

    // The copy reaches past the shape by the margin, so damage there
    // redraws the layer.
    vfunc_modify_paint_volume(volume) {
        const margin = this._volumeMargin = this._paintMargin();
        if (!margin)
            return true;
        const origin = volume.get_origin();
        origin.x -= margin;
        origin.y -= margin;
        volume.set_origin(origin);
        volume.set_width(volume.get_width() + 2 * margin);
        volume.set_height(volume.get_height() + 2 * margin);
        return true;
    }

    // How the redraw clip covers the layer with a margin around it, in stage
    // pixels, as far as it is on its monitor. The clip ends at the edges of
    // the monitor (the view) being painted: past them it never covers
    // anything, and each repair would ask for the next. Null off the screen.
    _clipOverlap(clip, actor, margin) {
        const [x, y] = actor.get_transformed_position();
        const [width, height] = actor.get_transformed_size();
        const rect = this._extents;
        rect.x = Math.floor(x - margin);
        rect.y = Math.floor(y - margin);
        rect.width = Math.ceil(x + width + margin) - rect.x;
        rect.height = Math.ceil(y + height + margin) - rect.y;
        const display = global.display;
        // There is none while the last monitor goes.
        const index = display.get_monitor_index_for_rect(rect);
        const monitor = index < 0 ? null : display.get_monitor_geometry(index);
        if (!monitor)
            return null;
        const right = Math.min(rect.x + rect.width, monitor.x + monitor.width);
        const bottom = Math.min(rect.y + rect.height, monitor.y + monitor.height);
        rect.x = Math.max(rect.x, monitor.x);
        rect.y = Math.max(rect.y, monitor.y);
        rect.width = right - rect.x;
        rect.height = bottom - rect.y;
        return rect.width > 0 && rect.height > 0 ? clip.contains_rectangle(rect) : null;
    }

    // What changed behind the layer in a part of it also shows around that
    // part (a blur, a bend), which this frame does not draw, so a frame that
    // redraws a part of the copied area is followed by a redraw of all of it,
    // together with the other effects that read the framebuffer
    // (partialRedrawRepair.js). A frame a repair caused already redrew the
    // layer in full, as far as its ancestors let it be drawn: its partial
    // clip is no reason for another repair.
    _repairPartialRedraw(actor, clip, margin) {
        if (!clip || this._repairId || isOwnFrame())
            return;
        if (this._clipOverlap(clip, actor, margin) !== Mtk.RegionOverlap.PART)
            return;
        this.repairs++;
        this._repairId = GLib.idle_add(GLib.PRIORITY_HIGH_IDLE, () => {
            this._repairId = 0;
            this.get_actor()?.queue_redraw();
            repairAll();
            return GLib.SOURCE_REMOVE;
        });
    }

    // The backdrop of the framebuffer being painted.
    _backdropOf(view) {
        const name = view?.name ?? '';
        let backdrop = this._backdrops.get(name);
        if (!backdrop) {
            const names = viewNames();
            for (const old of this._backdrops.keys()) {
                if (old && !names.includes(old))
                    this._backdrops.delete(old);
            }
            backdrop = {copy: null, small: null, place: null};
            this._backdrops.set(name, backdrop);
        }
        return backdrop;
    }

    // Takes what is behind the layer into the copy. A frame that draws the
    // layer in part (a card over a popup fades) draws only the redraw clip
    // again: around it the framebuffer holds the last finished frame, with
    // the layer and all above it, and copying that drew a straight edge along
    // the clip, until the repair a frame later. The last clean copy still has
    // the backdrop there, so only the parts drawn again are taken into it,
    // at once, as a layer node clears the texture it draws into.
    _takeBackdrop(node, actor, clip, view, framebuffer, backdrop, x, y, box) {
        const {copy} = backdrop;
        const empty = box.right <= box.left || box.bottom <= box.top;
        const place = [x, y, ...Object.values(box)].join();
        const whole = !clip || this._clipOverlap(clip, actor, 0) === Mtk.RegionOverlap.IN;
        if (!whole && view && !empty && backdrop.place === place) {
            for (const {left, top, right, bottom} of redrawnParts(clip, view, box))
                framebuffer.blit(copy.framebuffer, left, top, left - x, top - y, right - left, bottom - top);
            return;
        }
        backdrop.place = whole || isOwnFrame() ? place : null;
        const layer = Clutter.LayerNode.new_to_framebuffer(copy.framebuffer, framebufferPipeline());
        node.add_child(layer);
        if (empty)
            return;
        const blit = Clutter.BlitNode.new(framebuffer);
        blit.add_blit_rectangle(box.left, box.top, box.left - x, box.top - y,
            box.right - box.left, box.bottom - box.top);
        layer.add_child(blit);
    }

    // Copies the framebuffer below the layer and the margin into a texture.
    // Past the edges of the framebuffer (the screen) there is nothing to
    // copy: the reads stop at the last pixels copied (effect_texture_bounds),
    // so a layer at the edge of a screen does not blur in the empty part of
    // the copy and darken there.
    _addBackdrop(node, actor, paintContext, framebuffer, start, end, margin, scale, values, factor = 1) {
        const clip = paintContext.get_redraw_clip();
        this._repairPartialRedraw(actor, clip, margin / scale);
        const x = Math.floor(start[0]) - margin;
        const y = Math.floor(start[1]) - margin;
        const width = Math.ceil(end[0]) + margin - x;
        const height = Math.ceil(end[1]) + margin - y;
        const view = framebufferView(framebuffer);
        const backdrop = this._backdropOf(view);
        const copy = backdropOffscreen(backdrop.copy, width, height);
        if (copy !== backdrop.copy)
            Object.assign(backdrop, {copy, place: null});
        const left = Math.max(x, 0);
        const top = Math.max(y, 0);
        const right = Math.min(x + width, framebuffer.get_width());
        const bottom = Math.min(y + height, framebuffer.get_height());
        this._takeBackdrop(node, actor, clip, view, framebuffer, backdrop, x, y, {left, top, right, bottom});
        // The centres of the outer texels copied, in texels of the copy.
        const copied = right > left && bottom > top
            ? [left - x + 0.5, top - y + 0.5, right - x - 0.5, bottom - y - 0.5]
            : [0.5, 0.5, width - 0.5, height - 0.5];
        values.effect_texture_size = [copy.width / scale, copy.height / scale];
        values.effect_texture_bounds = copied.map(value => value / scale);
        values.effect_origin = [(start[0] - x) / scale, (start[1] - y) / scale];
        if (factor <= 1)
            return copy.texture;
        // The smaller copy covers the same part of the screen, so the
        // material reads it at the same places.
        const small = backdrop.small = downsampleOffscreen(backdrop.small, copy, factor);
        const template = downsamplePipeline();
        if (this._downsample?.template !== template)
            this._downsample = {template, pipeline: template.copy()};
        const {pipeline} = this._downsample;
        pipeline.set_layer_texture(0, copy.texture);
        setUniforms(pipeline, {
            downsample_texel: [1 / copy.width, 1 / copy.height],
            downsample_bounds: copied,
            downsample_offset: [factor / 4],
        }, template);
        // Only the part the copy took, and the texel past it a linear read
        // at its last texel reaches: the copy keeps room to spare for a zoom.
        const usedWidth = Math.min(Math.ceil(width / factor) + 1, small.width);
        const usedHeight = Math.min(Math.ceil(height / factor) + 1, small.height);
        const pass = Clutter.LayerNode.new_to_framebuffer(small.framebuffer, framebufferPipeline());
        const draw = Clutter.PipelineNode.new(pipeline);
        draw.add_texture_rectangle(new Clutter.ActorBox({x1: 0, y1: 0, x2: usedWidth, y2: usedHeight}),
            0, 0, usedWidth / small.width, usedHeight / small.height);
        pass.add_child(draw);
        node.add_child(pass);
        return small.texture;
    }

    // The desktop background below the layer (highlightEffectSources.js),
    // blurred by metrics().wallpaperBlur framebuffer pixels:
    // effect_wallpaper_map takes a point of the layer to the monitor's
    // texture.
    _addWallpaper(node, actor, width, height, scale, blur, values) {
        const corners = [[0, 0], [width, height]].map(([x, y]) =>
            actor.apply_transform_to_point(new Graphene.Point3D({x, y, z: 0})));
        const rect = [corners[0].x, corners[0].y, corners[1].x - corners[0].x, corners[1].y - corners[0].y];
        if (!(rect[2] > 0) || !(rect[3] > 0))
            return null;
        // Framebuffer pixels per stage pixel: the monitor scale, whatever
        // the zoom of the layer.
        const wallpaper = wallpaperTexture(node, rect, scale * width / rect[2], blur, this);
        if (!wallpaper)
            return null;
        const [x, y, monitorWidth, monitorHeight] = wallpaper.geometry;
        values.effect_wallpaper_map = [rect[2] / width / monitorWidth, rect[3] / height / monitorHeight,
            (rect[0] - x) / monitorWidth, (rect[1] - y) / monitorHeight];
        return wallpaper.texture;
    }

    // How much of the material the Transparency of the background leaves, and
    // the uniforms of a fade that differs along the gradient over it, or null.
    _materialFade() {
        const {over, alphas: [start, end], angle, midpoint} = this._opacity;
        if (over >= 1 || start === end)
            return {opacity: fadedLayerOpacity(over, start), gradient: null};
        const radians = angle * Math.PI / 180;
        return {opacity: 1, gradient: {
            effect_fade_over: [over],
            effect_fade_alphas: [start, end],
            effect_fade_direction: [Math.sin(radians), -Math.cos(radians)],
            effect_fade_midpoint: [midpoint / 100],
        }};
    }

    vfunc_paint_node(node, paintContext, flags) {
        const actor = this.get_actor();
        const [width, height] = actor.get_size();
        const framebuffer = paintContext.get_framebuffer();
        this._pendingRim = null;
        const start = framebufferPoint(framebuffer, 0, 0);
        const end = framebufferPoint(framebuffer, width, height);
        const scale = width > 0 ? (end[0] - start[0]) / width : 0;
        if (!(this.strength > 0 || this.near) || !(scale > 0) || !(height > 0)) {
            super.vfunc_paint_node(node, paintContext, flags);
            return;
        }
        this._scale = scale;
        // Framebuffer pixels per logical pixel: the monitor scale, whatever
        // the zoom of the layer.
        this._unit = scale * width / (actor.get_transformed_size()[0] || width) *
            St.ThemeContext.get_for_stage(global.stage).scale_factor;
        this.paints++;
        const {definition, needs} = this;
        const metrics = this._metrics(Math.min(width, height) * scale);
        const margin = metrics.margin ?? 0;
        const opacity = actor.get_paint_opacity() / 255;
        const theme = actor.get_theme_node();
        const fade = this._materialFade();
        const values = {
            effect_size: [width, height],
            effect_radii: CORNERS.map(corner => Math.min(theme.get_border_radius(corner), width / 2, height / 2)),
            effect_opacity: [opacity * this.strength * fade.opacity],
            effect_strength: [this.strength],
            effect_paint_opacity: [opacity],
            effect_scale: [scale],
            ...definition.uniforms?.({metrics, scale, options: this.options, blurRadius: this._blurRadius}),
        };
        const textures = [];
        if (needs.backdrop)
            textures.push([0, this._addBackdrop(node, actor, paintContext, framebuffer, start, end, margin, scale,
                values, metrics.downsample)]);
        if (needs.pointer)
            values.effect_pointer = pointerIn(actor);
        if (needs.clock)
            values.effect_time = [GLib.get_monotonic_time() / 1e6 % 3600];
        const rimTextures = [];
        if (needs.wallpaper) {
            const wallpaper = this._addWallpaper(node, actor, width, height, scale, metrics.wallpaperBlur ?? 0, values);
            if (wallpaper) {
                textures.push([WALLPAPER_LAYER, wallpaper]);
                rimTextures.push([WALLPAPER_LAYER, wallpaper]);
            }
        }

        const rimValues = {
            ...values,
            effect_opacity: [opacity * this.strength * this._opacity.over],
            effect_paint_opacity: [opacity * this._presence * this._opacity.over],
        };

        const box = new Clutter.ActorBox({x1: 0, y1: 0, x2: width, y2: height});
        node.add_child(fade.gradient
            ? passNode(this, 'gradientMaterial', {...values, ...fade.gradient}, box, textures)
            : passNode(this, 'material', values, box, textures));

        // A layer with content: the rim goes after its look and before
        // the content, as on the childless layers below the content.
        if (actor.get_n_children() > 0) {
            const content = definition.rim ? this._contentActor(actor) : null;
            // The children paint after this returns, when the nodes do.
            this._pendingRim = content ? {layer: actor, owner: content, values: rimValues, textures: rimTextures} : null;
            this.rimOwner = null;
            super.vfunc_paint_node(node, paintContext, flags);
            return;
        }

        super.vfunc_paint_node(node, paintContext, flags);
        if (!definition.rim)
            return;
        this.rimOwner = actor;
        node.add_child(passNode(this, 'rim', rimValues, box, rimTextures));
    }

    vfunc_set_actor(actor) {
        super.vfunc_set_actor(actor);
        if (actor || this.lifted)
            return;
        this._pendingRim = null;
        leaveRepairs(this);
        if (this._repairId) {
            GLib.source_remove(this._repairId);
            this._repairId = 0;
        }
        this._timeline?.stop();
        this._timeline = null;
        this.syncSources(null, false);
    }
}

// Draws the rim of an effect on a layer with content, in the shape of the
// layer, before the actor it is on (the content) paints.
class HighlightRimEffect extends Clutter.Effect {
    static {
        GObject.registerClass(this);
    }

    constructor(material) {
        super();
        this._material = material;
    }

    // The rim reaches around the content, to the edge of the layer. Without
    // that in its paint volume Clutter left the content out of a redraw of
    // only the ring between both, and the rim was missing there. By the
    // allocations: a transform cannot be read while Clutter asks for volumes.
    vfunc_modify_paint_volume(volume) {
        const layer = this._material.get_actor();
        let [x, y] = [0, 0];
        let actor = this.get_actor();
        for (; actor && actor !== layer; actor = actor.get_parent()) {
            x -= actor.x;
            y -= actor.y;
        }
        if (layer && actor) {
            const [width, height] = layer.get_size();
            volume.union_box(new Clutter.ActorBox({x1: x, y1: y, x2: x + width, y2: y + height}));
        }
        return true;
    }

    vfunc_paint_node(node, paintContext, flags) {
        const pending = this._material._pendingRim;
        const actor = this.get_actor();
        if (pending?.owner === actor) {
            const corners = [[0, 0], [...pending.layer.get_size()]].map(([x, y]) => {
                const point = pending.layer.apply_transform_to_point(new Graphene.Point3D({x, y, z: 0}));
                const [, localX, localY] = actor.transform_stage_point(point.x, point.y);
                return [localX, localY];
            });
            node.add_child(passNode(this._material, 'rim', pending.values, new Clutter.ActorBox({
                x1: corners[0][0], y1: corners[0][1], x2: corners[1][0], y2: corners[1][1],
            }), pending.textures));
            this._material.rimOwner = actor;
        }
        super.vfunc_paint_node(node, paintContext, flags);
    }
}

// Gives the children of a layer, or the content actor of its effect, the
// effect that draws the rim before them.
function syncRims(layer, material, enabled = true) {
    const content = material.effect.content;
    const wanted = new Set(!enabled || !material.effect.definition.rim ? []
        : content ? [content] : layer.get_children());
    for (const [actor, effect] of material.rims) {
        if (wanted.has(actor))
            continue;
        material.rims.delete(actor);
        actor.disconnectObject(effect);
        if (effect.get_actor() === actor) {
            actor.remove_effect(effect);
            actor.invalidate_paint_volume?.();
        }
    }
    for (const actor of wanted) {
        if (material.rims.has(actor))
            continue;
        const effect = new HighlightRimEffect(material.effect);
        material.rims.set(actor, effect);
        actor.add_effect_with_name(material.effect.rimEffectName, effect);
        actor.invalidate_paint_volume?.();
        actor.connectObject('destroy', () => {
            material.rims.delete(actor);
            if (material.effect.content === actor)
                material.effect.content = null;
        }, effect);
    }
}

// Each layer with an effect: the effect, the ancestors whose caching
// redirect it holds while it shows (an effect with a backdrop only: the
// framebuffer below an actor painted into a cached offscreen buffer holds
// nothing of the backdrop) and its rim effects.
const materials = new Map();

// The copies that draw a layer in its place (mirrorHighlightEffect), while
// they live. They sync by themselves only when the layer moves or restyles,
// so the layer gives them every change of its effect: a state often differs
// from the one before only in its effect (audit item N15: a pressed folder
// item drew none, as its enlarged copy took only the effect it began with).
const layerCopies = new WeakMap();

function syncCopies(layer) {
    const effect = materials.get(layer)?.effect;
    for (const copy of layerCopies.get(layer) ?? []) {
        syncHighlightEffect(copy, effect ? {
            definition: effect.definition, options: effect.options, opacity: effect.target.opacity,
        } : null, {
            active: effect?.target.strength === 1,
            blurRadius: effect?._blurRadius ?? 0,
        });
    }
}

function syncShown(layer, material) {
    const {effect} = material;
    // A state without an effect lets the effect of the state before fade
    // out, and then takes it away, also near the pointer (syncStateEffect).
    if (material.release && !effect.busy) {
        removeMaterial(layer);
        return;
    }
    const shown = layer.mapped && layer.opacity > 0 && effect.painting;
    effect.syncSources(layer, shown);
    const hold = shown && Boolean(effect.needs.backdrop);
    if (hold)
        joinRepairs(effect);
    else
        leaveRepairs(effect);
    if (hold && !material.held) {
        material.held = [];
        // The layer itself too: a surface (a floating bar, a popup) may
        // cache its own paint.
        for (let actor = layer; actor; actor = actor.get_parent()) {
            if (holdCachingRedirect(actor))
                material.held.push(actor);
        }
    } else if (!hold && material.held) {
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
    leaveRepairs(material.effect);
    material.held?.forEach(releaseCachingRedirect);
    material.effect.syncSources(null, false);
    syncRims(layer, material, false);
    // A destroyed actor already let go of its effects.
    if (material.effect.get_actor() === layer)
        layer.remove_effect(material.effect);
    syncCopies(layer);
}

// Gives a highlight layer a surface effect, or takes it away at once with
// chosen null. chosen is {definition, options, opacity}: a module of
// highlightEffects/index.js, the values of its options by name and how much
// of it shows (surfaceEffectPlaces.js:placeSurfaceEffect reads them). The effect
// shows while active (the highlight is in a hover, pressed, focused or open
// state) and fades with fade. blurRadius is the blur of the style the layer
// draws, 0 for none. content is the actor the rim of a layer with children
// goes before, when it is not the first shown child. The effect draws under
// the gradient of the layer on every element, so a style looks the same on all.
export function syncHighlightEffect(layer, chosen, {
    active = false, fade = false, blurRadius = 0, content = null,
} = {}) {
    let material = materials.get(layer);
    if (material && material.effect.definition !== chosen?.definition) {
        removeMaterial(layer);
        material = null;
    }
    if (!chosen)
        return;
    const {definition} = chosen;
    if (!material) {
        material = {effect: new HighlightEffect(definition), held: null, rims: new Map()};
        material.effect.changed = () => syncShown(layer, material);
        materials.set(layer, material);
        addPainter(layer, `simple-taskbar-${definition.name}-material`, material.effect, PAINT_LEVEL.EFFECT);
        layer.connectObject(
            'notify::mapped', () => syncShown(layer, material),
            'notify::opacity', () => syncShown(layer, material),
            'destroy', () => removeMaterial(layer),
            'child-added', () => syncRims(layer, material),
            'child-removed', () => syncRims(layer, material),
            material);
    }
    if (material.effect.content !== content) {
        material.effect.content = content;
        material.effect.queue_repaint();
    }
    material.release = false;
    const options = {...effectDefaults(definition), ...chosen.options};
    syncRims(layer, material);
    material.effect.setBlur(blurRadius);
    material.effect.setOptions(options);
    material.effect.setActive(active, chosen.opacity ?? WHOLE_EFFECT, fade);
    syncShown(layer, material);
    syncCopies(layer);
}

// Gives a layer the effect of the state its element is in
// (surfaceEffectPlaces.js:placeSurfaceEffect), shown at once or fading in
// with fade. A state without one (chosen null) lets the effect of the state
// before fade out and then takes it away. chosen.rest (an effect that
// paints near the pointer at rest, surfaceEffectPlaces.js:stateSurfaceEffect)
// stays at strength 0 for that.
export function syncStateEffect(layer, chosen, {fade = false, blurRadius = 0, content = null} = {}) {
    if (chosen) {
        syncHighlightEffect(layer, chosen, {active: !chosen.rest, fade, blurRadius, content});
        return;
    }
    const material = materials.get(layer);
    if (!material)
        return;
    material.release = true;
    material.effect.setActive(false, material.effect.target.opacity, fade, true);
    syncShown(layer, material);
    syncCopies(layer);
}

// Gives a copy that draws a layer in its place (taskbarCloneHighlight.js)
// the effect of the layer, in the same state.
export function mirrorHighlightEffect(layer, copy) {
    let copies = layerCopies.get(layer);
    if (!copies)
        layerCopies.set(layer, copies = new Set());
    if (!copies.has(copy)) {
        copies.add(copy);
        copy.connect('destroy', () => copies.delete(copy));
    }
    syncCopies(layer);
}

// The effect drawing on a layer, or null.
export function highlightEffectOn(layer) {
    return materials.get(layer)?.effect ?? null;
}

// Takes the effects from every layer, when the extension is disabled.
export function clearHighlightEffects() {
    for (const layer of [...materials.keys()])
        removeMaterial(layer);
    templates.clear();
    downsampleTemplate = null;
    layerPipeline = null;
    clearSources();
}
