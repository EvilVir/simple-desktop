// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// What the Hover and Focus Effects that ask for it get besides the
// backdrop (highlightEffectPaint.js): pointer motion and the desktop
// background. Nothing here runs while no such effect is on a highlight.

import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GLib from 'gi://GLib';
import Graphene from 'gi://Graphene';
import Meta from 'gi://Meta';
import Mtk from 'gi://Mtk';
import Shell from 'gi://Shell';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {fragmentSnippet} from './fragmentSnippets.js';
import {setUniforms} from './pipelineUniforms.js';

// The effects that follow the pointer, told of each move through
// pointerMoved(). The cursor tracker reports moves also while a popup holds
// a grab, which the stage's events do not; before Shell 51 it reports them
// only while asked to track the position.
const pointerEffects = new Set();
let cursorTracker = null;

function cursorTrackerOf() {
    return global.backend.get_cursor_tracker();
}

function pointerMoved() {
    for (const effect of pointerEffects)
        effect.pointerMoved();
}

export function followPointer(effect, follow) {
    if (follow === pointerEffects.has(effect))
        return;
    if (follow) {
        pointerEffects.add(effect);
        if (!cursorTracker) {
            cursorTracker = cursorTrackerOf();
            cursorTracker.track_position?.();
            cursorTracker.connectObject('position-invalidated', pointerMoved, pointerEffects);
        }
        return;
    }
    pointerEffects.delete(effect);
    if (pointerEffects.size === 0 && cursorTracker) {
        cursorTracker.disconnectObject(pointerEffects);
        cursorTracker.untrack_position?.();
        cursorTracker = null;
    }
}

// Whether any effect follows the pointer (for tests).
export function pointerFollowed() {
    return Boolean(cursorTracker);
}

// The pointer in the coordinates of an actor.
export function pointerIn(actor) {
    const [x, y] = global.get_pointer();
    const [ok, localX, localY] = actor.transform_stage_point(x, y);
    return ok ? [localX, localY] : [-1e5, -1e5];
}

// What shows on top at a point of the stage, whether it takes input or not.
// While a banner shows, the message tray lies over the whole work area and
// draws nothing beside the banner: what is below it counts there.
function topActorAt(x, y) {
    const pick = () => global.stage.get_actor_at_pos(Clutter.PickMode.ALL, x, y);
    const top = pick();
    if (top !== Main.messageTray)
        return top;
    Shell.util_set_hidden_from_pick(top, true);
    try {
        return pick();
    } finally {
        Shell.util_set_hidden_from_pick(top, false);
    }
}

// Whether the pointer is on an actor and nothing of another bar, popup or
// tooltip (each a child of the UI group) lies between. A clone over a bar
// that draws an item of it larger, with its highlight beside it, counts as a
// part of the bar.
export function pointerOn(actor) {
    const pointer = pointerIn(actor);
    if (!actor.get_size().every((size, axis) => pointer[axis] >= 0 && pointer[axis] < size))
        return false;
    const {uiGroup} = Main.layoutManager;
    let surface = actor;
    while (surface.get_parent() && surface.get_parent() !== uiGroup)
        surface = surface.get_parent();
    for (let top = topActorAt(...global.get_pointer()); top && top !== uiGroup; top = top.get_parent()) {
        if (top === surface)
            return true;
        if ([top, ...top.get_children()].some(part => part instanceof Clutter.Clone && part.source &&
            surface.contains(part.source)))
            return true;
    }
    return false;
}

// How far, in stage pixels, the pointer is from the box of an actor.
export function pointerDistance(actor) {
    const [x, y] = global.get_pointer();
    const box = actor.get_transformed_extents();
    const dx = Math.max(box.origin.x - x, 0, x - box.origin.x - box.size.width);
    const dy = Math.max(box.origin.y - y, 0, y - box.origin.y - box.size.height);
    return Math.hypot(dx, dy);
}

