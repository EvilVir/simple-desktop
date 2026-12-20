// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';

import {pointerButtonIsPressed} from '../inputUtils.js';
import {monitorInFullscreen} from './panelWindowQueries.js';

const FULLSCREEN_POINTER_POLL_INTERVAL = 20;

export class PanelFullscreenRevealController {
    constructor({positionActor, getActorData, getMonitor, pointerIsInsidePanel, isBlocked, onVisibilityChanged}) {
        this._positionActor = positionActor;
        this._getActorData = getActorData;
        this._getMonitor = getMonitor;
        this._pointerIsInsidePanel = pointerIsInsidePanel;
        this._isBlockedCallback = isBlocked;
        this._onVisibilityChanged = onVisibilityChanged;
        this._originalTrackFullscreen = false;
        this._fullscreenVisibilityHeld = false;
        this._fullscreenPointerRevealHeld = false;
        this._eventFilterId = 0;
        this._releaseCheckId = 0;
        this._fullscreenWatchId = 0;
        this._fullscreenReleasePending = false;
        this._pointerButtonPressed = false;
    }

    get visibilityHeld() {
        return this._fullscreenVisibilityHeld;
    }

    get pointerRevealHeld() {
        return this._fullscreenPointerRevealHeld;
    }

    captureTracking(actorData) {
        this._originalTrackFullscreen = actorData.trackFullscreen;
    }

    cancelPendingRelease() {
        this._fullscreenReleasePending = false;
    }

    destroy() {
        this.stopWatch();
        this.restoreState();
        this._positionActor = null;
        this._getActorData = null;
        this._getMonitor = null;
        this._pointerIsInsidePanel = null;
        this._isBlockedCallback = null;
        this._onVisibilityChanged = null;
    }

    restore() {
        this.stopWatch();
        this.restoreState();
    }

    hold(pointerReveal) {
        this._getActorData().trackFullscreen = false;
        this._positionActor.visible = true;
        this._fullscreenVisibilityHeld = !pointerReveal;
        this._fullscreenPointerRevealHeld = pointerReveal;
        this._onVisibilityChanged();
    }

    restoreState() {
        if (!this._fullscreenVisibilityHeld && !this._fullscreenPointerRevealHeld)
            return;

        this._fullscreenVisibilityHeld = false;
        this._fullscreenPointerRevealHeld = false;
        const monitor = this._getMonitor();
        this._getActorData().trackFullscreen =
            this._originalTrackFullscreen;
        this._positionActor.visible =
            !this._originalTrackFullscreen ||
            !(global.window_group.visible && monitorInFullscreen(monitor));
        this._onVisibilityChanged();
    }

    startWatch() {
        this._fullscreenReleasePending = false;
        if (!this._eventFilterId) {
            // For every stage, as trayOverflowController.js explains.
            this._eventFilterId = Clutter.event_add_filter(
                null,
                event => this._handleEvent(event)
            );
        }
        this.syncWatch();
    }

    stopWatch() {
        if (this._eventFilterId) {
            Clutter.event_remove_filter(this._eventFilterId);
            this._eventFilterId = 0;
        }
        if (this._releaseCheckId) {
            GLib.Source.remove(this._releaseCheckId);
            this._releaseCheckId = 0;
        }
        this._stopPoll();
        this._fullscreenReleasePending = false;
    }

    syncWatch() {
        if (!this._fullscreenVisibilityHeld)
            return;

        if (this._isBlockedCallback()) {
            this._stopPoll();
            return;
        }
        if (this._fullscreenReleasePending) {
            this.restore();
            return;
        }
        this._startPoll();
    }

    _startPoll() {
        if (this._fullscreenWatchId)
            return;

        this._pointerButtonPressed = pointerButtonIsPressed();
        this._fullscreenWatchId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            FULLSCREEN_POINTER_POLL_INTERVAL,
            () => {
                if (this._isBlockedCallback()) {
                    this._fullscreenWatchId = 0;
                    this._pointerButtonPressed = false;
                    return GLib.SOURCE_REMOVE;
                }

                const pointerPressed = pointerButtonIsPressed();
                if (pointerPressed && !this._pointerButtonPressed) {
                    this._fullscreenReleasePending =
                        !this._pointerIsInsidePanel();
                }
                this._pointerButtonPressed = pointerPressed;

                if (!this._fullscreenReleasePending)
                    return GLib.SOURCE_CONTINUE;

                this._fullscreenWatchId = 0;
                this.restore();
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    _stopPoll() {
        if (this._fullscreenWatchId)
            GLib.Source.remove(this._fullscreenWatchId);
        this._fullscreenWatchId = 0;
        this._pointerButtonPressed = false;
    }

    _handleEvent(event) {
        const type = event.type();
        if (type === Clutter.EventType.BUTTON_PRESS) {
            const button = event.get_button();
            if (button === Clutter.BUTTON_PRIMARY ||
                button === Clutter.BUTTON_MIDDLE ||
                button === Clutter.BUTTON_SECONDARY) {
                this._fullscreenReleasePending =
                    !this._pointerIsInsidePanel(event.get_coords());
                if (this._fullscreenReleasePending)
                    this._queueReleaseCheck();
            }
        } else if (type === Clutter.EventType.TOUCH_BEGIN) {
            this._fullscreenReleasePending =
                !this._pointerIsInsidePanel(event.get_coords());
            if (this._fullscreenReleasePending)
                this._queueReleaseCheck();
        } else if (type === Clutter.EventType.BUTTON_RELEASE ||
            type === Clutter.EventType.TOUCH_END ||
            type === Clutter.EventType.TOUCH_CANCEL ||
            type === Clutter.EventType.KEY_RELEASE) {
            if (this._fullscreenReleasePending || !this._fullscreenWatchId)
                this._queueReleaseCheck();
        }
        return Clutter.EVENT_PROPAGATE;
    }

    _queueReleaseCheck() {
        if (this._releaseCheckId)
            return;

        this._releaseCheckId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._releaseCheckId = 0;
            this.syncWatch();
            return GLib.SOURCE_REMOVE;
        });
    }
}
