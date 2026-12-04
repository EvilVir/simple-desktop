// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Gvc from 'gi://Gvc';
import Shell from 'gi://Shell';
import St from 'gi://St';

import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import {getMixerControl} from 'resource:///org/gnome/shell/ui/status/volume.js';

import {clickCameFromKeyboard, getScrollDelta} from '../inputUtils.js';
import {findStreamApp} from '../integration/volumeMixerController.js';
import {PreviewMediaTimeline} from './previewMediaTimeline.js';
import {PreviewVolumePopover} from './previewVolumePopover.js';

const MAX_PLAYERS_PER_APP = 3;
const ICON_SIZE = 16;
const VOLUME_SET_INTERVAL = 60;
const VOLUME_ECHO_HOLD = 400;
const VOLUME_SCROLL_STEP = 0.02;

function normalizeId(value) {
    return value.toLowerCase().replace(/\.desktop$/, '');
}

function lastSegment(id) {
    return id.slice(id.lastIndexOf('.') + 1);
}

function desktopEntryMatchesApp(entry, app, appSystem) {
    if (!entry)
        return false;

    const desktopId = `${entry}.desktop`;
    if (appSystem.lookup_app(desktopId) === app ||
        appSystem.lookup_heuristic_basename(desktopId) === app)
        return true;

    // Flatpak ids (org.mozilla.firefox) against the short name players report.
    const entryId = normalizeId(entry);
    const appId = normalizeId(app.get_id());
    return entryId === appId ||
        entryId === lastSegment(appId) ||
        appId === lastSegment(entryId);
}

function playerMatchesApp(player, app, windows, appSystem) {
    if (desktopEntryMatchesApp(player.desktopEntry, app, appSystem))
        return true;
    // Browser PWAs share the browser's PID, so a PID is only trusted for
    // players that do not name a desktop entry.
    if (!player.desktopEntry && player.pid &&
        windows.some(window => window.get_pid() === player.pid))
        return true;

    const identity = player.identity.toLowerCase();
    return identity !== '' && identity === app.get_name()?.toLowerCase();
}

function windowForPlayer(player, windows) {
    if (windows.length === 1)
        return windows[0];

    const owners = windows.filter(window =>
        player.pid && window.get_pid() === player.pid);
    return owners.length === 1 ? owners[0] : null;
}

// Each entry pairs a player with the window it belongs to, or null when it can
// only be attributed to the application as a whole.
export function mediaEntriesForApp(players, app, windows) {
    if (!app || windows.length === 0)
        return [];

    const appSystem = Shell.AppSystem.get_default();
    return players
        .filter(player => playerMatchesApp(player, app, windows, appSystem))
        .slice(0, MAX_PLAYERS_PER_APP)
        .map(player => ({player, window: windowForPlayer(player, windows)}));
}

export function isInsideMediaStrip(actor) {
    for (let current = actor; current; current = current.get_parent()) {
        if (current instanceof PreviewMediaStrip)
            return true;
    }
    return false;
}

function volumeIconName(value) {
    if (value <= 0)
        return 'audio-volume-muted-symbolic';
    if (value < 0.34)
        return 'audio-volume-low-symbolic';
    if (value < 0.67)
        return 'audio-volume-medium-symbolic';
    return 'audio-volume-high-symbolic';
}

