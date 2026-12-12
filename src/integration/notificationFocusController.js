// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Shell from 'gi://Shell';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';

const KEY = 'clear-notifications-on-focus';

// The application of a notification source. The sources of the
// notification daemon keep it as app, those of GTK applications as _app;
// the policy of a GTK source keeps the application id.
function sourceIsOf(source, app) {
    const sourceApp = source.app ?? source._app ?? null;
    if (sourceApp)
        return sourceApp === app;

    const policyId = source.policy?.id;
    return typeof policyId === 'string' && `${policyId}.desktop` === app.get_id();
}

// Clears the notifications of an application once one of its windows
// takes the focus, while the setting is on.
export class NotificationFocusController {
    constructor(settings) {
        this._settings = settings;
        this._tracker = Shell.WindowTracker.get_default();
        this._connected = false;
    }

    enable() {
        this._settings.connectObject(`changed::${KEY}`, () => this._sync(), this);
        this._sync();
    }

    destroy() {
        this._settings.disconnectObject(this);
        global.display.disconnectObject(this);
        this._settings = null;
        this._tracker = null;
    }

    _sync() {
        const enabled = this._settings.get_boolean(KEY);
        if (enabled === this._connected)
            return;

        this._connected = enabled;
        if (!enabled) {
            global.display.disconnectObject(this);
            return;
        }

        global.display.connectObject('notify::focus-window', () => this._clearFocused(), this);
        this._clearFocused();
    }

    _clearFocused() {
        const window = global.display.focus_window;
        const app = window ? this._tracker.get_window_app(window) : null;
        if (!app)
            return;

        for (const source of Main.messageTray.getSources()) {
            if (!sourceIsOf(source, app))
                continue;

            for (const notification of [...source.notifications])
                notification.destroy(MessageTray.NotificationDestroyedReason.DISMISSED);
        }
    }
}
