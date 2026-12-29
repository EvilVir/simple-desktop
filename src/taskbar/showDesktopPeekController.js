// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const SLIDE_DURATION = 350;
const SLIDE_MODE = Clutter.AnimationMode.EASE_OUT_CUBIC;
const FADE_DURATION = 250;
const FADE_MODE = Clutter.AnimationMode.EASE_IN_OUT_QUAD;
const HAND_OFF_TIMEOUT = 1000;

function slideOffset(window, translationX, translationY) {
    const monitors = Main.layoutManager.monitors;
    const monitor = monitors[window.get_monitor()];
    if (!monitor)
        return null;

    const rect = window.get_buffer_rect();
    const left = rect.x + translationX;
    const top = rect.y + translationY;
    const right = left + rect.width;
    const bottom = top + rect.height;
    const centerX = (left + right) / 2;
    const centerY = (top + bottom) / 2;
    const monitorRight = monitor.x + monitor.width;
    const monitorBottom = monitor.y + monitor.height;
    const candidates = [
        {distance: centerX - monitor.x, x: monitor.x - right, y: 0},
        {distance: monitorRight - centerX, x: monitorRight - left, y: 0},
        {distance: centerY - monitor.y, x: 0, y: monitor.y - bottom},
        {distance: monitorBottom - centerY, x: 0, y: monitorBottom - top},
    ];
    const clearsMonitors = ({x, y}) => !monitors.some(other =>
        left + x < other.x + other.width && right + x > other.x &&
        top + y < other.y + other.height && bottom + y > other.y
    );
    return candidates.filter(clearsMonitors)
        .sort((a, b) => a.distance - b.distance)[0] ?? null;
}

export class ShowDesktopPeekController {
    constructor(settings, {getWindows, isDesktopShown, isBlocked, hidePreviews}) {
        this._settings = settings;
        this._getWindows = getWindows;
        this._isDesktopShown = isDesktopShown;
        this._isBlocked = isBlocked;
        this._hidePreviews = hidePreviews;
        this._records = new Map();
        this._globalOwner = {};
        this._hovered = false;
        this._suppressed = false;
        this._peeking = false;
        this._timeoutId = 0;
        this._handOffTimeoutId = 0;
        this._unredirectDisabled = false;
    }

    enable() {
        this._settings.connectObject(
            'changed::show-desktop-peek', () => this._syncEnabled(),
            'changed::windows-xp-theme-enabled', () => this._syncEnabled(),
            'changed::show-desktop-peek-delay', () => {
                if (this._timeoutId)
                    this._schedule();
            },
            this
        );
    }

    // The Windows XP look has no peek, nor a row for it in the preferences.
    get _enabled() {
        return this._settings.get_boolean('show-desktop-peek') &&
            !this._settings.get_boolean('windows-xp-theme-enabled');
    }

    _syncEnabled() {
        if (this._enabled)
            this._schedule();
        else
            this._end(false);
    }

    setHovered(hovered) {
        if (this._hovered === hovered)
            return;

        this._hovered = hovered;
        if (hovered) {
            this._schedule();
        } else {
            this._suppressed = false;
            this._end(true);
        }
    }

    handOff(windows) {
        this._cancelTimeout();
        this._suppressed = this._hovered;
        if (!this._peeking || windows.length === 0) {
            this._end(false);
            return;
        }

        this._disconnectGlobalSignals();
        for (const window of windows) {
            const actor = window.get_compositor_private();
            const record = this._records.get(actor);
            if (!record)
                continue;

            record.handingOff = true;
            Main.wm.skipNextEffect(actor);
        }
    }

