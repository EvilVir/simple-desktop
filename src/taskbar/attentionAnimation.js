// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The animation an Attention style picks (windowAttentionSettings.js:
// ATTENTION_ANIMATION_CHOICES): its frames, its timing, and a player that
// repeats it on an element such as a window card while its window wants
// attention. The taskbar icons play it with their mark and spark in
// taskbarWindowAttention.js.

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';

import * as IconGrid from 'resource:///org/gnome/shell/ui/iconGrid.js';

import {APPLICATION_CLICK_ANIMATION} from '../shared/applicationAnimations.js';
import {ATTENTION_MOTION, WINDOW_ATTENTION_SETTINGS} from '../shared/windowAttentionSettings.js';
import {clickAnimationFrames} from './taskbarClickAnimation.js';

// The base durations are played this much faster at the speed shown as 100%.
const SPEED_REFERENCE = 1.125;
const MIN_FRAME_DURATION = 20;
// How long GNOME's launch zoom plays (iconGrid.js zoomOutActor).
export const LAUNCH_ZOOM_DURATION = 250;
const RETRY_DELAY = 250;
const MOTION_REST = Object.freeze({
    scale_x: 1,
    scale_y: 1,
    translation_x: 0,
    translation_y: 0,
    rotation_angle_z: 0,
    rotation_angle_y: 0,
});

// A base duration at the speed of the Window Attention settings (percent).
export function attentionDuration(duration, speed) {
    return Math.max(MIN_FRAME_DURATION, Math.round(duration * 100 / (speed * SPEED_REFERENCE)));
}

// Every effect ends back at rest. Distance is how far the icon travels at the
// peak and zoom how large it gets there (1 keeps the size); "away" is the
// direction from the screen edge the panel sits on, "along" the panel.
// - Hop: jumps distance away and is zoom large at the top.
// - Squeeze: squashes to zoom wide, then stretches to zoom tall while lifting
//   distance away; the other axis follows at 1 / zoom.
// - Shake: swings distance along the panel to either side, zoom large while
//   it shakes.
// - Wiggle: the tip swings distance to either side, which sets the angle from
//   half the icon size (at most 45 degrees), and the icon is zoom large while
//   it wiggles.
// The second, smaller beat of an effect uses a fraction of both amounts.
export function attentionFrames(effect, iconSize, position, distance, zoom) {
    const vertical = position === 'left' || position === 'right';
    const away = position === 'top' || position === 'left' ? 1 : -1;
    const moveAway = amount => vertical
        ? {translation_x: away * amount}
        : {translation_y: away * amount};
    const moveAlong = amount => vertical
        ? {translation_y: amount}
        : {translation_x: amount};
    const grow = amount => ({scale_x: amount, scale_y: amount});
    const part = fraction => 1 + (zoom - 1) * fraction;
    const out = Clutter.AnimationMode.EASE_OUT_QUAD;
    const into = Clutter.AnimationMode.EASE_IN_QUAD;
    const smooth = Clutter.AnimationMode.EASE_IN_OUT_QUAD;
    switch (effect) {
    case ATTENTION_MOTION.HOP:
        return [
            {...moveAway(distance), ...grow(zoom), duration: 200, mode: out},
            {...moveAway(0), ...grow(1), duration: 180, mode: into},
            {...moveAway(distance * 0.45), ...grow(part(0.45)), duration: 130, mode: out},
            {...moveAway(0), ...grow(1), duration: 120, mode: into},
        ];
    case ATTENTION_MOTION.SQUEEZE:
        return [
            {scale_x: zoom, scale_y: 1 / zoom, duration: 130, mode: out},
            {
                ...moveAway(distance),
                scale_x: 1 / zoom,
                scale_y: zoom,
                duration: 150,
                mode: smooth,
            },
            {
                ...moveAway(distance * 0.4),
                scale_x: part(0.45),
                scale_y: 1 / part(0.45),
                duration: 120,
                mode: smooth,
            },
            {...moveAway(0), ...grow(1), duration: 120, mode: out},
        ];
    case ATTENTION_MOTION.SHAKE:
        return [
            {...moveAlong(distance), ...grow(zoom), duration: 50, mode: smooth},
            {...moveAlong(-distance), duration: 100, mode: smooth},
            {...moveAlong(distance), duration: 100, mode: smooth},
            {...moveAlong(-distance), duration: 100, mode: smooth},
            {...moveAlong(0), ...grow(1), duration: 50, mode: smooth},
        ];
    case ATTENTION_MOTION.WIGGLE: {
        const angle = Math.min(
            45,
            Math.atan2(distance, iconSize / 2) * 180 / Math.PI
        );
        return [
            {rotation_angle_z: -angle, ...grow(zoom), duration: 70, mode: smooth},
            {rotation_angle_z: angle, duration: 140, mode: smooth},
            {rotation_angle_z: -angle * 0.7, duration: 120, mode: smooth},
            {rotation_angle_z: angle * 0.55, duration: 110, mode: smooth},
            {rotation_angle_z: 0, ...grow(1), duration: 80, mode: out},
        ];
    }
    }
    // The click animations play as they do on a click.
    return clickAnimationFrames(effect) ?? [];
}

