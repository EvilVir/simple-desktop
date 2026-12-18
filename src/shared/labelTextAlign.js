// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import Pango from 'gi://Pango';
import St from 'gi://St';

import {STYLE_PLACES} from './stylePlaces.js';
import {alignFraction, parseTextAlign, TEXT_HALIGN_PROPERTY, TEXT_VALIGN_PROPERTY} from './textAlign.js';

// A highlight place carries the alignment of its state among its element
// fields (stylePlaces.js:highlightEntries).
const ALIGN_KEYS = [...new Set(STYLE_PLACES.flatMap(place =>
    place.entries.filter(([, field]) => ['textAlign', 'element:textAlign'].includes(field))
        .map(([key]) => key)))];

const ACTOR_ALIGN = new Map([
    [0, Clutter.ActorAlign.START],
    [0.5, Clutter.ActorAlign.CENTER],
    [1, Clutter.ActorAlign.END],
]);
const LINE_ALIGN = new Map([
    [0, Pango.Alignment.LEFT],
    [0.5, Pango.Alignment.CENTER],
    [1, Pango.Alignment.RIGHT],
]);

// Puts a label where a style aligns it in the room of its element: the
// label actor takes the alignment in its parent, and its text the same in
// the label, so the text moves whether the parent or a label wider or
// taller than its text gives the room. Lines keeps the text's own line
// alignment where something else sets it (the clock). Null restores.
export function alignLabel(label, state, align, {lines = true} = {}) {
    const {halign, valign} = align ?? {halign: null, valign: null};
    const text = label.clutter_text;
    if (halign === null && valign === null) {
        if (state.saved) {
            label.x_align = state.saved.xAlign;
            label.y_align = state.saved.yAlign;
            text.y_align = state.saved.textYAlign;
            if (state.saved.lineAlignment !== null)
                text.line_alignment = state.saved.lineAlignment;
            state.saved = null;
        }
        return;
    }

    state.saved ??= {
        xAlign: label.x_align,
        yAlign: label.y_align,
        textYAlign: text.y_align,
        lineAlignment: lines ? text.line_alignment : null,
    };
    label.x_align = halign === null ? state.saved.xAlign : ACTOR_ALIGN.get(halign);
    if (lines && halign !== null)
        text.line_alignment = LINE_ALIGN.get(halign);
    label.y_align = valign === null ? state.saved.yAlign : ACTOR_ALIGN.get(valign);
    text.y_align = valign === null ? state.saved.textYAlign : ACTOR_ALIGN.get(valign);
}

// The alignment of a style key value, as alignLabel takes it.
export function labelAlign(text) {
    const {halign, valign} = parseTextAlign(text);
    return {halign: alignFraction(halign), valign: alignFraction(valign)};
}

// The text of an element takes the alignment of its style through the
// inherited St properties of textAlign.js, like the theme text
// transparency (themeTextOpacity.js): a label reads them once St has
// restyled it. The hook runs only while a style aligns some text.
export class LabelTextAlign {
    constructor(settings) {
        this._settings = settings;
        this._labels = new Map();
        this._pending = new Map();
        this._laterId = 0;
        this._signal = GObject.signal_lookup('style-changed', St.Widget.$gtype);
        this._hook = 0;
        this._settings.connectObject('change-event', () => {
            this._sync();
            return false;
        }, this);
        this._sync();
    }

    _sync() {
        const active = ALIGN_KEYS.some(key => this._settings.get_string(key));
        if (active && !this._hook) {
            this._hook = GObject.signal_add_emission_hook(this._signal, 0, (_hint, [widget]) => {
                if (widget instanceof St.Label)
                    this._queue(widget);
                return true;
            });
            // Labels styled before the first alignment take it too.
            this._queueTree(global.stage);
        } else if (!active && this._hook) {
            this._clear();
        }
    }

    _queueTree(actor) {
        if (actor instanceof St.Label)
            this._queue(actor);
        for (const child of actor.get_children())
            this._queueTree(child);
    }

    _queue(label) {
        if (this._pending.has(label))
            return;

        const destroyId = label.connect('destroy', () => this._pending.delete(label));
        this._pending.set(label, destroyId);
        if (!this._laterId) {
            this._laterId = global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, () => {
                for (const [pending, id] of this._pending) {
                    if (pending.get_stage())
                        this._apply(pending);
                    pending.disconnect(id);
                }
                this._pending.clear();
                this._laterId = 0;
                return false;
            });
        }
    }

    _apply(label) {
        const node = label.get_theme_node();
        const [hFound, h] = node.lookup_double(TEXT_HALIGN_PROPERTY, true);
        const [vFound, v] = node.lookup_double(TEXT_VALIGN_PROPERTY, true);
        let state = this._labels.get(label);
        if (!hFound && !vFound) {
            if (state)
                this._restore(label, state);
            return;
        }

        if (!state) {
            state = {destroyId: label.connect('destroy', () => this._labels.delete(label))};
            this._labels.set(label, state);
        }
        alignLabel(label, state, {halign: hFound ? h : null, valign: vFound ? v : null});
    }

    _restore(label, state) {
        this._labels.delete(label);
        label.disconnect(state.destroyId);
        alignLabel(label, state, null);
    }

    _clear() {
        if (this._hook) {
            GObject.signal_remove_emission_hook(this._signal, this._hook);
            this._hook = 0;
        }
        if (this._laterId) {
            global.compositor.get_laters().remove(this._laterId);
            this._laterId = 0;
        }
        for (const [label, id] of this._pending)
            label.disconnect(id);
        this._pending.clear();
        for (const [label, state] of this._labels)
            this._restore(label, state);
    }

    destroy() {
        this._settings.disconnectObject(this);
        this._clear();
    }
}
