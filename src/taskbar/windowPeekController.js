// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const PREVIEW_PEEK_DURATION = 250;
// How long a peek waits for the next preview after the pointer left its own:
// the time to cross the gap between two cards.
const PEEK_HANDOVER_TIME = 150;

export class WindowPeekController {
    constructor(settings, hasPreview) {
        this._settings = settings;
        this._hasPreview = hasPreview;
        this._peekTimeoutId = 0;
        this._leaveTimeoutId = 0;
        this._peekedWindow = null;
        this._peekedWindowStack = null;
        // The windows peeked at before the present one: each stays shown
        // until that one is.
        this._handedOver = new Set();
        // The windows the peek changed, with their own opacity.
        this._peekWindows = new Map();
        settings.connectObject('changed::peek-mode', () => {
            this.cancel();
            if (!settings.get_boolean('peek-mode'))
                this.restore();
        }, this);
    }

    destroy() {
        this.cancel();
        this._settings.disconnectObject(this);
        this.restore(false);
        this._peekWindows = null;
        this._handedOver = null;
        this._settings = null;
        this._hasPreview = null;
    }

    cancel() {
        if (this._peekTimeoutId)
            GLib.Source.remove(this._peekTimeoutId);
        this._peekTimeoutId = 0;
        if (this._leaveTimeoutId)
            GLib.Source.remove(this._leaveTimeoutId);
        this._leaveTimeoutId = 0;
    }