// Plays the Attention animation of a place (the setting animationKey) on an
// actor while sync(true) holds: again after the repeat interval, as often as
// the Window Attention settings say. Elements without a panel edge move
// up, as on a bottom panel.
export class AttentionActorAnimation {
    constructor(settings, actor, animationKey) {
        this._settings = settings;
        this._actor = actor;
        this._key = animationKey;
        this._active = false;
        this._plays = 0;
        this._timeoutId = 0;
        this._waiting = false;
        // An element off the screen, like an item of a closed menu, plays
        // once it is shown again.
        actor.connectObject(
            'notify::mapped', () => {
                if (this._waiting && actor.mapped)
                    this._play();
            },
            'destroy', () => this.destroy(),
            this);
    }

    sync(wanted) {
        if (wanted === this._active || !this._actor)
            return;
        this._active = wanted;
        this._plays = 0;
        if (wanted)
            this._play();
        else
            this._stop();
    }

    destroy() {
        this._active = false;
        this._stop();
        this._actor?.disconnectObject(this);
        this._actor = null;
        this._settings = null;
    }

    _play() {
        this._timeoutId = 0;
        this._waiting = false;
        const effect = this._settings.get_string(this._key);
        if (effect === APPLICATION_CLICK_ANIMATION.NONE || !St.Settings.get().enable_animations)
            return;
        const actor = this._actor;
        if (!actor.mapped) {
            this._waiting = true;
            return;
        }
        if (!actor.has_allocation()) {
            this._wait(RETRY_DELAY);
            return;
        }
        if (effect === APPLICATION_CLICK_ANIMATION.GNOME_ZOOM_OUT) {
            IconGrid.zoomOutActor(actor);
            this._wait(LAUNCH_ZOOM_DURATION, () => this._played());
            return;
        }
        const speed = this._settings.get_int(WINDOW_ATTENTION_SETTINGS.animationSpeed);
        const frames = attentionFrames(effect, Math.min(actor.width, actor.height), 'bottom',
            this._settings.get_int(WINDOW_ATTENTION_SETTINGS.animationDistance),
            this._settings.get_int(WINDOW_ATTENTION_SETTINGS.animationZoom) / 100);
        actor.set_pivot_point(0.5, 0.5);
        let index = 0;
        const next = () => {
            if (!this._active)
                return;
            if (index === frames.length) {
                this._played();
                return;
            }
            // Only the motion is eased: a card keeps its own opacity.
            const {duration, mode, ...properties} = frames[index++];
            delete properties.opacity;
            actor.ease({
                ...properties,
                duration: attentionDuration(duration, speed),
                mode,
                onStopped: finished => {
                    if (finished)
                        next();
                },
            });
        };
        next();
    }

    _played() {
        this._plays++;
        const count = this._settings.get_int(WINDOW_ATTENTION_SETTINGS.repeatCount);
        if (count > 0 && this._plays >= count)
            return;
        this._wait(this._settings.get_int(WINDOW_ATTENTION_SETTINGS.repeatInterval) * 1000);
    }

    _wait(delay, done = () => this._play()) {
        this._timeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, delay, () => {
            this._timeoutId = 0;
            done();
            return GLib.SOURCE_REMOVE;
        });
    }

    _stop() {
        this._waiting = false;
        if (this._timeoutId) {
            GLib.Source.remove(this._timeoutId);
            this._timeoutId = 0;
        }
        const actor = this._actor;
        if (!actor)
            return;
        for (const property of Object.keys(MOTION_REST))
            actor.remove_transition(property.replaceAll('_', '-'));
        actor.set(MOTION_REST);
    }
}
