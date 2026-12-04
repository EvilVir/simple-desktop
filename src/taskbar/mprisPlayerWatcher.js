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

const NO_TRACK = '/org/mpris/MediaPlayer2/TrackList/NoTrack';

// Browsers keep the same track id for every video, so the URL and title tell
// tracks apart.
function trackIdentity(metadata) {
    const id = metadata?.['mpris:trackid'];
    const url = metadata?.['xesam:url'];
    const title = metadata?.['xesam:title'];
    const parts = [
        typeof id === 'string' && id !== NO_TRACK ? id : '',
        typeof url === 'string' ? url : '',
    ];
    if (!parts[1] && typeof title === 'string')
        parts.push(title);
    return parts.some(Boolean) ? parts.join('\n') : null;
}

function dbusCall(busName, path, iface, method, parameters, cancellable, callback) {
    Gio.DBus.session.call(
        busName,
        path,
        iface,
        method,
        parameters,
        null,
        Gio.DBusCallFlags.NO_AUTO_START,
        -1,
        cancellable,
        (connection, result) => {
            let reply = null;
            let error = null;
            try {
                reply = connection.call_finish(result);
            } catch (e) {
                error = e;
            }
            callback?.(reply, error);
        }
    );
}

// Explicit signal subscriptions rather than Gio.DBusProxy: a proxy keeps its
// match rule until the garbage collector finalizes it, which would leave
// rules behind after the preview closes or the extension is disabled.
export class MprisPlayer {
    constructor(busName, onChanged) {
        this.busName = busName;
        this.pid = 0;
        this._onChanged = onChanged;
        this._cancellable = new Gio.Cancellable();
        this._root = null;
        this._player = null;
        this._lastLength = null;
        this._listeners = new Map();
        this._seekedListeners = new Map();
        this._retryId = 0;
        this._retries = 0;
        this._seekedSubscriptionId = Gio.DBus.session.signal_subscribe(
            busName,
            PLAYER_INTERFACE,
            'Seeked',
            MPRIS_PATH,
            null,
            Gio.DBusSignalFlags.NONE,
            (_connection, _sender, _path, _iface, _signal, parameters) => {
                const [position] = parameters.deepUnpack();
                for (const callback of [...this._seekedListeners.values()])
                    callback(position);
            }
        );
        this._subscriptionId = Gio.DBus.session.signal_subscribe(
            busName,
            PROPERTIES_INTERFACE,
            'PropertiesChanged',
            MPRIS_PATH,
            null,
            Gio.DBusSignalFlags.NONE,
            (_connection, _sender, _path, _iface, _signal, parameters) =>
                this._onPropertiesChanged(parameters)
        );
        this._load();
        dbusCall(
            'org.freedesktop.DBus',
            '/org/freedesktop/DBus',
            'org.freedesktop.DBus',
            'GetConnectionUnixProcessID',
            new GLib.Variant('(s)', [busName]),
            this._cancellable,
            (reply, error) => {
                if (error || !reply)
                    return;
                this.pid = reply.deepUnpack()[0];
                this._changed();
            }
        );
    }

    get ready() {
        return this._root !== null && this._player !== null;
    }

    get active() {
        const status = this._player?.PlaybackStatus;
        return this.ready && (status === 'Playing' || status === 'Paused');
    }

    get playing() {
        return this._player?.PlaybackStatus === 'Playing';
    }

    get canPlay() {
        return this._player?.CanPlay === true;
    }

    get canPause() {
        return this._player?.CanPause === true;
    }

    get canGoNext() {
        return this._player?.CanGoNext === true;
    }

    get canGoPrevious() {
        return this._player?.CanGoPrevious === true;
    }

    get volume() {
        const volume = this._player?.Volume;
        return typeof volume === 'number' ? volume : null;
    }

    // Browsers may leave out the track id, and report the length late or
    // only while paused.
    get seekTrack() {
        const metadata = this._player?.Metadata;
        const id = metadata?.['mpris:trackid'];
        const length = Math.round(metadata?.['mpris:length']);
        if (this._player?.CanSeek === false || !Number.isSafeInteger(length) || length <= 0)
            return null;

        const rate = this._player.Rate;
        return {
            id: typeof id === 'string' && GLib.variant_is_object_path(id) &&
                id !== NO_TRACK ? id : null,
            key: trackIdentity(metadata),
            length,
            rate: Number.isFinite(rate) ? rate : 1,
        };
    }

    get desktopEntry() {
        return this._root?.DesktopEntry ?? '';
    }

    get identity() {
        return this._root?.Identity ?? '';
    }

