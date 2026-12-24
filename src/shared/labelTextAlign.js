// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import Pango from 'gi://Pango';
import St from 'gi://St';

import {StyleChangedHook} from './styleChangedHook.js';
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
// taller than its text gives the room. The text actor is placed by its own
// alignment, at its natural size, on both axes: Clutter paints a text that
// fits from its unconstrained layout, which has no line alignment, and a
// new line alignment does not clear its cached layouts, so the line
// alignment alone drew Right and Center at the left (fix list F1). The
// line alignment still lines up the lines of a text of several. Lines
// keeps the text's own line alignment where something else sets it (the
// clock). Null restores.
export function alignLabel(label, state, align, {lines = true} = {}) {
    const {halign, valign} = align ?? {halign: null, valign: null};
    const text = label.clutter_text;
    if (halign === null && valign === null) {
        if (state.saved) {
            label.x_align = state.saved.xAlign;
            label.y_align = state.saved.yAlign;
            text.x_align = state.saved.textXAlign;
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
        textXAlign: text.x_align,
        textYAlign: text.y_align,
        lineAlignment: lines ? text.line_alignment : null,
    };
    label.x_align = halign === null ? state.saved.xAlign : ACTOR_ALIGN.get(halign);
    text.x_align = halign === null ? state.saved.textXAlign : ACTOR_ALIGN.get(halign);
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
export class LabelTextAlign extends StyleChangedHook {
    constructor(settings) {
        super(settings, {walkStage: true});
    }

    _isActive() {
        return ALIGN_KEYS.some(key => this._settings.get_string(key));
    }

    _accepts(widget) {
        return widget instanceof St.Label;
    }

    _apply(label) {
        const node = label.get_theme_node();
        const [hFound, h] = node.lookup_double(TEXT_HALIGN_PROPERTY, true);
        const [vFound, v] = node.lookup_double(TEXT_VALIGN_PROPERTY, true);
        const state = this._stateOf(label);
        if (!hFound && !vFound) {
            if (state)
                this._forget(label, state);
            return;
        }

        alignLabel(label, state ?? this._track(label, {}), {halign: hFound ? h : null, valign: vFound ? v : null});
    }

    _restore(label, state) {
        alignLabel(label, state, null);
    }
}
