// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import St from 'gi://St';

import {STYLE_KEY_DEFAULTS} from './styleKeyDefaults.js';
import {THEME_TEXT_TRANSPARENCY_PROPERTY} from './surfaceStyle.js';

const TRANSPARENCY_KEYS = [...STYLE_KEY_DEFAULTS.keys()].filter(key => key.endsWith('-theme-text-transparency'));

// The inherited St property follows the same selectors and state changes
// as foreground CSS. Fade only the Clutter.Text that paints the glyphs:
// neither the St label or entry background nor other popup children fade.
export class ThemeTextOpacity {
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
        const active = TRANSPARENCY_KEYS.some(key => this._settings.get_int(key) > 0);
        if (active && !this._hook) {
            this._hook = GObject.signal_add_emission_hook(this._signal, 0, (_hint, [widget]) => {
                if (widget instanceof St.Label || widget instanceof St.Entry)
                    this._queue(widget);
                return true;
            });
        } else if (!active && this._hook) {
            this._clear();
        }
    }

    _queue(widget) {
        if (this._pending.has(widget))
            return;

        const destroyId = widget.connect('destroy', () => this._pending.delete(widget));
        this._pending.set(widget, destroyId);
        if (!this._laterId) {
            // Access theme nodes once St has finished propagating the change.
            this._laterId = global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, () => {
                for (const [label, id] of this._pending) {
                    if (label.get_stage())
                        this._apply(label);
                    label.disconnect(id);
                }
                this._pending.clear();
                this._laterId = 0;
                return false;
            });
        }
    }

    _apply(widget) {
        const [found, transparency] = widget.get_theme_node().lookup_double(THEME_TEXT_TRANSPARENCY_PROPERTY, true);
        let state = this._labels.get(widget);
        if (!found || !transparency) {
            if (state)
                this._restore(widget, state);
            return;
        }

        const text = widget.clutter_text;
        if (!state) {
            const destroyId = widget.connect('destroy', () => this._labels.delete(widget));
            state = {opacity: text.opacity, destroyId};
            this._labels.set(widget, state);
        }
        text.opacity = Math.round(state.opacity * (1 - transparency / 100));
    }

    _restore(widget, {opacity, destroyId}) {
        this._labels.delete(widget);
        widget.disconnect(destroyId);
        widget.clutter_text.opacity = opacity;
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
        for (const [widget, id] of this._pending)
            widget.disconnect(id);
        this._pending.clear();
        for (const [widget, state] of this._labels)
            this._restore(widget, state);
    }

    destroy() {
        this._settings.disconnectObject(this);
        this._clear();
    }
}
