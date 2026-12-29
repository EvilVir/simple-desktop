// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import Shell from 'gi://Shell';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {extentsRect} from '../popupMenuUtils.js';
import {TaskbarCloneHighlight} from './taskbarCloneHighlight.js';

// The copy that draws each icon face, and what gives the icon back to its slot.
// A popup and its replacement can both be on stage while the first fades.
const tops = new WeakMap();

// Only the icon crosses the popup. The slot (including a magnified copy of
// it) keeps painting the highlight and running indicator underneath.
export function createIconTop(item, reactive) {
    const source = item._taskbarIconFace;
    const top = new St.Widget({layout_manager: new Clutter.FixedLayout(), reactive});
    const clone = new Clutter.Clone({source, reactive: false});
    top.add_child(clone);
    Main.uiGroup.add_child(top);

    // Clutter.Clone paints its source even at zero opacity. Hide that face
    // inside all lower copies, including a clone of the icon container.
    const previous = tops.get(source);
    if (previous) {
        previous.release();
        previous.top.hide();
    }
    source.opacity = 0;
    const highlight = new TaskbarCloneHighlight({
        clone, container: top, source, badge: item._taskbarNotificationBadge, abovePopup: true,
    });
    // The item is looked up from the topmost actor under the pointer, reactive
    // or not: only a copy that handles input may be found there, as a whole.
    for (const actor of reactive ? top.get_children() : [top])
        Shell.util_set_hidden_from_pick(actor, true);
    let released = false;
    const release = () => {
        if (released)
            return;
        released = true;
        source.disconnectObject(top);
        highlight.destroy();
        tops.delete(source);
        source.opacity = 255;
    };
    tops.set(source, {top, release});
    source.connectObject('destroy', release, top);
    top.connect('destroy', release);
    return top;
}

const drawsIcon = top => tops.get(top.get_first_child()?.source)?.top === top;

// A copy that lives on hidden, as while it is dragged, gives the icon back.
export function releaseIconTop(top) {
    if (drawsIcon(top))
        tops.get(top.get_first_child().source).release();
    top.hide();
}

// Set the clone size explicitly. A bind constraint only sizes the allocation,
// and placing the badge can invalidate it before the label is positioned.
export function positionIconTop(top, {x1, y1, x2, y2}) {
    const clone = top.get_first_child();
    if (!clone.source?.mapped || !drawsIcon(top) ||
        ![x1, y1, x2, y2].every(Number.isFinite)) {
        top.hide();
        return;
    }
    top.set_position(x1, y1);
    top.set_size(x2 - x1, y2 - y1);
    clone.set_size(x2 - x1, y2 - y1);
    top.show();
}

function intersects(a, b) {
    return a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;
}

// A badge can reach the box even when the icon itself stops short. Map
// its corners through the same enlargement as the icon.
function overlaps(item, rect, box) {
    if (intersects(rect, box))
        return true;

    const badge = item._taskbarNotificationBadge;
    if (!badge?.mapped)
        return false;

    const icon = extentsRect(item._taskbarIconContainer);
    const scaleX = (rect.x2 - rect.x1) / (icon.x2 - icon.x1);
    const scaleY = (rect.y2 - rect.y1) / (icon.y2 - icon.y1);
    const bounds = extentsRect(badge);
    return intersects(box, {
        x1: rect.x1 + (bounds.x1 - icon.x1) * scaleX,
        y1: rect.y1 + (bounds.y1 - icon.y1) * scaleY,
        x2: rect.x1 + (bounds.x2 - icon.x1) * scaleX,
        y2: rect.y1 + (bounds.y2 - icon.y1) * scaleY,
    });
}

// A scrolled-away cell is still mapped but has nothing to lift.
function outsideScrollView(item) {
    for (let actor = item.get_parent(); actor; actor = actor.get_parent()) {
        if (actor instanceof St.ScrollView && !intersects(extentsRect(item), extentsRect(actor)))
            return true;
    }
    return false;
}

// The copies go right above the popup, those of the neighbours below the
// hovered one.
export function stackIconTop(owner, top, popup) {
    Main.uiGroup.set_child_above_sibling(top, popup);
    for (const copy of owner.iconNeighbours?.values() ?? [])
        Main.uiGroup.set_child_below_sibling(copy, top);
}

// A wide preview can cut through neighbouring icons too. Keep their copies
// below the hovered one and leave input with the original buttons.
export function syncNeighbours(owner, top, popup, items, iconRect) {
    if (!popup.mapped || !top.visible) {
        destroyNeighbours(owner);
        return;
    }

    const box = extentsRect(popup);
    const neighbours = owner.iconNeighbours ??= new Map();
    const stale = new Set(neighbours.keys());
    for (const item of items) {
        const face = item._taskbarIconFace;
        if (!face?.mapped || (tops.has(face) && tops.get(face).top !== neighbours.get(item)))
            continue;
        const rect = iconRect(item);
        if (!overlaps(item, rect, box) || outsideScrollView(item))
            continue;

        let copy = neighbours.get(item);
        if (!copy) {
            copy = createIconTop(item, false);
            neighbours.set(item, copy);
            Main.uiGroup.set_child_below_sibling(copy, top);
        }
        stale.delete(item);
        positionIconTop(copy, rect);
    }
    for (const item of stale) {
        neighbours.get(item).destroy();
        neighbours.delete(item);
    }
}

export function destroyNeighbours(owner) {
    for (const copy of owner.iconNeighbours?.values() ?? [])
        copy.destroy();
    owner.iconNeighbours = null;
}