// The desktop background of each monitor, for the effects that ask for it
// (needs.wallpaper): a background actor of our own at the bottom of the UI
// group, transparent so it never shows, which shares the background of the
// Shell's own (that one is unmapped in the overview). It is drawn once into
// a texture of the whole monitor at its framebuffer resolution, blurred as
// the effects ask, and that texture is kept until the background or the
// monitors change, so a paint only samples it: an effect sees the wallpaper
// well past its own shape, the blur is the same in every paint, and
// nothing draws the background again in each paint. It all lives while any
// effect uses it.
const wallpapers = new Map();
const wallpaperUsers = new Set();
// The largest standard deviation, in texels, the blur passes take; a wider
// blur halves the texture first, as often as it needs.
const MAX_PASS_SIGMA = 3;
// How much smaller than the monitor the blurred texture may stay: at 8 times
// smaller the linear reads of a paint draw it smoothly, past that their
// facets show, so a wider blur is drawn larger again, along cubic B-splines.
const MAX_SHRINK = 8;
// The variance, in texels, those splines add to the blur.
const SPLINE_VARIANCE = 1 / 3;
// How many textures of a monitor stay that no effect drew last: those of an
// effect that paints at two scales (a clone, a zoom) take turns, while each
// step of a dragged Wallpaper blur leaves one no effect asks for again.
const SPARE_TEXTURES = 2;
// How many wallpaper textures were drawn (for tests).
let wallpaperDraws = 0;

const BLUR_PASS = `
    uniform vec2 wallpaper_step;
    uniform float wallpaper_sigma;
`;

// One direction of a Gaussian blur of layer 0, wallpaper_step apart.
const BLUR_PASS_BODY = `
    vec2 uv = cogl_tex_coord0_in.st;
    float reach = ceil(wallpaper_sigma * 3.0);
    vec4 sum = vec4(0.0);
    float weight = 0.0;
    for (int i = -9; i <= 9; i++) {
        float x = float(i);
        if (abs(x) > reach)
            continue;
        float w = exp(-0.5 * x * x / (wallpaper_sigma * wallpaper_sigma));
        sum += texture2D(cogl_sampler0, uv + wallpaper_step * x) * w;
        weight += w;
    }
    cogl_color_out = sum / weight;
`;

const ENLARGE_PASS = `
    uniform vec2 wallpaper_size;
`;

// Layer 0 read along cubic B-splines, with four linear reads.
const ENLARGE_PASS_BODY = `
    vec2 texel = cogl_tex_coord0_in.st * wallpaper_size - 0.5;
    vec2 f = fract(texel);
    texel -= f;
    vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0;
    vec2 w1 = 2.0 / 3.0 - 0.5 * f * f * (2.0 - f);
    vec2 w3 = f * f * f / 6.0;
    vec2 w2 = 1.0 - w0 - w1 - w3;
    vec2 low_weight = w0 + w1;
    vec2 high_weight = w2 + w3;
    vec2 low = (texel - 0.5 + w1 / low_weight) / wallpaper_size;
    vec2 high = (texel + 1.5 + w3 / high_weight) / wallpaper_size;
    cogl_color_out =
        (texture2D(cogl_sampler0, low) * low_weight.x +
            texture2D(cogl_sampler0, vec2(high.x, low.y)) * high_weight.x) * low_weight.y +
        (texture2D(cogl_sampler0, vec2(low.x, high.y)) * low_weight.x +
            texture2D(cogl_sampler0, high) * high_weight.x) * high_weight.y;
`;

function cogl() {
    return (global.stage.context?.get_backend() ?? global.backend).get_cogl_context();
}

function newTarget(width, height) {
    const texture = Cogl.Texture2D.new_with_size(cogl(), width, height);
    const framebuffer = Cogl.Offscreen.new_with_texture(texture);
    framebuffer.allocate();
    framebuffer.orthographic(0, 0, width, height, -1, 100);
    return {texture, framebuffer, width, height};
}

// A pass that draws texture over the whole of target, with a Gaussian
// blur of sigma texels along step (uv) when blur is given, or smoothly
// larger from its size enlarge.
function addPass(node, target, texture, {blur = null, enlarge = null} = {}) {
    const pipeline = Cogl.Pipeline.new(cogl());
    pipeline.set_layer_texture(0, texture);
    pipeline.set_layer_filters(0, Cogl.PipelineFilter.LINEAR, Cogl.PipelineFilter.LINEAR);
    pipeline.set_layer_wrap_mode(0, Cogl.PipelineWrapMode.CLAMP_TO_EDGE);
    pipeline.set_blend('RGBA = ADD (SRC_COLOR, 0)');
    if (blur) {
        pipeline.add_snippet(fragmentSnippet(BLUR_PASS, BLUR_PASS_BODY));
        setUniforms(pipeline, {wallpaper_step: blur.step, wallpaper_sigma: [blur.sigma]});
    } else if (enlarge) {
        pipeline.add_snippet(fragmentSnippet(ENLARGE_PASS, ENLARGE_PASS_BODY));
        setUniforms(pipeline, {wallpaper_size: enlarge});
    }
    const layer = Clutter.LayerNode.new_to_framebuffer(target.framebuffer, layerPipeline());
    const pass = Clutter.PipelineNode.new(pipeline);
    pass.add_texture_rectangle(new Clutter.ActorBox({x1: 0, y1: 0, x2: target.width, y2: target.height}),
        0, 0, 1, 1);
    layer.add_child(pass);
    node.add_child(layer);
}