    settle() {
        if (!this._peeking)
            return;

        this._peeking = false;
        for (const record of this._records.values()) {
            if (record.handingOff || !record.window.showing_on_its_workspace())
                record.handingOff = true;
            else
                this._return(record);
        }

        if (this._records.size === 0)
            return;

        this._handOffTimeoutId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT, HAND_OFF_TIMEOUT, () => {
                this._handOffTimeoutId = 0;
                this._end(false);
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    destroy() {
        this._settings.disconnectObject(this);
        this._end(false);
        this._settings = null;
        this._getWindows = null;
        this._isDesktopShown = null;
        this._isBlocked = null;
        this._hidePreviews = null;
    }

    _schedule() {
        this._cancelTimeout();
        if (!this._hovered || this._suppressed || this._peeking || !this._enabled)
            return;

        this._timeoutId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT, this._settings.get_int('show-desktop-peek-delay'), () => {
                this._timeoutId = 0;
                if (this._hovered && !this._suppressed)
                    this._start();
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    _cancelTimeout() {
        if (this._timeoutId)
            GLib.Source.remove(this._timeoutId);
        this._timeoutId = 0;
    }

    _start() {
        if (Main.overview.visible || this._isDesktopShown() || this._isBlocked())
            return;

        this._hidePreviews();
        const workspace = global.workspace_manager.get_active_workspace();
        const roots = this._getWindows();
        const windows = new Set(roots);
        for (const window of roots) {
            window.foreach_transient(transient => {
                if (transient.showing_on_its_workspace() && transient.located_on_workspace(workspace))
                    windows.add(transient);
                return true;
            });
        }
        const reduceMotion = St.ReducedMotion !== undefined &&
            St.Settings.get().reducedMotion === St.ReducedMotion.REDUCE;
        for (const window of windows) {
            const type = window.get_window_type();
            const actor = window.get_compositor_private();
            if (!actor || type === Meta.WindowType.DESKTOP || type === Meta.WindowType.DOCK ||
                window.is_override_redirect())
                continue;

            if (!this._peeking) {
                this._peeking = true;
                if (!this._unredirectDisabled) {
                    global.compositor.disable_unredirect();
                    this._unredirectDisabled = true;
                    this._connectGlobalSignals();
                }
            }
            const record = this._records.get(actor) ?? this._track(window, actor, reduceMotion);
            this._ease(record, true);
        }
    }

    _track(window, actor, reduceMotion) {
        // A Shell size-change effect can still be easing the translation back to 0.
        const translationX = actor.get_transition('translation-x') ? 0 : actor.translation_x;
        const translationY = actor.get_transition('translation-y') ? 0 : actor.translation_y;
        const record = {
            window,
            actor,
            translationX,
            translationY,
            // Closing a taskbar preview can still be easing opacity back to 255.
            opacity: actor.get_transition('opacity') ? 255 : actor.opacity,
            slide: reduceMotion ? null : slideOffset(window, translationX, translationY),
            handingOff: false,
        };
        this._records.set(actor, record);
        const reset = () => this._resetAndDrop(record);
        const drop = () => this._drop(record);
        window.connectObject(
            'notify::minimized', () => {
                if (!record.handingOff)
                    reset();
            },
            'workspace-changed', reset,
            'position-changed', reset,
            'size-changed', reset,
            'unmanaging', drop,
            record
        );
        actor.connectObject('hide', reset, 'destroy', drop, record);
        return record;
    }

    _connectGlobalSignals() {
        const instantEnd = () => this._end(false);
        const animatedEnd = () => this._end(true);
        const owner = this._globalOwner;
        global.workspace_manager.connectObject('active-workspace-changed', instantEnd, owner);
        Main.overview.connectObject('showing', instantEnd, owner);
        Main.layoutManager.connectObject('monitors-changed', instantEnd, owner);
        global.display.connectObject(
            'window-created', animatedEnd,
            'notify::focus-window', animatedEnd,
            owner
        );
        global.window_manager.connectObject('size-change', (_wm, actor) => {
            const record = this._records.get(actor);
            if (record)
                this._resetAndDrop(record);
        }, owner);
    }

    _disconnectGlobalSignals() {
        const owner = this._globalOwner;
        global.workspace_manager.disconnectObject(owner);
        Main.overview.disconnectObject(owner);
        Main.layoutManager.disconnectObject(owner);
        global.display.disconnectObject(owner);
        global.window_manager.disconnectObject(owner);
    }

    _ease(record, entering) {
        const {actor, slide, translationX, translationY, opacity} = record;
        const properties = slide
            ? {
                translation_x: translationX + (entering ? slide.x : 0),
                translation_y: translationY + (entering ? slide.y : 0),
                duration: SLIDE_DURATION,
                mode: SLIDE_MODE,
            }
            : {
                opacity: entering ? 0 : opacity,
                duration: FADE_DURATION,
                mode: FADE_MODE,
            };
        if (!entering) {
            // Shell window effects can remove the return transition before it finishes.
            properties.onStopped = finished => {
                if (this._peeking || this._records.get(actor) !== record)
                    return;
                if (finished)
                    this._drop(record);
                else
                    this._resetAndDrop(record);
            };
        }
        actor.ease(properties);
    }

    _return(record) {
        if (record.actor.visible)
            this._ease(record, false);
        else
            this._resetAndDrop(record);
    }

    _end(animate) {
        this._cancelTimeout();
        if (animate && !this._peeking)
            return;

        this._peeking = false;
        for (const record of this._records.values()) {
            if (!animate)
                this._resetAndDrop(record);
            else if (!record.handingOff)
                this._return(record);
        }
    }

    _resetAndDrop(record) {
        // Drop first so the return's onStopped, run by remove_transition(), finds no record.
        this._drop(record);
        const {actor, slide, translationX, translationY, opacity} = record;
        if (slide) {
            actor.remove_transition('translation-x');
            actor.remove_transition('translation-y');
            actor.set_translation(translationX, translationY, actor.translation_z);
        } else {
            actor.remove_transition('opacity');
            actor.opacity = opacity;
        }
    }

    _drop(record) {
        const {window, actor} = record;
        window.disconnectObject(record);
        actor.disconnectObject(record);
        this._records.delete(actor);
        if (this._records.size > 0)
            return;

        this._peeking = false;
        this._disconnectGlobalSignals();
        if (this._handOffTimeoutId) {
            GLib.Source.remove(this._handOffTimeoutId);
            this._handOffTimeoutId = 0;
        }
        if (this._unredirectDisabled) {
            global.compositor.enable_unredirect();
            this._unredirectDisabled = false;
        }
    }
}
