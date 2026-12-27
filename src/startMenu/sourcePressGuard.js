// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';

export class SourcePressGuard {
    constructor(menu, sourceActor, openContextMenu) {
        this._menu = menu;
        this._sourceActor = sourceActor;
        this._pressedWhileOpen = false;
        this._resetId = 0;
        // PopupMenuManager closes this menu before a source-button press is
        // dispatched to the button. Run the context-menu handoff after the
        // manager's captured-event handler so the same right click can open
        // the Start settings menu.
        menu.actor.connectObject('captured-event', (_actor, event) => {
            if (event.type() !== Clutter.EventType.BUTTON_PRESS ||
                event.get_button() !== Clutter.BUTTON_SECONDARY ||
                !this._isOnSource(event))
                return Clutter.EVENT_PROPAGATE;

            openContextMenu();
            return Clutter.EVENT_STOP;
        }, this);
        global.stage.connectObject('captured-event', (_actor, event) => {
            const type = event.type();
            const isPress = type === Clutter.EventType.BUTTON_PRESS ||
                type === Clutter.EventType.TOUCH_BEGIN;
            if (isPress && this._menu.isOpen && this._isOnSource(event))
                this._mark();
            return Clutter.EVENT_PROPAGATE;
        }, this);
    }

    _isOnSource(event) {
        const target = global.stage.get_event_actor(event);
        return target !== null && this._sourceActor.contains(target);
    }

    _mark() {
        this._pressedWhileOpen = true;
        if (this._resetId)
            GLib.Source.remove(this._resetId);
        this._resetId = GLib.idle_add(
            GLib.PRIORITY_DEFAULT_IDLE,
            () => {
                this._resetId = 0;
                this._pressedWhileOpen = false;
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    consume() {
        const pressedWhileOpen = this._pressedWhileOpen;
        this._pressedWhileOpen = false;
        return pressedWhileOpen;
    }

    clear() {
        this._pressedWhileOpen = false;
    }

    destroy() {
        if (this._resetId) {
            GLib.Source.remove(this._resetId);
            this._resetId = 0;
        }
        this._menu.actor.disconnectObject(this);
        global.stage.disconnectObject(this);
        this._menu = null;
        this._sourceActor = null;
    }
}