    subscribe(owner, callback) {
        this._listeners.set(owner, callback);
    }

    unsubscribe(owner) {
        this._listeners?.delete(owner);
    }

    subscribeSeeked(owner, callback) {
        this._seekedListeners.set(owner, callback);
    }

    unsubscribeSeeked(owner) {
        this._seekedListeners?.delete(owner);
    }

    playPause() {
        this._invoke('PlayPause');
    }

    next() {
        this._invoke('Next');
    }

    previous() {
        this._invoke('Previous');
    }

    getPosition(cancellable, callback) {
        dbusCall(
            this.busName,
            MPRIS_PATH,
            PROPERTIES_INTERFACE,
            'Get',
            new GLib.Variant('(ss)', [PLAYER_INTERFACE, 'Position']),
            cancellable,
            reply => {
                const position = reply?.recursiveUnpack()[0];
                callback(Number.isSafeInteger(position) && position >= 0 ? position : null);
            }
        );
    }

    // Without a track id the position can only be reached relative to where
    // the player is.
    setPosition(trackId, position, currentPosition) {
        const track = this.seekTrack;
        if (!this._cancellable || !track || track.id !== trackId)
            return;

        const target = Math.round(Math.min(track.length, Math.max(0, position)));
        if (trackId)
            this._invoke('SetPosition', new GLib.Variant('(ox)', [trackId, target]));
        else
            this._invoke('Seek', new GLib.Variant('(x)', [target - Math.round(currentPosition)]));
    }

    refresh() {
        if (!this._cancellable)
            return;

        dbusCall(
            this.busName,
            MPRIS_PATH,
            PROPERTIES_INTERFACE,
            'GetAll',
            new GLib.Variant('(s)', [PLAYER_INTERFACE]),
            this._cancellable,
            (reply, error) => {
                if (error || !reply || !this._cancellable)
                    return;

                const properties = {...reply.recursiveUnpack()[0]};
                delete properties.Position;
                this._rememberLength(properties);
                if (JSON.stringify(properties) === JSON.stringify(this._player))
                    return;

                this._player = properties;
                this._changed();
            }
        );
    }

