// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

import {panelPosition} from '../shared/panelPositionUtils.js';
import {findHighlightClone} from './highlightCloneRegistry.js';
import {ActorGeometryWatch, PointerReachArea, actorShown, stageRect} from './pointerReachArea.js';

// How far an item reaches along the bar into the gap to its neighbour: half
// the gap, at most this many pixels, so an empty stretch of the bar stays
// empty.
const MAX_ALONG_REACH = 16;

// The keys that make a bar float.
const FLOATING_KEYS = [
    'taskbar-floating', 'taskbar-dynamic-floating', 'taskbar-dynamic',
    'dock-floating', 'dock-panel-mode-floating', 'dock-panel-mode',
];

// A button replaced by a hover clone (Magnify) has its source opacity set to 0
// while the clone still paints it on screen.
function itemShown(actor) {
    if (actorShown(actor))
        return true;
    return Boolean(actor?.mapped) && actor.width > 0 && actor.height > 0 &&
        actorShown(findHighlightClone(actor)?.clone);
}

// The clickable items of a bar: the outermost buttons and panel menu
// buttons in it (app buttons, folders, the Start button, menus, tray
// items, the clock, the system menu, Show desktop).
export function barItems(bar) {
    const items = [];
    const walk = actor => {
        if (!actor.visible)
            return;
        if (actor !== bar && actor.reactive && (actor instanceof St.Button || actor instanceof PanelMenu.Button)) {
            if (itemShown(actor))
                items.push(actor);
            return;
        }
        actor.get_children().forEach(walk);
    };
    walk(bar);
    return items;
}

// The part of an item along the bar that shows: the actors that clip it,
// such as the scrolling taskbar, cut it. While a hover clone magnifies the
// item, its visual span extends to the clone's edges on any unclipped side.
function shownAlong(item, bar, vertical, barSpan) {
    const rect = stageRect(item);
    const [rawStart, rawEnd] = vertical ? [rect.y1, rect.y2] : [rect.x1, rect.x2];
    let [start, end] = [rawStart, rawEnd];
    for (let actor = item.get_parent(); actor && actor !== bar.get_parent(); actor = actor.get_parent()) {
        if (!actor.clip_to_allocation && !actor.has_clip)
            continue;
        const clip = stageRect(actor);
        start = Math.max(start, vertical ? clip.y1 : clip.x1);
        end = Math.min(end, vertical ? clip.y2 : clip.x2);
    }
    const clone = findHighlightClone(item)?.clone;
    const cloneRect = actorShown(clone) ? stageRect(clone) : null;
    const [cloneStart, cloneEnd] = cloneRect
        ? vertical ? [cloneRect.y1, cloneRect.y2] : [cloneRect.x1, cloneRect.x2]
        : [start, end];
    const visualStart = start > rawStart ? start : Math.max(barSpan[0], Math.min(start, cloneStart));
    const visualEnd = end < rawEnd ? end : Math.min(barSpan[1], Math.max(end, cloneEnd));
    return {rect, cloneRect, start, end, visualStart, visualEnd};
}

function alongBounds(items, index) {
    const {start, end, visualStart, visualEnd} = items[index];
    const prev = index > 0 ? items[index - 1] : null;
    const next = index < items.length - 1 ? items[index + 1] : null;
    let alongStart = visualStart;
    if (prev) {
        const gap = visualStart - prev.visualEnd;
        alongStart = gap > 0
            ? Math.max(prev.end, visualStart - Math.min(gap / 2, MAX_ALONG_REACH))
            : Math.max(prev.end, Math.min(start, (prev.visualEnd + visualStart) / 2));
    }
    let alongEnd = visualEnd;
    if (next) {
        const gap = next.visualStart - visualEnd;
        alongEnd = gap > 0
            ? Math.min(next.start, visualEnd + Math.min(gap / 2, MAX_ALONG_REACH))
            : Math.min(next.start, Math.max(end, (visualEnd + next.visualStart) / 2));
    }
    return [alongStart, alongEnd];
}

function makeRect(target, vertical, along, cross) {
    if (along[1] <= along[0] || cross[1] <= cross[0])
        return [];
    return [vertical
        ? {target, x: cross[0], y: along[0], width: cross[1] - cross[0], height: along[1] - along[0]}
        : {target, x: along[0], y: cross[0], width: along[1] - along[0], height: cross[1] - cross[0]}];
}