    // The pointer left a preview but not the popup: the window stays until
    // the next preview shows its own, so the desktop does not flash between
    // two, and goes when the pointer reaches none.
    leave() {
        this.cancel();
        if (!this._peekedWindow)
            return;

        this._leaveTimeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, PEEK_HANDOVER_TIME, () => {
            this._leaveTimeoutId = 0;
            this.restore();
            return GLib.SOURCE_REMOVE;
        });
    }

    schedule(window, preview) {
        this.cancel();
        if (!this._settings.get_boolean('peek-mode'))
            return;
        if (this._peekedWindow === window)
            return;

        this._peekTimeoutId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            this._settings.get_int('enter-peek-mode-timeout'),
            () => {
                this._peekTimeoutId = 0;
                if (preview.hover)
                    this._peekWindow(window);
                else
                    this.restore();
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    _peekWindow(window) {
        if (this._peekedWindow === window)
            return;

        if (!this._hasPreview()) {
            this.restore();
            return;
        }

        const currentWorkspace =
            global.workspace_manager.get_active_workspace();

        if (Main.sessionMode.hasWorkspaces &&
            window.get_workspace() !== currentWorkspace) {
            this.restore();
            return;
        }

        if (this._peekedWindow)
            this._handedOver.add(this._peekedWindow);
        this._handedOver.delete(window);
        this._restorePeekedWindowStack();
        this._peekedWindow = window;
        this._focusMetaWindow(
            this._settings.get_int('peek-mode-opacity'),
            window
        );
    }

    // The opacity a window has of its own, also while it fades to it.
    _ownOpacity(windowActor) {
        return windowActor.get_transition('opacity')?.interval.peek_final_value() ?? windowActor.opacity;
    }

    _focusMetaWindow(dimOpacity, window) {
        const isAppSpread = !Main.sessionMode.hasWorkspaces;
        const currentWorkspace =
            global.workspace_manager.get_active_workspace();
        const windows = isAppSpread
            ? global.get_window_actors().map(actor => actor.meta_window)
            : currentWorkspace.list_windows();

        for (const metaWindow of windows) {
            const windowActor = metaWindow.get_compositor_private();
            const isFocused = metaWindow === window;
            if (!windowActor)
                continue;

            if (!this._peekWindows.has(metaWindow))
                this._peekWindows.set(metaWindow, this._ownOpacity(windowActor));

            if (isFocused) {
                const parent = windowActor.get_parent();
                this._peekedWindowStack = {
                    parent,
                    index: parent.get_children().indexOf(windowActor),
                };
                parent.set_child_above_sibling(windowActor, null);
            }

            if (isFocused && metaWindow.minimized) {
                this._endFade(metaWindow, windowActor);
                windowActor.show();
            }

            this._animateWindowOpacity(
                metaWindow,
                windowActor,
                isFocused ? 255 : dimOpacity
            );
        }
    }

    // Gives each window the peek changed its own opacity back, which is not
    // always 255: at once on disable, else with a fade.
    _restoreWindows(animate) {
        for (const [metaWindow, opacity] of this._peekWindows) {
            const windowActor = metaWindow.get_compositor_private();
            if (!windowActor)
                continue;

            if (!windowActor.visible &&
                metaWindow.located_on_workspace(global.workspace_manager.get_active_workspace()) &&
                metaWindow.showing_on_its_workspace())
                windowActor.show();
            if (animate) {
                windowActor.ease({
                    opacity,
                    duration: PREVIEW_PEEK_DURATION,
                    mode: Clutter.AnimationMode.EASE_IN_OUT_QUAD,
                });
            } else {
                this._endFade(metaWindow, windowActor);
            }
        }
    }

    // Stops the fade of a window and gives it its own opacity, which a
    // minimized one has whether its peek shows it or not.
    _endFade(metaWindow, windowActor) {
        windowActor.remove_transition('opacity');
        windowActor.opacity = this._peekWindows.get(metaWindow) ?? windowActor.opacity;
    }

    _animateWindowOpacity(metaWindow, windowActor, opacity) {
        const handOver = this._handedOver.has(metaWindow);
        if (metaWindow.minimized && !handOver)
            return;

        // A minimized window goes as a whole, whatever the others dim to.
        const visible = opacity > 0 && !(handOver && metaWindow.minimized);
        // A preview clone ignores the opacity of its source actor but paints
        // the children as they are, so dimming a child dimmed the thumbnail.
        const visual = windowActor;
        const initialOpacity = this._peekWindows.get(metaWindow) ?? visual.opacity;
        let targetOpacity = opacity;

        if (!windowActor.visible && visible) {
            visual.opacity = 0;
            targetOpacity = Math.min(initialOpacity, targetOpacity);
            windowActor.visible = visible;
        }

        const options = {
            opacity: visible ? targetOpacity : 0,
            // A window that hands over stays as it is until the one that
            // takes over has faded in.
            delay: handOver ? PREVIEW_PEEK_DURATION : 0,
            duration: PREVIEW_PEEK_DURATION,
            mode: Clutter.AnimationMode.EASE_IN_OUT_QUAD,
        };
        if (!visible) {
            options.onComplete = () => {
                windowActor.visible = visible;
                visual.opacity = initialOpacity;
                this._handedOver.delete(metaWindow);
            };
        }

        visual.ease(options);
    }

    _restorePeekedWindowStack() {
        if (!this._peekedWindow)
            return;

        const windowActor = this._peekedWindow.get_compositor_private();
        if (windowActor && this._peekedWindowStack) {
            windowActor.get_parent().set_child_at_index(
                windowActor,
                this._peekedWindowStack.index
            );
            if (this._peekedWindow.minimized && !this._handedOver.has(this._peekedWindow))
                windowActor.hide();
        }
        this._peekedWindowStack = null;
    }

    _hideHandedOver() {
        for (const window of this._handedOver) {
            const windowActor = window.get_compositor_private();
            if (windowActor && window.minimized) {
                this._endFade(window, windowActor);
                windowActor.hide();
            }
        }
        this._handedOver.clear();
    }

    restore(animate = true) {
        if (this._leaveTimeoutId)
            GLib.Source.remove(this._leaveTimeoutId);
        this._leaveTimeoutId = 0;
        if (!this._peekedWindow)
            return;

        this._hideHandedOver();
        this._restorePeekedWindowStack();
        this._restoreWindows(animate);
        this._peekWindows.clear();
        this._peekedWindow = null;
    }
}