    setVolume(volume) {
        if (!this._player || !this._cancellable)
            return;

        const value = Math.max(0, volume);
        this._player.Volume = value;
        dbusCall(
            this.busName,
            MPRIS_PATH,
            PROPERTIES_INTERFACE,
            'Set',
            new GLib.Variant('(ssv)', [
                PLAYER_INTERFACE,
                'Volume',
                new GLib.Variant('d', value),
            ]),
            this._cancellable,
            null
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
        Gio.DBus.session.signal_unsubscribe(this._seekedSubscriptionId);
        this._seekedSubscriptionId = 0;
        this._listeners.clear();
        this._listeners = null;
        this._seekedListeners.clear();
        this._seekedListeners = null;
        this._onChanged = null;
        this._root = null;
        this._player = null;
    }

    _invoke(method, parameters = null) {
        if (!this._cancellable)
            return;

        dbusCall(
            this.busName,
            MPRIS_PATH,
            PLAYER_INTERFACE,
            method,
            parameters,
            this._cancellable,
            null
        );
    }

    _load() {
        this._loadInterface(MPRIS_NAMESPACE, properties => {
            this._root = properties;
        });
        this._loadInterface(PLAYER_INTERFACE, properties => {
            this._rememberLength(properties);
            this._player = properties;
        });
    }

    _loadInterface(iface, apply) {
        dbusCall(
            this.busName,
            MPRIS_PATH,
            PROPERTIES_INTERFACE,
            'GetAll',
            new GLib.Variant('(s)', [iface]),
            this._cancellable,
            (reply, error) => {
                if (error) {
                    if (!error.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                        this._scheduleRetry();
                    return;
                }
                apply({...reply.recursiveUnpack()[0]});
                this._changed();
            }
        );
    }

    // Some players claim their bus name a moment before exporting the object.
    _scheduleRetry() {
        if (this._retryId || this._retries >= LOAD_RETRY_LIMIT)
            return;

        this._retries++;
        this._retryId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            LOAD_RETRY_INTERVAL,
            () => {
                this._retryId = 0;
                if (!this._root)
                    this._loadInterface(MPRIS_NAMESPACE, p => (this._root = p));
                if (!this._player) {
                    this._loadInterface(PLAYER_INTERFACE, p => {
                        this._rememberLength(p);
                        this._player = p;
                    });
                }
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    _onPropertiesChanged(parameters) {
        const [iface, changed, invalidated] = parameters.recursiveUnpack();
        const target = iface === PLAYER_INTERFACE
            ? this._player
            : iface === MPRIS_NAMESPACE ? this._root : null;
        if (!target)
            return;

        if (target === this._player && changed.Metadata)
            this._rememberLength(changed);
        Object.assign(target, changed);
        for (const name of invalidated)
            delete target[name];
        this._changed();
        // An invalidated property carries no value, so ask for it.
        if (invalidated.length > 0 && target === this._player)
            this.refresh();
    }

    // Players such as Firefox send the length only with some updates. A
    // metadata update without one keeps the length of the same track and
    // forgets it when another track begins.
    _rememberLength(properties) {
        const metadata = properties.Metadata;
        if (!metadata)
            return;

        const identity = trackIdentity(metadata);
        const length = metadata['mpris:length'];
        if (typeof length === 'number' && length > 0) {
            this._lastLength = {identity, length};
        } else if (identity !== null && this._lastLength?.identity === identity) {
            metadata['mpris:length'] = this._lastLength.length;
        } else {
            this._lastLength = null;
        }
    }

    _changed() {
        this._onChanged?.(this);
        for (const callback of [...this._listeners.values()])
            callback(this);
    }
}

// Tracks every MPRIS player on the session bus. Nothing is created per hover:
// the watcher lives while at least one preview controller wants media controls.
class MprisPlayerWatcher {
    constructor() {
        this._players = new Map();
        this._listeners = new Map();
        this._activeSignature = '';
        this._cancellable = new Gio.Cancellable();
        this._ownerChangedId = Gio.DBus.session.signal_subscribe(
            'org.freedesktop.DBus',
            'org.freedesktop.DBus',
            'NameOwnerChanged',
            '/org/freedesktop/DBus',
            MPRIS_NAMESPACE,
            Gio.DBusSignalFlags.MATCH_ARG0_NAMESPACE,
            (_connection, _sender, _path, _iface, _signal, parameters) => {
                const [name, oldOwner, newOwner] = parameters.deepUnpack();
                this._onNameOwnerChanged(name, oldOwner, newOwner);
            }
        );
        dbusCall(
            'org.freedesktop.DBus',
            '/org/freedesktop/DBus',
            'org.freedesktop.DBus',
            'ListNames',
            null,
            this._cancellable,
            (reply, error) => {
                if (error || !reply)
                    return;
                for (const name of reply.deepUnpack()[0])
                    this._addPlayer(name);
            }
        );
    }

    get players() {
        return [...this._players.values()].filter(player => player.active);
    }

    subscribe(owner, callback) {
        this._listeners.set(owner, callback);
    }

    unsubscribe(owner) {
        this._listeners.delete(owner);
    }

    destroy() {
        this._cancellable.cancel();
        this._cancellable = null;
        Gio.DBus.session.signal_unsubscribe(this._ownerChangedId);
        this._ownerChangedId = 0;
        for (const player of this._players.values())
            player.destroy();
        this._players.clear();
        this._players = null;
        this._listeners.clear();
        this._listeners = null;
    }

    _addPlayer(name) {
        if (!name.startsWith(`${MPRIS_NAMESPACE}.`) || this._players.has(name))
            return;

        this._players.set(name, new MprisPlayer(name, () => this._playerChanged()));
    }

    _removePlayer(name) {
        const player = this._players.get(name);
        if (!player)
            return;

        this._players.delete(name);
        player.destroy();
        this._playerChanged();
    }

    _onNameOwnerChanged(name, oldOwner, newOwner) {
        if (oldOwner)
            this._removePlayer(name);
        if (newOwner)
            this._addPlayer(name);
    }

    // Listeners only hear about players coming and going or starting and
    // stopping; per-player state updates reach the controls directly.
    _playerChanged() {
        const signature = this.players
            .map(player => `${player.busName}:${player.pid}`)
            .sort()
            .join('|');
        if (signature === this._activeSignature)
            return;

        this._activeSignature = signature;
        for (const callback of [...this._listeners.values()])
            callback();
    }
}

let sharedWatcher = null;
const sharedWatcherOwners = new Set();

export function acquireMprisPlayerWatcher(owner) {
    sharedWatcherOwners.add(owner);
    sharedWatcher ??= new MprisPlayerWatcher();
    return sharedWatcher;
}

export function releaseMprisPlayerWatcher(owner) {
    sharedWatcherOwners.delete(owner);
    if (sharedWatcherOwners.size > 0 || !sharedWatcher)
        return;

    sharedWatcher.destroy();
    sharedWatcher = null;
}