// The pipeline the layer nodes that draw into a texture take; they draw
// nothing with it.
let layerPipelineCache = null;

function layerPipeline() {
    layerPipelineCache ??= Cogl.Pipeline.new(cogl());
    return layerPipelineCache;
}

function shellBackground(monitor) {
    return Main.layoutManager._bgManagers?.[monitor]?.backgroundActor?.content?.background ?? null;
}

// Lets go of the textures of a monitor no effect drew last, but the few drawn
// latest. The textures are in the order of their last use.
function dropSpareTextures({textures, lastKeys}) {
    const wanted = new Set(lastKeys.values());
    const spare = [...textures.keys()].filter(key => !wanted.has(key));
    for (const key of spare.slice(0, Math.max(0, spare.length - SPARE_TEXTURES)))
        textures.delete(key);
}

// Drops the textures of a monitor and redraws the effects that use them.
function wallpaperChanged(entry) {
    entry.textures.clear();
    for (const user of wallpaperUsers)
        user.queue_repaint();
}

function wallpaperEntry(monitor) {
    let entry = wallpapers.get(monitor);
    const geometry = Main.layoutManager.monitors[monitor];
    const background = shellBackground(monitor);
    if (!geometry || !background)
        return null;
    if (!entry) {
        const content = new Meta.BackgroundContent({meta_display: global.display, monitor});
        const actor = new Meta.BackgroundActor({
            meta_display: global.display, monitor, content, opacity: 0, reactive: false,
        });
        Main.layoutManager.uiGroup.insert_child_below(actor, null);
        // lastKeys: the texture each effect drew last.
        entry = {actor, textures: new Map(), lastKeys: new Map(), geometry: null, manager: null};
        wallpapers.set(monitor, entry);
        // Shell shutdown destroys the UI group with it.
        actor.connect('destroy', () => {
            if (wallpapers.get(monitor) === entry)
                wallpapers.delete(monitor);
        });
    }
    const {actor} = entry;
    // The Shell swaps its background actor when the wallpaper changes.
    const manager = Main.layoutManager._bgManagers[monitor];
    if (entry.manager !== manager) {
        entry.manager?.disconnectObject(actor);
        entry.manager = manager;
        manager.connectObject('changed', () => wallpaperChanged(entry), actor);
    }
    if (actor.content.background !== background) {
        actor.content.background?.disconnectObject?.(actor);
        actor.content.background = background;
        background.connectObject('changed', () => wallpaperChanged(entry), actor);
        entry.textures.clear();
    }
    const {x, y, width, height} = geometry;
    if (entry.geometry?.join() !== [x, y, width, height].join()) {
        entry.geometry = [x, y, width, height];
        actor.set_position(x, y);
        actor.set_size(width, height);
        entry.textures.clear();
    }
    return entry;
}

