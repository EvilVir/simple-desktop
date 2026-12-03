// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {Slider} from 'resource:///org/gnome/shell/ui/slider.js';

const UPDATE_INTERVAL = 250;
const POLL_INTERVAL_US = 1_000_000;

function formatPosition(position) {
    const seconds = Math.floor(position / 1_000_000);
    const minutes = Math.floor(seconds / 60);
    const remainder = String(seconds % 60).padStart(2, '0');
    if (minutes < 60)
        return `${minutes}:${remainder}`;

    return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:${remainder}`;
}

export const PreviewMediaTimeline = GObject.registerClass(
class PreviewMediaTimeline extends St.BoxLayout {
    constructor(player) {
        super({
            style_class: 'simple-taskbar-preview-media-timeline',
            visible: false,
        });

        this._player = player;
        this._active = false;
        this._track = null;
        this._rate = 0;
        this._sample = null;
        this._dragging = false;
        this._dragTrackId = null;
        this._pollId = 0;
        this._lastRead = 0;
        this._request = null;

        this._elapsed = new St.Label({y_align: Clutter.ActorAlign.CENTER});
        this._duration = new St.Label({y_align: Clutter.ActorAlign.CENTER});
        this._slider = new Slider(0);
        this._slider.add_style_class_name('simple-taskbar-preview-media-seek-slider');
        this._slider.label_actor = this._elapsed;
        this.add_child(this._elapsed);
        this.add_child(this._slider);
        this.add_child(this._duration);

        this._valueChangedId = this._slider.connect('notify::value', () => {
            if (!this._track)
                return;
            if (this._dragging)
                this._elapsed.text = formatPosition(this._slider.value * this._track.length);
            else
                this._seek(this._track.id);
        });
        this._slider.connectObject(
            'drag-begin', () => {
                this._dragging = true;
                this._dragTrackId = this._track?.id;
            },
            'drag-end', () => {
                this._dragging = false;
                this._seek(this._dragTrackId);
                this._dragTrackId = null;
            },
            this
        );
        this.connect('destroy', () => {
            this.setActive(false);
            this._slider.disconnectObject(this);
            this._slider.disconnect(this._valueChangedId);
            this._player = null;
        });
    }

    setActive(active) {
        this._active = active;
        this.sync();
    }

    sync() {
        const track = this._active ? this._player.seekTrack : null;
        if (!track || track.id !== this._track?.id || track.length !== this._track.length)
            this._stopPolling();
        this._track = track;
        if (!track)
            return;

        this._duration.text = formatPosition(track.length);
        const now = GLib.get_monotonic_time();
        const rate = this._player.playing ? track.rate : 0;
        if (rate !== this._rate) {
            if (this._sample)
                this._sample = {position: this._positionAt(now), time: now};
            this._rate = rate;
            this._cancelRead();
            this._lastRead = 0;
        }

        if (this._pollId)
            return;

        this._tick();
        this._pollId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, UPDATE_INTERVAL, () => {
            this._tick();
            return GLib.SOURCE_CONTINUE;
        });
    }

    _tick() {
        const now = GLib.get_monotonic_time();
        if (!this._request && now - this._lastRead >= POLL_INTERVAL_US)
            this._readPosition(now);
        this._updateSlider(now);
    }

    _readPosition(now) {
        this._lastRead = now;
        const request = new Gio.Cancellable();
        this._request = request;
        this._player.getPosition(request, position => {
            if (this._request !== request)
                return;

            this._request = null;
            const time = GLib.get_monotonic_time();
            this._sample = position === null ? null : {position, time};
            this._updateSlider(time);
        });
    }

    _positionAt(time) {
        const position = this._sample.position + (time - this._sample.time) * this._rate;
        return Math.min(this._track.length, Math.max(0, position));
    }

    _updateSlider(now) {
        this.visible = this._sample !== null;
        if (!this._sample || this._dragging)
            return;

        const position = this._positionAt(now);
        this._slider.block_signal_handler(this._valueChangedId);
        this._slider.value = position / this._track.length;
        this._slider.unblock_signal_handler(this._valueChangedId);
        this._elapsed.text = formatPosition(position);
    }

    _seek(trackId) {
        if (!this._sample || trackId !== this._track?.id)
            return;

        const position = Math.round(this._slider.value * this._track.length);
        const now = GLib.get_monotonic_time();
        this._cancelRead();
        this._lastRead = now;
        this._player.setPosition(trackId, position);
        this._sample = {position, time: now};
        this._updateSlider(now);
    }

    _cancelRead() {
        const request = this._request;
        this._request = null;
        request?.cancel();
    }

    _stopPolling() {
        if (this._pollId)
            GLib.Source.remove(this._pollId);
        this._pollId = 0;
        this._lastRead = 0;
        this._cancelRead();
        this._sample = null;
        this.visible = false;
    }
});
