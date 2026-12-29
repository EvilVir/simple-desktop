// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import St from 'gi://St';

// Follows the St restyling of some widgets through a style-changed emission
// hook, which runs only while _isActive() holds after a change of the
// settings. A widget _accepts() takes reaches _apply() before the next
// redraw, once St has propagated the change, so its theme node is final.
// _apply() keeps what it changes in the state of _track(); _restore() puts
// it back when the widget no longer takes the style and when the hook ends.
// Shell only.
export class StyleChangedHook {
    constructor(settings, {walkStage = false} = {}) {
        this._settings = settings;
        this._walkStage = walkStage;
        this._widgets = new Map();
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
        if (this._isActive())
            this.start();
        else if (this._hook)
            this._clear();
    }

    // Starts the hook, also for a style that does not come from the
    // settings; the next change of the settings decides again.
    start() {
        if (this._hook)
            return;

        this._hook = GObject.signal_add_emission_hook(this._signal, 0, (_hint, [widget]) => {
            if (this._accepts(widget))
                this._queue(widget);
            return true;
        });
        // Widgets styled before the hook started take the style too.
        if (this._walkStage)
            this._queueTree(global.stage);
    }

    // Applies the style of a widget again, while the hook runs.
    queue(widget) {
        if (this._hook)
            this._queue(widget);
    }

    _queueTree(actor) {
        if (this._accepts(actor))
            this._queue(actor);
        for (const child of actor.get_children())
            this._queueTree(child);
    }

    _queue(widget) {
        if (this._pending.has(widget))
            return;

        const destroyId = widget.connect('destroy', () => this._pending.delete(widget));
        this._pending.set(widget, destroyId);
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

    // The state of a widget _apply() changed, or null.
    _stateOf(widget) {
        return this._widgets.get(widget) ?? null;
    }

    _track(widget, state) {
        state.destroyId = widget.connect('destroy', () => this._widgets.delete(widget));
        this._widgets.set(widget, state);
        return state;
    }

    _forget(widget, state) {
        this._widgets.delete(widget);
        widget.disconnect(state.destroyId);
        this._restore(widget, state);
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
        for (const [widget, state] of [...this._widgets])
            this._forget(widget, state);
    }

    destroy() {
        this._settings.disconnectObject(this);
        this._clear();
    }
}