// Draws the background of a monitor into a texture of scale texels per
// stage pixel and blurs it by blur texels (two standard deviations),
// halving it first while the blur is wider than a pass takes.
function drawWallpaper(node, entry, scale, blur) {
    wallpaperDraws++;
    const [x, y, width, height] = entry.geometry;
    let target = newTarget(Math.max(Math.round(width * scale), 1), Math.max(Math.round(height * scale), 1));
    const matrix = new Graphene.Matrix();
    matrix.init_translate(new Graphene.Point3D({x: -x, y: -y, z: 0}));
    matrix.scale(target.width / width, target.height / height, 1);
    const transform = Clutter.TransformNode.new(matrix);
    transform.add_child(Clutter.ActorNode.new(entry.actor, 255));
    const layer = Clutter.LayerNode.new_to_framebuffer(target.framebuffer, layerPipeline());
    layer.add_child(transform);
    node.add_child(layer);
    let sigma = blur / 2;
    if (sigma < 0.5)
        return target.texture;
    let shrink = 1;
    let enlarged = null;
    while (sigma > MAX_PASS_SIGMA && Math.min(target.width, target.height) > 1) {
        const half = newTarget(Math.ceil(target.width / 2), Math.ceil(target.height / 2));
        addPass(node, half, target.texture);
        target = half;
        sigma /= 2;
        shrink *= 2;
        if (shrink === MAX_SHRINK)
            enlarged = {width: half.width, height: half.height};
    }
    const enlarge = shrink > MAX_SHRINK;
    if (enlarge)
        sigma = Math.sqrt(sigma * sigma - SPLINE_VARIANCE);
    const across = newTarget(target.width, target.height);
    addPass(node, across, target.texture, {blur: {step: [1 / target.width, 0], sigma}});
    const down = newTarget(target.width, target.height);
    addPass(node, down, across.texture, {blur: {step: [0, 1 / target.height], sigma}});
    if (!enlarge)
        return down.texture;
    const large = newTarget(enlarged.width, enlarged.height);
    addPass(node, large, down.texture, {enlarge: [down.width, down.height]});
    return large.texture;
}

// A background actor has no allocation until the next layout and draws
// nothing before it, so the effects paint again then.
let repaintLater = 0;

function repaintAfterLayout() {
    repaintLater ||= global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, () => {
        repaintLater = 0;
        for (const user of wallpaperUsers)
            user.queue_repaint();
        return GLib.SOURCE_REMOVE;
    });
}

// The background actors are made as the first effect starts using them,
// outside a paint, so they are laid out before it paints.
export function useWallpaper(user, used) {
    if (used) {
        wallpaperUsers.add(user);
        Main.layoutManager.monitors.forEach((monitor, index) => wallpaperEntry(index));
        return;
    }
    wallpaperUsers.delete(user);
    if (wallpaperUsers.size === 0) {
        clearWallpapers();
        return;
    }
    for (const entry of wallpapers.values()) {
        if (entry.lastKeys.delete(user))
            dropSpareTextures(entry);
    }
}

function clearWallpapers() {
    if (repaintLater)
        global.compositor.get_laters().remove(repaintLater);
    repaintLater = 0;
    // Their signal connections go with them.
    for (const {actor} of [...wallpapers.values()])
        actor.destroy();
    wallpapers.clear();
}

// The number of background actors alive (for tests).
export function wallpaperCount() {
    return wallpapers.size;
}

// How many wallpaper textures were drawn (for tests).
export function wallpaperDrawCount() {
    return wallpaperDraws;
}

// How many wallpaper textures are kept (for tests).
export function wallpaperTextureCount() {
    return [...wallpapers.values()].reduce((sum, {textures}) => sum + textures.size, 0);
}

// The desktop background of the monitor under a stage rectangle (left, top,
// width, height), blurred by blur texels, in a texture of scale texels per
// stage pixel: {texture, geometry: [x, y, width, height] of the monitor in
// stage pixels}, or null when there is none. A texture not drawn yet is
// drawn by nodes added to node, which paint before what follows them. user is
// the effect that draws it.
export function wallpaperTexture(node, rect, scale, blur, user) {
    const [left, top, width, height] = rect;
    const monitor = global.display.get_monitor_index_for_rect(new Mtk.Rectangle({
        x: Math.floor(left), y: Math.floor(top), width: Math.max(Math.ceil(width), 1),
        height: Math.max(Math.ceil(height), 1)}));
    const entry = monitor >= 0 ? wallpaperEntry(monitor) : null;
    if (!entry)
        return null;
    if (!entry.actor.has_allocation()) {
        repaintAfterLayout();
        return null;
    }
    const key = `${Math.round(scale * 100) / 100}:${blur}`;
    const texture = entry.textures.get(key) ?? drawWallpaper(node, entry, Math.round(scale * 100) / 100, blur);
    entry.textures.delete(key);
    entry.textures.set(key, texture);
    if (entry.lastKeys.get(user) !== key) {
        entry.lastKeys.set(user, key);
        dropSpareTextures(entry);
    }
    return {texture, geometry: entry.geometry};
}

export function clearSources() {
    for (const effect of [...pointerEffects])
        followPointer(effect, false);
    wallpaperUsers.clear();
    clearWallpapers();
    layerPipelineCache = null;
}