// The rectangles between the items of a bar and the screen edge it lies
// on: each item takes the stretch of the edge beyond it, and half the gap
// to a neighbour (MAX_ALONG_REACH at most), from its own outer side to the
// edge. When a hover clone magnifies and lifts an item, its wings between
// the lifted clone and the button's outer side also reach the item. Stage
// coordinates.
export function edgeReaches(bar, edge, monitor) {
    const vertical = edge === 'left' || edge === 'right';
    const barRect = stageRect(bar);
    const barSpan = vertical ? [barRect.y1, barRect.y2] : [barRect.x1, barRect.x2];
    const items = barItems(bar).map(item => ({item, ...shownAlong(item, bar, vertical, barSpan)}))
        .filter(({start, end}) => end > start)
        .sort((a, b) => a.start - b.start);
    const screen = {
        top: monitor.y, bottom: monitor.y + monitor.height,
        left: monitor.x, right: monitor.x + monitor.width,
    }[edge];
    return items.flatMap(({item, rect, cloneRect, start, end}, index) => {
        const [alongStart, alongEnd] = alongBounds(items, index);
        const cross = {
            top: [screen, rect.y1], bottom: [rect.y2, screen],
            left: [screen, rect.x1], right: [rect.x2, screen],
        }[edge];
        const rects = makeRect(item, vertical, [alongStart, alongEnd], cross);
        if (cloneRect) {
            const wingCross = {
                top: [rect.y1, Math.min(rect.y2, cloneRect.y1)],
                bottom: [Math.max(rect.y1, cloneRect.y2), rect.y2],
                left: [rect.x1, Math.min(rect.x2, cloneRect.x1)],
                right: [Math.max(rect.x1, cloneRect.x2), rect.x2],
            }[edge];
            rects.push(
                ...makeRect(item, vertical, [alongStart, start], wingCross),
                ...makeRect(item, vertical, [end, alongEnd], wingCross)
            );
        }
        return rects;
    });
}

// The edge a bar lies on, while it touches it: null while it floats, is
// hidden or slid away.
function touchedEdge(bar, settings, floating) {
    if (floating() || !actorShown(bar))
        return null;
    const monitor = Main.layoutManager.findMonitorForActor(bar);
    if (!monitor)
        return null;
    const edge = panelPosition(settings);
    const rect = stageRect(bar);
    const inside = rect.x1 >= monitor.x - 1 && rect.y1 >= monitor.y - 1 &&
        rect.x2 <= monitor.x + monitor.width + 1 && rect.y2 <= monitor.y + monitor.height + 1;
    const touches = {
        top: Math.abs(rect.y1 - monitor.y) <= 1,
        bottom: Math.abs(rect.y2 - (monitor.y + monitor.height)) <= 1,
        left: Math.abs(rect.x1 - monitor.x) <= 1,
        right: Math.abs(rect.x2 - (monitor.x + monitor.width)) <= 1,
    }[edge];
    return inside && touches ? {edge, monitor, rect} : null;
}

// Extend the reach area to the monitor edge on the bar's edge so a 1 px
// tolerance in touchedEdge never leaves the outermost pixel row uncovered.
function areaBounds({edge, monitor, rect}) {
    const x1 = edge === 'left' ? Math.min(rect.x1, monitor.x) : rect.x1;
    const y1 = edge === 'top' ? Math.min(rect.y1, monitor.y) : rect.y1;
    const x2 = edge === 'right' ? Math.max(rect.x2, monitor.x + monitor.width) : rect.x2;
    const y2 = edge === 'bottom' ? Math.max(rect.y2, monitor.y + monitor.height) : rect.y2;
    return {x: x1, y: y1, width: x2 - x1, height: y2 - y1};
}

// Hover and click from the screen edge for every item of a bar that lies on
// it, through an invisible area over the bar (pointerReachArea.js): a
// pointer pushed against the edge beyond an item hovers and clicks that
// item. Nothing changes while the bar floats. The items keep their look
// and size.
export class BarEdgeReach {
    constructor({bar, settings, floating}) {
        this._bar = bar;
        this._settings = settings;
        this._floating = floating;
        this._edge = null;
        this._area = new PointerReachArea('simple-taskbar-edge-reach', () => this._reaches());
        this._watch = new ActorGeometryWatch(() => this._sync());
        this._watch.watch(bar);
        for (const key of ['panel-position', ...FLOATING_KEYS])
            settings.connectObject(`changed::${key}`, () => this._watch.queue(), this);
    }

    // For tests.
    get area() {
        return this._area;
    }

    destroy() {
        this._settings.disconnectObject(this);
        this._watch.destroy();
        this._area.destroy();
        this._bar = null;
        this._settings = null;
    }

    _sync() {
        // The watch lets go of a destroyed bar.
        const bar = this._watch.actor;
        this._edge = bar ? touchedEdge(bar, this._settings, this._floating) : null;
        this._area.setBounds(this._edge ? areaBounds(this._edge) : null);
    }

    _reaches() {
        return this._edge ? edgeReaches(this._bar, this._edge.edge, this._edge.monitor) : [];
    }
}
