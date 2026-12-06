// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Shell from 'gi://Shell';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {EventEmitter} from 'resource:///org/gnome/shell/misc/signals.js';

import {WINDOW_ATTENTION_ACTION, WINDOW_ATTENTION_SETTINGS} from '../shared/windowAttentionSettings.js';

const ATTENTION_SIGNALS = ['window-demands-attention', 'window-marked-urgent'];

// A window that asks for attention within this time of being created belongs
// to something the user has just opened or launched. Mutter's focus stealing
// prevention reports exactly such a window as wanting attention while it maps,
// which is why a plain creation timestamp is enough and works for launches
// from the taskbar, the Start Menu, the overview or a terminal alike. Windows
// that existed before the extension was enabled never count as fresh.
const FRESH_WINDOW_TIME = 5000;

// Decides what happens when a window wants attention and owns the shared
// state of the windows marked that way. GNOME's own handler is displaced
// while the action is not "notify" and put back exactly as it was.
export class WindowAttentionController extends EventEmitter {
    constructor(settings) {
        super();

        this._settings = settings;
        this._tracker = Shell.WindowTracker.get_default();
        this._marked = new Map();
        this._createdAt = new WeakMap();
        this._displacedHandler = null;
        this._displacedSignals = [];
    }

    enable() {
        this._settings.connectObject(
            `changed::${WINDOW_ATTENTION_SETTINGS.action}`,
            () => this._syncAction(),
            this
        );
        global.display.connectObject(
            'window-created', (_display, window) => {
                this._createdAt.set(window, GLib.get_monotonic_time() / 1000);
            },
            'window-demands-attention', (display, window) =>
                this._onAttention(window),
            'window-marked-urgent', (display, window) =>
                this._onAttention(window),
            'notify::focus-window', () => this._onFocusChanged(),
            this
        );
        this._syncAction();
    }

    destroy() {
        this._settings.disconnectObject(this);
        global.display.disconnectObject(this);
        this._restoreHandler();
        for (const window of this._marked.keys())
            window.disconnectObject(this);
        this._marked.clear();
        this.disconnectAll();
        this._marked = null;
        this._createdAt = null;
        this._tracker = null;
        this._settings = null;
    }

    get action() {
        return this._settings.get_string(WINDOW_ATTENTION_SETTINGS.action);
    }

    hasMarks() {
        return this._marked.size > 0;
    }

    isMarked(window) {
        return this._marked.has(window);
    }

    // The windows among the given ones that asked for attention, the one that
    // asked first coming first.
    markedWindows(windows) {
        return [...this._marked.keys()].filter(window => windows.includes(window));
    }

    markedWindow(windows) {
        return this.markedWindows(windows)[0] ?? null;
    }

    applicationOf(window) {
        return this._tracker.get_window_app(window);
    }

    _syncAction() {
        const action = this.action;
        if (action === WINDOW_ATTENTION_ACTION.NOTIFY)
            this._restoreHandler();
        else
            this._displaceHandler();
        if (action !== WINDOW_ATTENTION_ACTION.MARK)
            this._clearMarks();
    }

    _handlerCount(signalName) {
        const match = {signalId: signalName};
        const count = GObject.signal_handlers_block_matched(global.display, match);
        GObject.signal_handlers_unblock_matched(global.display, match);
        return count;
    }

    // GNOME's handler connects both signals with itself as the owner, so
    // disconnecting by owner removes just those. The handlers counted before
    // and after tell which ones were really connected, so a handler another
    // extension already removed is not brought back, and one of its own is
    // never touched.
    _displaceHandler() {
        const handler = Main.windowAttentionHandler;
        if (this._displacedHandler || !handler)
            return;

        try {
            const before = ATTENTION_SIGNALS.map(name => this._handlerCount(name));
            global.display.disconnectObject(handler);
            const after = ATTENTION_SIGNALS.map(name => this._handlerCount(name));
            this._displacedHandler = handler;
            this._displacedSignals = ATTENTION_SIGNALS.filter(
                (_name, index) => before[index] > after[index]
            );
        } catch (e) {
            console.error(`Simple Taskbar: could not take over the window attention handler: ${e.message}`);
        }
    }

    _restoreHandler() {
        const handler = this._displacedHandler;
        if (!handler)
            return;

        const signals = this._displacedSignals;
        this._displacedHandler = null;
        this._displacedSignals = [];
        try {
            if (typeof handler._onWindowDemandsAttention !== 'function')
                return;

            for (const name of signals) {
                global.display.connectObject(
                    name, handler._onWindowDemandsAttention.bind(handler),
                    handler
                );
            }
        } catch (e) {
            console.error(`Simple Taskbar: could not restore the window attention handler: ${e.message}`);
        }
    }

    _onAttention(window) {
        const action = this.action;
        if (action === WINDOW_ATTENTION_ACTION.NOTIFY)
            return;

        // The conditions of GNOME's own handler.
        if (!window || window.has_focus() || window.is_skip_taskbar())
            return;

        const app = this._tracker.get_window_app(window);
        // Nothing is stolen from, or pointed at, an application the user is
        // already working in.
        if (app && this._tracker.focus_app === app)
            return;

        if (this._isFresh(window, app)) {
            Main.activateWindow(window);
            return;
        }

        if (action === WINDOW_ATTENTION_ACTION.FOCUS)
            Main.activateWindow(window);
        else if (app)
            this._mark(window);
    }

    _isFresh(window, app) {
        if (Main.layoutManager._startingUp)
            return false;

        if (app?.state === Shell.AppState.STARTING)
            return true;

        const created = this._createdAt.get(window);
        return created !== undefined &&
            GLib.get_monotonic_time() / 1000 - created <= FRESH_WINDOW_TIME;
    }

    _mark(window) {
        if (this._marked.has(window))
            return;

        this._marked.set(window, GLib.get_monotonic_time());
        window.connectObject(
            'unmanaged', () => this._unmark(window),
            'notify::demands-attention', () => this._onUrgencyChanged(window),
            'notify::urgent', () => this._onUrgencyChanged(window),
            this
        );
        this.emit('changed');
    }

    _unmark(window) {
        if (!this._marked.delete(window))
            return;

        window.disconnectObject(this);
        this.emit('changed');
    }

    _clearMarks() {
        if (this._marked.size === 0)
            return;

        for (const window of this._marked.keys())
            window.disconnectObject(this);
        this._marked.clear();
        this.emit('changed');
    }

    _onUrgencyChanged(window) {
        if (!window.demands_attention && !window.urgent)
            this._unmark(window);
    }

    _onFocusChanged() {
        const window = global.display.focus_window;
        if (window)
            this._unmark(window);
    }
}
