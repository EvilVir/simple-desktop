// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Shell from 'gi://Shell';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {EventEmitter} from 'resource:///org/gnome/shell/misc/signals.js';

import {STYLE_APP_BUTTON_SAMPLE_KEY} from '../shared/styles.js';
import {
    ATTENTION_PLACE_KEYS,
    WINDOW_ATTENTION_ACTION,
    WINDOW_ATTENTION_SETTING_KEYS,
    WINDOW_ATTENTION_SETTINGS,
} from '../shared/windowAttentionSettings.js';

const ATTENTION_SIGNALS = ['window-demands-attention', 'window-marked-urgent'];

// A window that asks for attention within this time of being created belongs
// to something the user has just opened or launched. Mutter's focus stealing
// prevention reports exactly such a window as wanting attention while it maps,
// which is why a plain creation timestamp is enough and works for launches
// from the taskbar, the Start Menu, the overview or a terminal alike. Windows
// that existed before the extension was enabled never count as fresh.
const FRESH_WINDOW_TIME = 5000;

// The window attention settings are previewed on the taskbar icon of the
// preferences window, which is the application the user is working in while
// changing them. The preview starts once the settings stay unchanged for the
// debounce time, stays for the hold time after the last play and is dropped
// at the latest after the timeout.
const PREFS_APP_ID = 'org.gnome.Shell.Extensions';
const PREVIEW_DEBOUNCE = 350;
const PREVIEW_HOLD = 700;
// Without a play to wait for the mark would flash by, so it stays this long.
const PREVIEW_STATIC_HOLD = 2500;
const PREVIEW_TIMEOUT = 20000;

// Decides what happens when a window wants attention and owns the shared
// state of the windows marked that way. GNOME's own handler is displaced
// while the action is not "notify" and put back exactly as it was.
export class WindowAttentionController extends EventEmitter {
    constructor(settings, extensionName = null) {
        super();

        this._settings = settings;
        this._extensionName = extensionName;
        this._preview = new Set();
        this._sample = {window: null, part: ''};
        this._previewTimers = {debounce: 0, hold: 0, timeout: 0};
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
        // Changes preview on the taskbar icon of the preferences, the
        // animation of its Attention style included.
        for (const key of [...WINDOW_ATTENTION_SETTING_KEYS, ...Object.values(ATTENTION_PLACE_KEYS.attention)]) {
            this._settings.connectObject(
                `changed::${key}`, () => this._onSettingChanged(), this
            );
        }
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
        this._settings.connectObject(
            `changed::${STYLE_APP_BUTTON_SAMPLE_KEY}`, () => this._syncSample(), this
        );
        this._syncAction();
        this._syncSample();
    }

    destroy() {
        this._settings.disconnectObject(this);
        global.display.disconnectObject(this);
        this._restoreHandler();
        this._sample.window?.disconnectObject(this._sample);
        this._sample = null;
        for (const window of this._marked.keys())
            window.disconnectObject(this);
        for (const window of this._preview)
            window.disconnectObject(this._preview);
        this._marked.clear();
        this._preview.clear();
        this._releasePreviewTimers();
        this.disconnectAll();
        this._preview = null;
        this._previewTimers = null;
        this._marked = null;
        this._createdAt = null;
        this._tracker = null;
        this._settings = null;
    }

    sampleWindow(part) {
        return this._sample.part === part ? this._sample.window : null;
    }

    sampleAppId(part) {
        const window = this.sampleWindow(part);
        return window ? this.applicationOf(window)?.get_id() : null;
    }

    _syncSample() {
        this._sample.window?.disconnectObject(this._sample);
        this._sample.part = this._settings.get_string(STYLE_APP_BUTTON_SAMPLE_KEY);
        this._sample.window = this._sample.part ? this._prefsWindows(true)[0] ?? null : null;
        if (this._sample.window) {
            this._sample.window.connectObject('unmanaged', () => {
                this._settings.reset(STYLE_APP_BUTTON_SAMPLE_KEY);
            }, this._sample);
            this._clearPreview();
        }
        this.emit('sample-changed');
    }

