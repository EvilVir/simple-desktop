// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Gvc from 'gi://Gvc';
import Shell from 'gi://Shell';
import St from 'gi://St';

import {getMixerControl} from 'resource:///org/gnome/shell/ui/status/volume.js';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';

import {clickCameFromKeyboard, getScrollDelta} from '../inputUtils.js';
import {findStreamApp} from '../integration/volumeMixerController.js';
import {PreviewVolumePopover} from './previewVolumePopover.js';

const VOLUME_SET_INTERVAL = 60;
const VOLUME_ECHO_HOLD = 400;
const VOLUME_SCROLL_STEP = 0.02;

function volumeIconName(value) {
    if (value <= 0)
        return 'audio-volume-muted-symbolic';
    if (value < 0.34)
        return 'audio-volume-low-symbolic';
    if (value < 0.67)
        return 'audio-volume-medium-symbolic';
    return 'audio-volume-high-symbolic';
}

// Changes the sound streams of the app, or the player itself without any.
export const PreviewVolumeButton = GObject.registerClass(
class PreviewVolumeButton extends St.Button {
    constructor(player, app, onPopoverChanged) {
        super({
            style_class: 'simple-taskbar-preview-media-button',
            can_focus: true,
            track_hover: true,
            accessible_name: _('Volume'),
            child: new St.Icon({icon_name: 'audio-volume-high-symbolic', icon_size: 16}),
        });
        this._player = player;
        this._app = app;
        this._onPopoverChanged = onPopoverChanged;
        this._control = getMixerControl();
        this._streams = [];
        this._dragging = false;
        this._applying = false;
        this._lastUserChange = 0;
        this._pendingVolume = null;
        this._volumeSetId = 0;

        this.popover = new PreviewVolumePopover(this, () => this._onPopoverChanged(false));
        this._slider = this.popover.slider;
        this._sliderChangedId = this._slider.connect('notify::value', () => this._sliderChanged());
        this._slider.connectObject(
            'drag-begin', () => (this._dragging = true),
            'drag-end', () => {
                this._dragging = false;
                this._flushVolume();
            },
            this
        );
        this._control.connectObject(
            'state-changed', () => this._syncStreams(),
            'stream-added', () => this._syncStreams(),
            'stream-removed', () => this._syncStreams(),
            this
        );
        this.connect('clicked', () => this._togglePopover());
        this.connect('scroll-event', (_button, event) => {
            this._slider.value = Math.clamp(
                this._slider.value - getScrollDelta(event, VOLUME_SCROLL_STEP), 0, 1);
            return Clutter.EVENT_STOP;
        });
        this.connect('notify::mapped', () => {
            if (!this.mapped)
                this.deactivate();
        });
        this.connect('destroy', () => this._onDestroy());
        this._syncStreams();
    }

    syncPlayer() {
        if (this._streams.length === 0)
            this._syncSlider();
    }

    deactivate() {
        if (!this.popover)
            return;

        this.popover.dismiss();
        if (this._volumeSetId)
            GLib.Source.remove(this._volumeSetId);
        this._volumeSetId = 0;
        this._flushVolume();
    }

    _togglePopover() {
        if (this.popover.visible) {
            this.popover.dismiss(true);
            return;
        }

        this.popover.showAtButton(clickCameFromKeyboard());
        this._onPopoverChanged(true);
    }

    _syncStreams() {
        const appSystem = Shell.AppSystem.get_default();
        const streams = this._control.get_state() === Gvc.MixerControlState.READY
            ? this._control.get_sink_inputs().filter(stream =>
                !stream.is_event_stream && findStreamApp(stream, appSystem) === this._app)
            : [];
        for (const stream of this._streams)
            stream.disconnectObject(this);
        for (const stream of streams) {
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
        const [stream] = this._streams;
        if (!stream)
            return this._player.volume;
        return stream.is_muted ? 0 : stream.volume / this._control.get_vol_max_norm();
    }

    // Echoes of our own volume changes would otherwise drag the thumb back.
    _userIsChangingVolume() {
        return this._applying || this._dragging || this._pendingVolume !== null ||
            GLib.get_monotonic_time() / 1000 - this._lastUserChange < VOLUME_ECHO_HOLD;
    }

    _syncSlider() {
        if (this._userIsChangingVolume())
            return;

        const volume = this._currentVolume();
        this.visible = volume !== null;
        if (volume === null) {
            this.popover.dismiss();
            return;
        }

        const value = Math.clamp(volume, 0, 1);
        this._slider.block_signal_handler(this._sliderChangedId);
        this._slider.value = value;
        this._slider.unblock_signal_handler(this._sliderChangedId);
        this.child.icon_name = volumeIconName(value);
    }

    _sliderChanged() {
        const value = this._slider.value;
        this.child.icon_name = volumeIconName(value);
        this._lastUserChange = GLib.get_monotonic_time() / 1000;
        if (this._streams.length === 0) {
            this._queueVolume(value);
            return;
        }

        const volume = Math.round(value * this._control.get_vol_max_norm());
        this._applying = true;
        for (const stream of this._streams) {
            if (stream.is_muted !== volume < 1)
                stream.change_is_muted(volume < 1);
            stream.volume = volume;
            stream.push_volume();
        }
        this._applying = false;
    }

    _queueVolume(value) {
        this._pendingVolume = value;
        if (this._volumeSetId)
            return;

        this._flushVolume();
        this._volumeSetId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, VOLUME_SET_INTERVAL, () => {
            this._volumeSetId = 0;
            this._flushVolume();
            return GLib.SOURCE_REMOVE;
        });
    }

    _flushVolume() {
        const value = this._pendingVolume;
        this._pendingVolume = null;
        if (value !== null)
            this._player.setVolume(value);
    }

    _onDestroy() {
        this.deactivate();
        this._control.disconnectObject(this);
        for (const stream of this._streams)
            stream.disconnectObject(this);
        this._streams = [];
        this._slider.disconnectObject(this);
        this._slider.disconnect(this._sliderChangedId);
        this._sliderChangedId = 0;
        this._slider = null;
        this.popover.destroy();
        this.popover = null;
        this._onPopoverChanged = null;
        this._control = null;
        this._player = null;
        this._app = null;
    }
});
