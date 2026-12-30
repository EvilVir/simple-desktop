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
import {blendModeIndex} from './backgroundBlend.js';
import {HIGHLIGHT_FADE_DURATION} from './highlightFadeDuration.js';
import {
    EFFECT_SHARE,
    EFFECT_TINT,
    EFFECT_TINT_DECLARATIONS,
    WALLPAPER_LAYER,
    effectGlsl,
    lightPass,
} from './highlightEffectGlsl.js';
import {effectDefaults, effectNeeds, effectShare} from './highlightEffects/index.js';
import {
    clearSources,
    followPointer,
    pointerDistance,
    pointerIn,
    pointerOn,
    useWallpaper,
    wallpaperTexture,
} from './highlightEffectSources.js';
import {NEUTRAL_ICON_COLOR} from './iconColor.js';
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
// theme's) paints over it, and the effect's rim pass goes on top. A light
// (overFill) has both passes on top, in one, so it shows on an opaque background
// too. The look and the effect never change each other's opacity. A layer
// with children (an element that draws its highlight itself) has the passes
// on top drawn just before its content instead (HighlightRimEffect), so
// they never paint over icons or labels.

const CORNERS = [St.Corner.TOPLEFT, St.Corner.TOPRIGHT, St.Corner.BOTTOMRIGHT, St.Corner.BOTTOMLEFT];
// How long an effect that is touched (needs.pointer.touch) takes to grow in
// under a pointer that comes onto its layer (pointerOn), and to fade out as
// it leaves.
const TOUCH_DURATION = 150;
// The pointer of an effect whose reach it is past, or that has none.
const FAR = Object.freeze([-1e5, -1e5]);
const NO_FLAT_SIDES = Object.freeze([0, 0, 0, 0]);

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

// The pipeline of a pass of an effect ('material', 'rim', or 'light' for both
// in one): the backdrop copy (material with needs.backdrop) or a white texture
// on layer 0, the wallpaper on its own layer. An effect that can follow the pointer has one
// pipeline for each setting of that.
function template({definition, needs}, pass) {
    const name = `${definition.name}:${pass}:${needs.pointer ? 'follows' : ''}`;
    if (templates.has(name))
        return templates.get(name);
    const pipeline = Cogl.Pipeline.new(cogl());
    if (pass !== 'rim' && needs.backdrop)
        linearLayer(pipeline, 0);
    else
        pipeline.set_layer_texture(0, whiteTexture());
    if (needs.wallpaper)
        linearLayer(pipeline, WALLPAPER_LAYER);
    pipeline.set_blend('RGBA = ADD (SRC_COLOR, DST_COLOR * (1-SRC_COLOR[A]))');
    const tinted = pass === 'material' && !definition.overFill;
    pipeline.add_snippet(fragmentSnippet(
        effectGlsl(needs) + (tinted ? EFFECT_TINT_DECLARATIONS : '') + (definition.declarations ?? ''),
        `${pass === 'light' ? lightPass(definition) : definition[pass]}${EFFECT_SHARE}${tinted ? EFFECT_TINT : ''}`));
    templates.set(name, pipeline);
    return pipeline;
}

