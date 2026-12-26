// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Graphene from 'gi://Graphene';
import St from 'gi://St';

// Past every shadow of a card, in pixels.
const UNCLIPPED = 10000;

// Lets the shadows of the window cards in a scroll view show outside the
// cards. The viewport of a scroll view clips at its box, which the outer
// cards touch, so a shadow ended in a straight line at the edge of its card.
// While cards have a shadow the content is clipped only at an end it scrolls
// past, up to the next card or the edge of the popup; without one the
// viewport clips as St does.
export class CardShadowRoom {
    // popup is the actor with the box of the popup, content the child of the
    // viewport, and getGap gives the space between the cards as {x, y}.
    constructor({scrollView, popup, content, getGap}) {
        this._scrollView = scrollView;
        this._popup = popup;
        this._content = content;
        this._getGap = getGap;
        this._shadowed = false;
        const sync = () => this._sync();
        // Plain connections, which end with their object: the scroll view
        // disposes its adjustments before any destroy signal, too early for
        // connectObject to release them. The content has to be destroyed, not
        // left to GC, or its destroy handler runs while GC frees it.
        for (const adjustment of [scrollView.hadjustment, scrollView.vadjustment]) {
            for (const property of ['value', 'upper', 'page-size'])
                adjustment.connect(`notify::${property}`, sync);
        }
        content.connect('notify::allocation', sync);
        content.connect('destroy', () => {
            this._content = null;
        });
    }

    setShadowed(shadowed) {
        if (this._shadowed === shadowed)
            return;

        this._shadowed = shadowed;
        this._sync();
    }

    _sync() {
        const content = this._content;
        const viewport = content?.get_parent();
        if (!viewport)
            return;

        viewport.clip_to_view = !this._shadowed;
        const clip = this._shadowed ? this._clip(viewport) : null;
        if (clip)
            content.set_clip(...clip);
        else if (content.has_clip)
            content.remove_clip();
    }

    // The part of the content to show, or null for all of it.
    _clip(viewport) {
        const box = viewport.get_allocation_box();
        // Off the stage a transform or a theme node cannot be read. The first
        // layout on it syncs again.
        if (!this._content.get_stage() || box.x2 <= box.x1 || box.y2 <= box.y1)
            return null;

        const [width, height] = this._content.get_size();
        const {x, y} = this._content.apply_relative_transform_to_point(this._scrollView, new Graphene.Point3D());
        const cut = [box.x1 - x > 0.5, box.x2 - x < width - 0.5, box.y1 - y > 0.5, box.y2 - y < height - 0.5];
        if (!cut.includes(true))
            return null;

        const room = this._room(viewport);
        const left = cut[0] ? box.x1 - x - room.x : -UNCLIPPED;
        const right = cut[1] ? box.x2 - x + room.x : width + UNCLIPPED;
        const top = cut[2] ? box.y1 - y - room.y : -UNCLIPPED;
        const bottom = cut[3] ? box.y2 - y + room.y : height + UNCLIPPED;
        return [left, top, right - left, bottom - top];
    }

    // How far a shadow may pass the viewport at an end the cards scroll past:
    // not to the next card there, nor onto the border of the popup.
    _room(viewport) {
        const node = this._popup.get_theme_node();
        const inset = viewport.get_parent().apply_relative_transform_to_point(this._popup, new Graphene.Point3D());
        const box = viewport.get_allocation_box();
        const gap = this._getGap();
        return {
            x: Math.max(0, Math.min(gap.x, inset.x + box.x1 - node.get_border_width(St.Side.LEFT))),
            y: Math.max(0, Math.min(gap.y, inset.y + box.y1 - node.get_border_width(St.Side.TOP))),
        };
    }
}