export const PreviewMediaStrip = GObject.registerClass(
class PreviewMediaStrip extends St.BoxLayout {
    constructor({player, app, width, onVolumePopoverChanged}) {
        super({
            style_class: 'simple-taskbar-preview-media',
            orientation: Clutter.Orientation.VERTICAL,
            x_align: Clutter.ActorAlign.CENTER,
            width,
            reactive: true,
        });

        this._player = player;
        this._app = app;
        this._control = getMixerControl();
        this._appSystem = Shell.AppSystem.get_default();
        this._streams = [];
        this._dragging = false;
        this._applying = false;
        this._lastUserChange = 0;
        this._pendingVolume = null;
        this._volumeSetId = 0;

        this._previousButton = this._createButton(
            'media-skip-backward-symbolic',
            _('Previous'),
            () => this._player.previous()
        );
        this._playButton = this._createButton(
            'media-playback-start-symbolic',
            _('Play'),
            () => this._player.playPause()
        );
        this._nextButton = this._createButton(
            'media-skip-forward-symbolic',
            _('Next'),
            () => this._player.next()
        );
        this._onVolumePopoverChanged = onVolumePopoverChanged;
        this._volumeButton = this._createButton(
            'audio-volume-high-symbolic',
            _('Volume'),
            () => this._toggleVolumePopover()
        );
        this._volumeButton.add_style_class_name('simple-taskbar-preview-media-volume-button');
        this._volumeButton.connect('scroll-event', (_button, event) => {
            this._slider.value = Math.min(1, Math.max(0,
                this._slider.value - getScrollDelta(event, VOLUME_SCROLL_STEP)
            ));
            return Clutter.EVENT_STOP;
        });
        this._volumePopover = new PreviewVolumePopover(this._volumeButton, () =>
            this._onVolumePopoverChanged(this, false));
        this._slider = this._volumePopover.slider;

        const buttons = new St.BoxLayout({
            style_class: 'simple-taskbar-preview-media-buttons',
            x_align: Clutter.ActorAlign.CENTER,
        });
        for (const button of [
            this._previousButton,
            this._playButton,
            this._nextButton,
            this._volumeButton,
        ])
            buttons.add_child(button);
        this.add_child(buttons);
        this._timeline = new PreviewMediaTimeline(player);
        this.add_child(this._timeline);
        this._timeline.connectObject('notify::visible', () => this._syncCompact(), this);
        this._syncCompact();
        this.connect('notify::mapped', () => {
            if (this.mapped)
                this._timeline.setActive(true);
            else
                this.deactivate();
        });

        this._sliderChangedId = this._slider.connect(
            'notify::value',
            () => this._sliderChanged()
        );
        this._slider.connectObject(
            'drag-begin', () => (this._dragging = true),
            'drag-end', () => {
                this._dragging = false;
                this._flushVolume();
            },
            this
        );
        player.subscribe(this, () => this._syncPlayer());
        this._control.connectObject(
            'state-changed', () => this._syncStreams(),
            'stream-added', () => this._syncStreams(),
            'stream-removed', () => this._syncStreams(),
            this
        );
        this.connect('destroy', () => this._onDestroy());
        this._syncPlayer();
        this._syncStreams();
    }

    _createButton(iconName, accessibleName, onClicked) {
        const button = new St.Button({
            style_class: 'simple-taskbar-preview-media-button',
            reactive: true,
            can_focus: true,
            track_hover: true,
            accessible_name: accessibleName,
            child: new St.Icon({
                icon_name: iconName,
                icon_size: ICON_SIZE,
            }),
        });
        button.connect('clicked', onClicked);
        return button;
    }

    // Without the seek row the buttons are the last row, and their own padding
    // leaves more room below the visible controls than the seek row does.
    _syncCompact() {
        if (this._timeline.visible)
            this.remove_style_class_name('simple-taskbar-preview-media-compact');
        else
            this.add_style_class_name('simple-taskbar-preview-media-compact');
    }

    _syncPlayer() {
        const player = this._player;
        this._setSensitive(this._previousButton, player.canGoPrevious);
        this._setSensitive(this._nextButton, player.canGoNext);
        this._setSensitive(
            this._playButton,
            player.playing ? player.canPause : player.canPlay
        );
        this._playButton.child.icon_name = player.playing
            ? 'media-playback-pause-symbolic'
            : 'media-playback-start-symbolic';
        this._playButton.accessible_name = player.playing ? _('Pause') : _('Play');
        if (this._streams.length === 0)
            this._syncSlider();
        this._timeline.sync();
    }

    _setSensitive(button, sensitive) {
        button.reactive = sensitive;
        button.can_focus = sensitive;
        if (sensitive)
            button.remove_style_pseudo_class('insensitive');
        else
            button.add_style_pseudo_class('insensitive');
    }

    get volumePopover() {
        return this._volumePopover;
    }

    _toggleVolumePopover() {
        if (this._volumePopover.visible) {
            this._volumePopover.dismiss(true);
            return;
        }

        this._volumePopover.showAtButton(clickCameFromKeyboard());
        this._onVolumePopoverChanged(this, true);
    }

    deactivate() {
        this._timeline.setActive(false);
        this._volumePopover.dismiss();
        if (this._volumeSetId)
            GLib.Source.remove(this._volumeSetId);
        this._volumeSetId = 0;
        this._flushVolume();
    }

    _findStreams() {
        if (this._control.get_state() !== Gvc.MixerControlState.READY)
            return [];

        return this._control.get_sink_inputs().filter(stream =>
            !stream.is_event_stream &&
            findStreamApp(stream, this._appSystem) === this._app);
    }

    _syncStreams() {
        const streams = this._findStreams();
        for (const stream of this._streams) {
            if (!streams.includes(stream))
                stream.disconnectObject(this);
        }
        for (const stream of streams) {
            if (this._streams.includes(stream))
                continue;
            stream.connectObject(
                'notify::volume', () => this._syncSlider(),
                'notify::is-muted', () => this._syncSlider(),
                this
            );
        }
        this._streams = streams;
        this._syncSlider();
    }

    _currentVolume() {
        if (this._streams.length > 0) {
            const stream = this._streams[0];
            return stream.is_muted
                ? 0
                : stream.volume / this._control.get_vol_max_norm();
        }
        return this._player.volume;
    }

    // Echoes of our own volume changes would otherwise drag the thumb back.
    _userIsChangingVolume() {
        return this._dragging || this._pendingVolume !== null ||
            GLib.get_monotonic_time() / 1000 - this._lastUserChange < VOLUME_ECHO_HOLD;
    }

    _syncSlider() {
        if (this._applying || this._userIsChangingVolume())
            return;

        const volume = this._currentVolume();
        this._volumeButton.visible = volume !== null;
        if (volume === null) {
            this._volumePopover.dismiss();
            return;
        }

        const value = Math.min(1, Math.max(0, volume));
        this._slider.block_signal_handler(this._sliderChangedId);
        this._slider.value = value;
        this._slider.unblock_signal_handler(this._sliderChangedId);
        this._volumeButton.child.icon_name = volumeIconName(value);
    }

    _sliderChanged() {
        const value = this._slider.value;
        this._volumeButton.child.icon_name = volumeIconName(value);
        this._lastUserChange = GLib.get_monotonic_time() / 1000;
        if (this._streams.length === 0) {
            this._queueVolume(value);
            return;
        }

        const volume = Math.round(value * this._control.get_vol_max_norm());
        this._applying = true;
        for (const stream of this._streams) {
            if (volume >= 1 && stream.is_muted)
                stream.change_is_muted(false);
            stream.volume = volume;
            if (volume < 1 && !stream.is_muted)
                stream.change_is_muted(true);
            stream.push_volume();
        }
        this._applying = false;
    }

    _queueVolume(value) {
        this._pendingVolume = value;
        if (this._volumeSetId)
            return;

        this._flushVolume();
        this._volumeSetId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            VOLUME_SET_INTERVAL,
            () => {
                this._volumeSetId = 0;
                this._flushVolume();
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    _flushVolume() {
        const value = this._pendingVolume;
        this._pendingVolume = null;
        if (value !== null)
            this._player.setVolume(value);
    }

    _onDestroy() {
        this.deactivate();
        this._slider.disconnectObject(this);
        this._player.unsubscribe(this);
        this._control.disconnectObject(this);
        for (const stream of this._streams)
            stream.disconnectObject(this);
        this._streams = [];
        this._slider.disconnect(this._sliderChangedId);
        this._sliderChangedId = 0;
        this._volumePopover.destroy();
        this._volumePopover = null;
        this._slider = null;
        this._onVolumePopoverChanged = null;
        this._player = null;
        this._app = null;
        this._control = null;
        this._appSystem = null;
    }
});
