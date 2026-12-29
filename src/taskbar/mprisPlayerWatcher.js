// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const MPRIS_NAMESPACE = 'org.mpris.MediaPlayer2';
const MPRIS_PATH = '/org/mpris/MediaPlayer2';
const PLAYER_INTERFACE = 'org.mpris.MediaPlayer2.Player';
const PROPERTIES_INTERFACE = 'org.freedesktop.DBus.Properties';
const LOAD_RETRY_INTERVAL = 1000;
const LOAD_RETRY_LIMIT = 3;

function dbusCall(busName, path, iface, method, parameters, cancellable, callback = null) {
    Gio.DBus.session.call(
        busName, path, iface, method, parameters, null,
        Gio.DBusCallFlags.NO_AUTO_START, -1, cancellable,
        (connection, result) => {
            let reply = null;
            try {
                reply = connection.call_finish(result);
            } catch (error) {
                if (error.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                    return;
            }
            callback?.(reply?.recursiveUnpack() ?? null);
        }
    );
}

// Subscribes to the signals itself, as a Gio.DBusProxy keeps its match rule
// until it is garbage collected.
class MprisPlayer {
    constructor(busName, onChanged) {
        this.busName = busName;
        this.pid = 0;
        this._onChanged = onChanged;
        this._cancellable = new Gio.Cancellable();
        this._properties = new Map();
        this._retryId = 0;
        this._retries = 0;
        this._subscriptionId = Gio.DBus.session.signal_subscribe(
            busName, PROPERTIES_INTERFACE, 'PropertiesChanged', MPRIS_PATH, null,
            Gio.DBusSignalFlags.NONE,
            (_connection, _sender, _path, _iface, _signal, parameters) =>
                this._propertiesChanged(...parameters.recursiveUnpack())
        );
        this._load(MPRIS_NAMESPACE);
        this._load(PLAYER_INTERFACE);
        dbusCall(
            'org.freedesktop.DBus', '/org/freedesktop/DBus', 'org.freedesktop.DBus',
            'GetConnectionUnixProcessID', new GLib.Variant('(s)', [busName]), this._cancellable,
            reply => {
                this.pid = reply?.[0] ?? 0;
                this._onChanged();
            }
        );
    }

    destroy() {
        this._cancellable.cancel();
        this._cancellable = null;
        if (this._retryId)
            GLib.Source.remove(this._retryId);
        this._retryId = 0;
        Gio.DBus.session.signal_unsubscribe(this._subscriptionId);
        this._subscriptionId = 0;
        this._properties.clear();
        this._onChanged = null;
    }

    get active() {
        return this._properties.has(MPRIS_NAMESPACE) &&
            ['Playing', 'Paused'].includes(this._player.PlaybackStatus);
    }

    get playing() {
        return this._player.PlaybackStatus === 'Playing';
    }

    get canPlayPause() {
        return Boolean(this.playing ? this._player.CanPause : this._player.CanPlay);
    }

    get canGoNext() {
        return Boolean(this._player.CanGoNext);
    }

    get canGoPrevious() {
        return Boolean(this._player.CanGoPrevious);
    }

    get volume() {
        return this._player.Volume ?? null;
    }

    get desktopEntry() {
        return this._properties.get(MPRIS_NAMESPACE)?.DesktopEntry ?? '';
    }

    get identity() {
        return this._properties.get(MPRIS_NAMESPACE)?.Identity ?? '';
    }

    // Play, Pause, Next or Previous
    call(method) {
        dbusCall(this.busName, MPRIS_PATH, PLAYER_INTERFACE, method, null, this._cancellable);
    }

    setVolume(volume) {
        this._player.Volume = volume;
        dbusCall(
            this.busName, MPRIS_PATH, PROPERTIES_INTERFACE, 'Set',
            new GLib.Variant('(ssv)', [PLAYER_INTERFACE, 'Volume', new GLib.Variant('d', volume)]),
            this._cancellable
        );
    }

    get _player() {
        return this._properties.get(PLAYER_INTERFACE) ?? {};
    }

    _load(iface) {
        dbusCall(
            this.busName, MPRIS_PATH, PROPERTIES_INTERFACE, 'GetAll',
            new GLib.Variant('(s)', [iface]), this._cancellable,
            reply => {
                if (!reply) {
                    this._scheduleRetry();
                    return;
                }
                this._properties.set(iface, reply[0]);
                this._onChanged();
            }
        );
    }

    // Some players claim their bus name a moment before exporting the object.
    _scheduleRetry() {
        if (this._retryId || this._retries >= LOAD_RETRY_LIMIT)
            return;

        this._retries++;
        this._retryId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, LOAD_RETRY_INTERVAL, () => {
            this._retryId = 0;
            for (const iface of [MPRIS_NAMESPACE, PLAYER_INTERFACE]) {
                if (!this._properties.has(iface))
                    this._load(iface);
            }
            return GLib.SOURCE_REMOVE;
        });
    }

    _propertiesChanged(iface, changed, invalidated) {
        const properties = this._properties.get(iface);
        if (!properties)
            return;

        Object.assign(properties, changed);
        if (invalidated.length > 0)
            this._load(iface);
        this._onChanged();
    }
}

export class MprisPlayerWatcher {
    constructor(onChanged) {
        this._onChanged = onChanged;
        this._players = new Map();
        this._cancellable = new Gio.Cancellable();
        this._ownerChangedId = Gio.DBus.session.signal_subscribe(
            'org.freedesktop.DBus', 'org.freedesktop.DBus', 'NameOwnerChanged',
            '/org/freedesktop/DBus', MPRIS_NAMESPACE, Gio.DBusSignalFlags.MATCH_ARG0_NAMESPACE,
            (_connection, _sender, _path, _iface, _signal, parameters) => {
                const [name, oldOwner, newOwner] = parameters.deepUnpack();
                if (oldOwner)
                    this._removePlayer(name);
                if (newOwner)
                    this._addPlayer(name);
            }
        );
        dbusCall(
            'org.freedesktop.DBus', '/org/freedesktop/DBus', 'org.freedesktop.DBus',
            'ListNames', null, this._cancellable,
            reply => reply?.[0].forEach(name => this._addPlayer(name))
        );
    }

    destroy() {
        this._cancellable.cancel();
        this._cancellable = null;
        Gio.DBus.session.signal_unsubscribe(this._ownerChangedId);
        this._ownerChangedId = 0;
        for (const player of this._players.values())
            player.destroy();
        this._players = null;
        this._onChanged = null;
    }

    get players() {
        return [...this._players.values()].filter(player => player.active);
    }

    _addPlayer(name) {
        if (name.startsWith(`${MPRIS_NAMESPACE}.`) && !this._players.has(name))
            this._players.set(name, new MprisPlayer(name, () => this._onChanged()));
    }

    _removePlayer(name) {
        this._players.get(name)?.destroy();
        if (this._players.delete(name))
            this._onChanged();
    }
}
