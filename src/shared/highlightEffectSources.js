// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// What the Hover and Focus Effects that ask for it get besides the
// backdrop (highlightEffectPaint.js): pointer motion and the desktop
// background. Nothing here runs while no such effect is on a highlight.

import Clutter from 'gi://Clutter';
import Graphene from 'gi://Graphene';
import Meta from 'gi://Meta';
import Mtk from 'gi://Mtk';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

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

// How far, in stage pixels, the pointer is from the box of an actor.
export function pointerDistance(actor) {
    const [x, y] = global.get_pointer();
    const box = actor.get_transformed_extents();
    const dx = Math.max(box.origin.x - x, 0, x - box.origin.x - box.size.width);
    const dy = Math.max(box.origin.y - y, 0, y - box.origin.y - box.size.height);
    return Math.hypot(dx, dy);
}

// The desktop background of each monitor, drawn into the effects that ask
// for it: a background actor of our own at the bottom of the UI group,
// transparent so it never shows, which shares the background of the
// Shell's own (that one is unmapped in the overview). It lives while any
// effect uses it.
const wallpapers = new Map();
const wallpaperUsers = new Set();

function shellBackground(monitor) {
    return Main.layoutManager._bgManagers?.[monitor]?.backgroundActor?.content?.background ?? null;
}

function wallpaperActor(monitor) {
    let actor = wallpapers.get(monitor);
    const geometry = Main.layoutManager.monitors[monitor];
    const background = shellBackground(monitor);
    if (!geometry || !background)
        return null;
    if (!actor) {
        const content = new Meta.BackgroundContent({meta_display: global.display, monitor});
        actor = new Meta.BackgroundActor({
            meta_display: global.display, monitor, content, opacity: 0, reactive: false,
        });
        Main.layoutManager.uiGroup.insert_child_below(actor, null);
        wallpapers.set(monitor, actor);
    }
    if (actor.content.background !== background)
        actor.content.background = background;
    actor.set_position(geometry.x, geometry.y);
    actor.set_size(geometry.width, geometry.height);
    return actor;
}

export function useWallpaper(user, used) {
    if (used) {
        wallpaperUsers.add(user);
        return;
    }
    wallpaperUsers.delete(user);
    if (wallpaperUsers.size === 0)
        clearWallpapers();
}

function clearWallpapers() {
    for (const actor of wallpapers.values())
        actor.destroy();
    wallpapers.clear();
}

// The number of background actors alive (for tests).
export function wallpaperCount() {
    return wallpapers.size;
}

// Adds to node the drawing of the desktop background below a stage
// rectangle (left, top, width, height) into framebuffer, whose size is
// textureWidth by textureHeight. Returns false when there is no background.
export function addWallpaperNodes(node, framebuffer, rect, textureWidth, textureHeight) {
    const [left, top, width, height] = rect;
    const monitor = global.display.get_monitor_index_for_rect(new Mtk.Rectangle({
        x: Math.floor(left), y: Math.floor(top), width: Math.max(Math.ceil(width), 1),
        height: Math.max(Math.ceil(height), 1)}));
    const actor = monitor >= 0 ? wallpaperActor(monitor) : null;
    if (!actor)
        return false;
    const matrix = new Graphene.Matrix();
    matrix.init_translate(new Graphene.Point3D({x: -left, y: -top, z: 0}));
    matrix.scale(textureWidth / width, textureHeight / height, 1);
    const transform = Clutter.TransformNode.new(matrix);
    node.add_child(transform);
    transform.add_child(Clutter.ActorNode.new(actor, 255));
    return true;
}

export function clearSources() {
    for (const effect of [...pointerEffects])
        followPointer(effect, false);
    wallpaperUsers.clear();
    clearWallpapers();
}
