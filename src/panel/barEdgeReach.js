// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

import {panelPosition} from '../shared/panelPositionUtils.js';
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

// The clickable items of a bar: the outermost buttons and panel menu
// buttons in it (app buttons, folders, the Start button, menus, tray
// items, the clock, the system menu, Show desktop).
export function barItems(bar) {
    const items = [];
    const walk = actor => {
        if (!actor.visible)
            return;
        if (actor !== bar && actor.reactive && (actor instanceof St.Button || actor instanceof PanelMenu.Button)) {
            if (actorShown(actor))
                items.push(actor);
            return;
        }
        actor.get_children().forEach(walk);
    };
    walk(bar);
    return items;
}

// The part of an item along the bar that shows: the actors that clip it,
// such as the scrolling taskbar, cut it.
function shownAlong(item, bar, vertical) {
    const rect = stageRect(item);
    let [start, end] = vertical ? [rect.y1, rect.y2] : [rect.x1, rect.x2];
    for (let actor = item.get_parent(); actor && actor !== bar.get_parent(); actor = actor.get_parent()) {
        if (!actor.clip_to_allocation && !actor.has_clip)
            continue;
        const clip = stageRect(actor);
        start = Math.max(start, vertical ? clip.y1 : clip.x1);
        end = Math.min(end, vertical ? clip.y2 : clip.x2);
    }
    return {rect, start, end};
}

// The rectangles between the items of a bar and the screen edge it lies
// on: each item takes the stretch of the edge beyond it, and half the gap
// to a neighbour (MAX_ALONG_REACH at most), from its own outer side to the
// edge. Stage coordinates.
export function edgeReaches(bar, edge, monitor) {
    const vertical = edge === 'left' || edge === 'right';
    const items = barItems(bar).map(item => ({item, ...shownAlong(item, bar, vertical)}))
        .filter(({start, end}) => end > start)
        .sort((a, b) => a.start - b.start);
    const screen = {
        top: monitor.y, bottom: monitor.y + monitor.height,
        left: monitor.x, right: monitor.x + monitor.width,
    }[edge];
    return items.flatMap(({item, rect, start, end}, index) => {
        const before = index > 0 ? Math.max(0, start - items[index - 1].end) : 0;
        const after = index < items.length - 1 ? Math.max(0, items[index + 1].start - end) : 0;
        const along = [start - Math.min(before / 2, MAX_ALONG_REACH), end + Math.min(after / 2, MAX_ALONG_REACH)];
        const cross = {
            top: [screen, rect.y1], bottom: [rect.y2, screen],
            left: [screen, rect.x1], right: [rect.x2, screen],
        }[edge];
        if (cross[1] <= cross[0])
            return [];
        return [vertical
            ? {target: item, x: cross[0], y: along[0], width: cross[1] - cross[0], height: along[1] - along[0]}
            : {target: item, x: along[0], y: cross[0], width: along[1] - along[0], height: cross[1] - cross[0]}];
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
        const rect = this._edge?.rect;
        this._area.setBounds(rect ? {x: rect.x1, y: rect.y1, width: rect.x2 - rect.x1, height: rect.y2 - rect.y1} : null);
    }

    _reaches() {
        return this._edge ? edgeReaches(this._bar, this._edge.edge, this._edge.monitor) : [];
    }
}