// The effect keeps a copy of the template for each pass and gives it the
// textures and uniforms of each paint, instead of a copy in every paint.
// Each set of textured layers has its own copy, so a layer a paint leaves
// out (the wallpaper while there is none) is as in the template, and so are
// the uniforms only such a paint sets.
function passNode(effect, pass, values, box, textures) {
    const passTemplate = template(effect, pass);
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

// The passes of an effect that draw over the look of its layer.
function overLookPasses({material, rim, overFill}) {
    if (overFill && material)
        return [rim ? 'light' : 'material'];
    return rim ? ['rim'] : [];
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

// The pipeline the layer nodes that draw into a texture take; they draw
// nothing with it.
let layerPipeline = null;

function framebufferPipeline() {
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

function backdropOffscreen(current, width, height) {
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

// The tint of a style key (stylePlaces.js:backgroundTint) as the shader takes
// it, with the color of the icon where the style asks for it.
function drawnTint(tint, dominant) {
    if (!tint)
        return null;
    const end = ({color, icon}) => {
        const [red, green, blue] = icon ? dominant?.() ?? NEUTRAL_ICON_COLOR : color;
        return [red / 255, green / 255, blue / 255, color[3]];
    };
    const radians = tint.angle * Math.PI / 180;
    return {mode: blendModeIndex(tint.mode), start: end(tint.start), end: end(tint.end),
        direction: [Math.sin(radians), -Math.cos(radians)], midpoint: tint.midpoint / 100};
}

function clearTint(tint) {
    return {...tint, start: [...tint.start.slice(0, 3), 0], end: [...tint.end.slice(0, 3), 0]};
}

class HighlightEffect extends Clutter.Effect {
    static {
        GObject.registerClass(this);
    }

    constructor(definition) {
        super();
        this.definition = definition;
        // The values of the effect's options, by name, and what the base
        // provides with them.
        this.options = effectDefaults(definition);
        this.needs = effectNeeds(definition, this.options);
        this._blurRadius = 0;
        // The sides without an edge (highlightEffectGlsl.js:effect_flat).
        this.flat = NO_FLAT_SIDES;
        // How much of the effect shows: 1 while the highlight is in a
        // hover, pressed or focused state, fading to 0 when it leaves it.
        this.strength = 0;
        // How much of what it paints near the pointer at rest shows: 0 once
        // its element is in a state without the effect.
        this._presence = 1;
        // What the last sync asked for, which a fade is on its way to.
        this.target = {strength: 0, presence: 1};
        // The background the material draws (drawnTint), or null, and the
        // one a fade is on its way to.
        this._tint = null;
        this.tint = null;
        this._tintTimeline = null;
        // Whether the pointer is within the reach of an effect that paints
        // at rest near it (needs.pointer.reach).
        this.near = false;
        // The pointer the last paint drew, how far the pointer is on the
        // layer (0 to 1, needs.pointer.touch) and whether it is.
        this._pointer = FAR;
        this.touch = 0;
        this._touched = false;
        this._touchTimeline = null;
        // The idle that looks where the pointer is, and whether the next
        // paint asks for it.
        this._lookId = 0;
        this._looks = false;
        this._follows = false;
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
        const needs = effectNeeds(this.definition, options);
        if (Boolean(needs.pointer) !== Boolean(this.needs.pointer)) {
            this.pipelines.clear();
            this.near = false;
        }
        this.needs = needs;
        this._syncPaintVolume();
        this.queue_repaint();
    }

    // Goes on from the material the state before drew on the layer, where one
    // of the two draws the background: from nothing, that would come back
    // with the effect, and what is behind the layer would flash through.
    takeOver(before) {
        this.strength = before.strength;
        this.tint = this._tint = before._tint;
    }

    // Gives the material the background it draws, at once or fading there as
    // the fill of a layer does. Another mode takes over at once.
    setTint(tint, fade) {
        if (JSON.stringify(tint) === JSON.stringify(this.tint))
            return;
        this.tint = tint;
        this._tintTimeline?.stop();
        this._tintTimeline = null;
        this.queue_repaint();
        const actor = this.get_actor();
        if (!fade || !(this.strength > 0) || !actor?.mapped || !St.Settings.get().enable_animations ||
            !HIGHLIGHT_FADE_DURATION) {
            this._tint = tint;
            return;
        }
        const from = this._tint ?? clearTint(tint);
        const to = tint ?? clearTint(from);
        const timeline = this._tintTimeline = new Clutter.Timeline({actor, duration: HIGHLIGHT_FADE_DURATION});
        const mix = (first, second) => first.map((value, index) =>
            value + (second[index] - value) * timeline.get_progress());
        const step = () => {
            this._tint = {...to, start: mix(from.start, to.start), end: mix(from.end, to.end)};
            this.queue_repaint();
        };
        step();
        timeline.connect('new-frame', step);
        timeline.connect('completed', () => {
            this._tintTimeline = null;
            this._tint = tint;
            this.queue_repaint();
        });
        timeline.start();
    }

    // Shows the effect while active, at once or fading there. A released one
    // also stops painting near the pointer.
    setActive(active, fade, released = false) {
        const target = {strength: active ? 1 : 0, presence: released ? 0 : 1};
        if (this.target.strength === target.strength && this.target.presence === target.presence)
            return;
        this.target = target;
        this._timeline?.stop();
        this._timeline = null;
        const actor = this.get_actor();
        const shown = this.strength > 0 || active || this.near;
        if (!fade || !shown || !actor?.mapped || !St.Settings.get().enable_animations || !HIGHLIGHT_FADE_DURATION) {
            this.strength = target.strength;
            this._presence = target.presence;
            this._syncPaintVolume();
            this.queue_repaint();
            this.changed?.();
            return;
        }
        const from = {strength: this.strength, presence: this._presence};
        const timeline = new Clutter.Timeline({actor, duration: HIGHLIGHT_FADE_DURATION});
        timeline.connect('new-frame', () => {
            const progress = timeline.get_progress();
            this.strength = from.strength + (target.strength - from.strength) * progress;
            this._presence = from.presence + (target.presence - from.presence) * progress;
            this.queue_repaint();
        });
        timeline.connect('completed', () => {
            if (this._timeline !== timeline)
                return;
            this._timeline = null;
            this.strength = target.strength;
            this._presence = target.presence;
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
        const follows = Boolean(this.needs.pointer && actor?.mapped) && (shown || this.reach > 0);
        followPointer(this, follows);
        // The pointer may rest near the layer already: the first paint, with
        // the layer in its place, looks for it once.
        if (follows !== this._follows) {
            this._follows = this._looks = follows;
            if (follows)
                this.queue_repaint();
            else
                this._endLook();
        }
        if (!follows || !this.needs.pointer.touch)
            this._endTouch();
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
        if (!this.painting)
            return;
        if (this.needs.pointer.touch) {
            this._setTouched(pointerOn(actor));
            if (!this._touched)
                return;
        }
        // One that rests, or moves past what the effect draws, changes nothing.
        if (this._pointerOn(actor).some((value, axis) => value !== this._pointer[axis]))
            this.queue_repaint();
    }

    // The pointer the effect draws, in layer pixels: held on the layer, or
    // far away past the reach.
    _pointerOn(actor) {
        const {held, reach} = this.needs.pointer;
        const pointer = pointerIn(actor);
        const nearest = actor.get_size().map((size, axis) => Math.min(Math.max(pointer[axis], 0), size));
        if (held)
            return nearest;
        return reach && Math.hypot(pointer[0] - nearest[0], pointer[1] - nearest[1]) > reach ? FAR : pointer;
    }

    // The pointer came onto the layer or left it: the effect fades there from
    // where it is, or at once without animations.
    _setTouched(touched) {
        if (touched === this._touched)
            return;
        this._touched = touched;
        this._touchTimeline?.stop();
        this._touchTimeline = null;
        const actor = this.get_actor();
        const [from, to] = [this.touch, touched ? 1 : 0];
        const settings = St.Settings.get();
        const reduced = St.ReducedMotion !== undefined && settings.reducedMotion === St.ReducedMotion.REDUCE;
        if (!settings.enable_animations || reduced) {
            this.touch = to;
            this.queue_repaint();
            return;
        }
        const timeline = new Clutter.Timeline({
            actor, duration: TOUCH_DURATION, progress_mode: Clutter.AnimationMode.EASE_IN_OUT_QUAD,
        });
        timeline.connect('new-frame', () => {
            this.touch = from + (to - from) * timeline.get_progress();
            this.queue_repaint();
        });
        timeline.connect('completed', () => {
            this.touch = to;
            this._touchTimeline = null;
            this.queue_repaint();
        });
        this._touchTimeline = timeline;
        timeline.start();
    }

    // A layer that opens or moves under a resting pointer finds it by its
    // own paint, and so does one that something opens over or leaves, as that
    // redraws the layer. The paint must not start anything itself.
    _checkTouch(actor) {
        if (this._touched || pointerDistance(actor) <= 0)
            this._look();
    }

    _look() {
        this._looks = false;
        this._lookId ||= GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
            this._lookId = 0;
            this.pointerMoved();
            return GLib.SOURCE_REMOVE;
        });
    }

    _endLook() {
        if (this._lookId)
            GLib.source_remove(this._lookId);
        this._lookId = 0;
    }

    _endTouch() {
        this._touchTimeline?.stop();
        this._touchTimeline = null;
        this._touched = false;
        this.touch = 0;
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

    vfunc_paint_node(node, paintContext, flags) {
        const actor = this.get_actor();
        const [width, height] = actor.get_size();
        const framebuffer = paintContext.get_framebuffer();
        this._pendingRim = null;
        if (this._looks)
            this._look();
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
        const values = {
            effect_size: [width, height],
            effect_flat: this.flat,
            effect_radii: CORNERS.map(corner => Math.min(theme.get_border_radius(corner), width / 2, height / 2)),
            effect_opacity: [opacity * this.strength],
            effect_strength: [this.strength],
            effect_paint_opacity: [opacity * this._presence],
            effect_share: [effectShare(definition, this.options)],
            effect_scale: [scale],
            ...definition.uniforms?.({metrics, scale, options: this.options, blurRadius: this._blurRadius}),
        };
        if (!definition.overFill) {
            values.effect_tint_mode = [this._tint?.mode ?? 0];
            if (this._tint) {
                values.effect_tint_start = this._tint.start;
                values.effect_tint_end = this._tint.end;
                values.effect_tint_direction = this._tint.direction;
                values.effect_tint_midpoint = [this._tint.midpoint];
            }
        }
        const textures = [];
        if (needs.backdrop)
            textures.push([0, this._addBackdrop(node, actor, paintContext, framebuffer, start, end, margin, scale,
                values, metrics.downsample)]);
        if (needs.pointer) {
            values.effect_pointer = this._pointer = this._pointerOn(actor);
            if (needs.pointer.touch) {
                values.effect_touch = [this.touch];
                this._checkTouch(actor);
            }
        }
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

        const box = new Clutter.ActorBox({x1: 0, y1: 0, x2: width, y2: height});
        if (!definition.overFill)
            node.add_child(passNode(this, 'material', values, box, textures));

        // A layer with content: the passes over its look go before the
        // content, as on the childless layers below the content.
        const passes = overLookPasses(definition);
        const content = passes.length ? this._contentActor(actor) : null;
        this.rimOwner = null;
        if (content) {
            // The children paint after this returns, when the nodes do.
            this._pendingRim = {layer: actor, owner: content, passes, values, textures: rimTextures};
            super.vfunc_paint_node(node, paintContext, flags);
            return;
        }

        super.vfunc_paint_node(node, paintContext, flags);
        // Content that shows but cannot take the passes would lie below them.
        if (!passes.length || actor.get_n_children() > 0)
            return;
        this.rimOwner = actor;
        for (const pass of passes)
            node.add_child(passNode(this, pass, values, box, rimTextures));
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
        this._tintTimeline?.stop();
        this._tintTimeline = null;
        this.syncSources(null, false);
    }
}

// Draws the passes of an effect over the look (overLookPasses) on a layer
// with content, in the shape of the layer, before the actor it is on (the content) paints.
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
            const box = new Clutter.ActorBox({
                x1: corners[0][0], y1: corners[0][1], x2: corners[1][0], y2: corners[1][1],
            });
            for (const pass of pending.passes)
                node.add_child(passNode(this._material, pass, pending.values, box, pending.textures));
            this._material.rimOwner = actor;
        }
        super.vfunc_paint_node(node, paintContext, flags);
    }
}

// Gives the children of a layer, or the content actor of its effect, the
// effect that draws the rim before them.
function syncRims(layer, material, enabled = true) {
    const content = material.effect.content;
    const wanted = new Set(!enabled || !overLookPasses(material.effect.definition).length ? []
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
// The materials that fade out under the effect of the state after theirs
// (leaveMaterial), by layer.
const leavingMaterials = new Map();

// The copies that draw a layer in its place (mirrorHighlightEffect), while
// they live. They sync by themselves only when the layer moves or restyles,
// so the layer gives them every change of its effect: a state often differs
// from the one before only in its effect (audit item N15: a pressed folder
// item drew none, as its enlarged copy took only the effect it began with).
const layerCopies = new WeakMap();

function syncCopies(layer, fade = false) {
    const effect = materials.get(layer)?.effect;
    for (const copy of layerCopies.get(layer) ?? []) {
        syncHighlightEffect(copy, effect ? {definition: effect.definition, options: effect.options} : null, {
            active: effect?.target.strength === 1,
            blurRadius: effect?._blurRadius ?? 0,
            tint: effect?.tint ?? null,
            fadeTint: fade,
        });
    }
}

function syncShown(layer, material) {
    const {effect} = material;
    // A state without an effect lets the effect of the state before fade
    // out, and then takes it away, also near the pointer (syncStateEffect).
    if (material.release && !effect.busy) {
        removeMaterial(layer, material);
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

function removeMaterial(layer, material = materials.get(layer)) {
    if (!material)
        return;
    const current = materials.get(layer) === material;
    if (current)
        materials.delete(layer);
    else if (leavingMaterials.get(layer) === material)
        leavingMaterials.delete(layer);
    else
        // Without a fade, setActive already removed it through changed.
        // Releasing its redirects twice would restore the bar's cache.
        return;
    layer.disconnectObject(material);
    material.effect.changed = null;
    leaveRepairs(material.effect);
    material.held?.forEach(releaseCachingRedirect);
    material.effect.syncSources(null, false);
    syncRims(layer, material, false);
    // A destroyed actor already let go of its effects.
    if (material.effect.get_actor() === layer)
        layer.remove_effect(material.effect);
    if (current)
        syncCopies(layer);
}

// A material that draws the background of its style fades out under the light
// of the next state, while the fill of that state fades in.
function leaveMaterial(layer, material) {
    if (leavingMaterials.has(layer))
        removeMaterial(layer, leavingMaterials.get(layer));
    materials.delete(layer);
    leavingMaterials.set(layer, material);
    material.release = true;
    material.effect.setActive(false, true, true);
}

// Back in the state of a material that is on its way out, it goes on from
// there.
function returningMaterial(layer, definition) {
    const material = leavingMaterials.get(layer);
    if (!material || material.effect.definition !== definition)
        return null;
    leavingMaterials.delete(layer);
    materials.set(layer, material);
    return material;
}

// Gives a highlight layer a surface effect, or takes it away at once with
// chosen null. chosen is {definition, options, tint}: a module of
// highlightEffects/index.js, the values of its options by name and the
// background it draws itself, if any (surfaceEffectPlaces.js:
// placeSurfaceEffect reads them), and flat its sides without an edge
// (panelGeometry.js:panelFlatSides); dominant gives the color of the icon to
// that background, tint one already drawn (for a copy, whose tint alone fades,
// with fadeTint). The effect
// shows while active (the highlight is in a hover, pressed, focused or open
// state) and fades with fade. blurRadius is the blur of the style the layer
// draws, 0 for none. content is the actor the rim of a layer with children
// goes before, when it is not the first shown child. The material draws
// under the gradient of the layer on every element, so a style looks the
// same on all.
export function syncHighlightEffect(layer, chosen, {
    active = false, fade = false, blurRadius = 0, content = null, dominant = null,
    tint = drawnTint(chosen?.tint, dominant), fadeTint = fade,
} = {}) {
    let material = materials.get(layer);
    let before = null;
    if (material && material.effect.definition !== chosen?.definition) {
        before = material.effect;
        if (fade && before._tint && chosen?.definition.overFill)
            leaveMaterial(layer, material);
        else
            removeMaterial(layer);
        material = returningMaterial(layer, chosen?.definition);
    }
    if (!chosen) {
        if (leavingMaterials.has(layer))
            removeMaterial(layer, leavingMaterials.get(layer));
        return;
    }
    const {definition} = chosen;
    if (!material) {
        material = {effect: new HighlightEffect(definition), held: null, rims: new Map()};
        material.effect.changed = () => syncShown(layer, material);
        materials.set(layer, material);
        addPainter(layer, `simple-taskbar-${definition.name}-material`, material.effect, PAINT_LEVEL.EFFECT);
        layer.connectObject(
            'notify::mapped', () => syncShown(layer, material),
            'notify::opacity', () => syncShown(layer, material),
            'destroy', () => removeMaterial(layer, material),
            'child-added', () => syncRims(layer, material),
            'child-removed', () => syncRims(layer, material),
            material);
        if (active && before && !before.definition.overFill && !definition.overFill && (before._tint || tint))
            material.effect.takeOver(before);
    }
    const flat = chosen.flat ?? NO_FLAT_SIDES;
    if (material.effect.content !== content || material.effect.flat.some((side, i) => side !== flat[i])) {
        material.effect.content = content;
        material.effect.flat = flat;
        material.effect.queue_repaint();
    }
    material.release = false;
    const options = {...effectDefaults(definition), ...chosen.options};
    syncRims(layer, material);
    material.effect.setBlur(blurRadius);
    material.effect.setOptions(options);
    material.effect.setTint(tint, fadeTint);
    material.effect.setActive(active, fade);
    syncShown(layer, material);
    syncCopies(layer, fadeTint);
}

// Gives a layer the effect of the state its element is in
// (surfaceEffectPlaces.js:placeSurfaceEffect), shown at once or fading in
// with fade. A state without one (chosen null) lets the effect of the state
// before fade out and then takes it away. chosen.rest (an effect that
// paints near the pointer at rest, surfaceEffectPlaces.js:stateSurfaceEffect)
// stays at strength 0 for that.
export function syncStateEffect(layer, chosen, {fade = false, blurRadius = 0, content = null, dominant = null} = {}) {
    if (chosen) {
        syncHighlightEffect(layer, chosen, {active: !chosen.rest, fade, blurRadius, content, dominant});
        return;
    }
    const material = materials.get(layer);
    if (!material)
        return;
    material.release = true;
    material.effect.setActive(false, fade, true);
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
    for (const active of [materials, leavingMaterials]) {
        for (const [layer, material] of [...active])
            removeMaterial(layer, material);
    }
    templates.clear();
    downsampleTemplate = null;
    layerPipeline = null;
    clearSources();
}