    get action() {
        return this._settings.get_string(WINDOW_ATTENTION_SETTINGS.action);
    }

    hasMarks() {
        return this._marked.size > 0 || this._preview.size > 0;
    }

    isMarked(window) {
        return this._marked.has(window);
    }

    // The windows among the given ones that asked for attention, the one that
    // asked first coming first, followed by the previewed ones.
    markedWindows(windows) {
        return [...this._marked.keys(), ...this._preview]
            .filter(window => windows.includes(window));
    }

    markedWindow(windows) {
        return [...this._marked.keys()]
            .find(window => windows.includes(window)) ?? null;
    }

    isPreview(window) {
        return this._preview.has(window);
    }

    // A taskbar item played the preview to its end.
    previewFinished(played = true) {
        if (this._preview.size === 0)
            return;

        this._releasePreviewTimer('hold');
        this._previewTimers.hold = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            played ? PREVIEW_HOLD : PREVIEW_STATIC_HOLD,
            () => {
                this._previewTimers.hold = 0;
                this._clearPreview();
                return GLib.SOURCE_REMOVE;
            }
        );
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
        if (action !== WINDOW_ATTENTION_ACTION.MARK) {
            this._clearMarks();
            this._clearPreview();
        }
    }

    // Any change restarts the preview with the latest values.
    _onSettingChanged() {
        this._clearPreview();
        if (this._sample.window || this.action !== WINDOW_ATTENTION_ACTION.MARK)
            return;

        this._previewTimers.debounce = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT, PREVIEW_DEBOUNCE, () => {
                this._previewTimers.debounce = 0;
                this._startPreview();
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    // The window the taskbar shows for the preferences window of this
    // extension, which the extensions service runs as the application
    // org.gnome.Shell.Extensions. A dialog of the window stands for the window,
    // and a window the taskbar skips for the window it belongs to. The window
    // of another extension is taken only when none has the extension's name.
    _prefsWindows(ownOnly = false) {
        const isPrefs = window =>
            window.get_gtk_application_id() === PREFS_APP_ID ||
            window.get_wm_class() === PREFS_APP_ID;
        const windows = new Set();
        for (const actor of global.get_window_actors()) {
            let window = actor.meta_window;
            if (!window || !isPrefs(window))
                continue;

            for (let parent = window.get_transient_for();
                parent && isPrefs(parent);
                parent = window.get_transient_for())
                window = parent;
            while (window && window.skip_taskbar)
                window = window.get_transient_for();
            if (window)
                windows.add(window);
        }

        const own = [...windows].filter(window =>
            this._extensionName &&
            window.get_title()?.includes(this._extensionName));
        return ownOnly || own.length > 0 ? own : [...windows];
    }

    _startPreview() {
        if (this.action !== WINDOW_ATTENTION_ACTION.MARK)
            return;

        const windows = this._prefsWindows();
        if (windows.length === 0)
            return;

        for (const window of windows) {
            this._preview.add(window);
            window.connectObject('unmanaged', () => {
                window.disconnectObject(this._preview);
                if (this._preview.delete(window))
                    this.emit('changed');
            }, this._preview);
        }
        this._previewTimers.timeout = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT, PREVIEW_TIMEOUT, () => {
                this._previewTimers.timeout = 0;
                this._clearPreview();
                return GLib.SOURCE_REMOVE;
            }
        );
        this.emit('changed');
    }

    _clearPreview() {
        this._releasePreviewTimers();
        if (this._preview.size === 0)
            return;

        for (const window of this._preview)
            window.disconnectObject(this._preview);
        this._preview.clear();
        this.emit('changed');
    }

    _releasePreviewTimer(name) {
        if (!this._previewTimers[name])
            return;

        GLib.Source.remove(this._previewTimers[name]);
        this._previewTimers[name] = 0;
    }

    _releasePreviewTimers() {
        for (const name of Object.keys(this._previewTimers))
            this._releasePreviewTimer(name);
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
