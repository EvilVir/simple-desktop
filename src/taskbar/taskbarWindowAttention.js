// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';

import {hoverRenderScale} from '../shared/applicationAnimations.js';
import {
    WINDOW_ATTENTION_ANIMATION,
    WINDOW_ATTENTION_HIGHLIGHT_STYLE,
    WINDOW_ATTENTION_SETTING_KEYS,
    WINDOW_ATTENTION_SETTINGS,
} from '../shared/windowAttentionSettings.js';
import {taskbarFocusWindow} from './taskbarItemWindows.js';

const DEFAULT_COLOR = [255, 152, 0];
const GLOW_BLUR = 12;
const UNDERLINE_THICKNESS = 3;
const UNDERLINE_LENGTH_RATIO = 0.7;
const MIN_FRAME_DURATION = 20;
const RETRY_DELAY = 250;
const OPPOSITE_EDGE = {
    top: 'bottom',
    bottom: 'top',
    left: 'right',
    right: 'left',
};

function parseColor(value) {
    const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(value);
    if (hex)
        return hex.slice(1, 4).map(part => parseInt(part, 16));

    const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(value);
    if (rgb)
        return rgb.slice(1, 4).map(Number);

    return DEFAULT_COLOR;
}

function clamp(value, minimum, maximum) {
    return Math.min(maximum, Math.max(minimum, value));
}

// Every effect ends back at rest. The bounce travels away from the screen
// edge the panel sits on, the shake along the panel.
function attentionFrames(effect, iconSize, position) {
    const vertical = position === 'left' || position === 'right';
    const away = position === 'top' || position === 'left' ? 1 : -1;
    const lift = clamp(iconSize * 0.35, 8, 22);
    const shift = clamp(iconSize * 0.14, 3, 8);
    const moveAway = amount => vertical
        ? {translation_x: away * amount}
        : {translation_y: away * amount};
    const moveAlong = amount => vertical
        ? {translation_y: amount}
        : {translation_x: amount};
    const out = Clutter.AnimationMode.EASE_OUT_QUAD;
    const into = Clutter.AnimationMode.EASE_IN_QUAD;
    const smooth = Clutter.AnimationMode.EASE_IN_OUT_QUAD;
    switch (effect) {
    case WINDOW_ATTENTION_ANIMATION.BOUNCE:
        return [
            {...moveAway(lift), duration: 200, mode: out},
            {...moveAway(0), duration: 180, mode: into},
            {...moveAway(lift * 0.45), duration: 130, mode: out},
            {...moveAway(0), duration: 120, mode: into},
        ];
    case WINDOW_ATTENTION_ANIMATION.SQUEEZE:
        return [
            {scale_x: 1.22, scale_y: 0.78, duration: 130, mode: out},
            {scale_x: 0.84, scale_y: 1.18, duration: 150, mode: smooth},
            {scale_x: 1.1, scale_y: 0.92, duration: 120, mode: smooth},
            {scale_x: 1, scale_y: 1, duration: 120, mode: out},
        ];
    case WINDOW_ATTENTION_ANIMATION.SHAKE:
        return [
            {...moveAlong(shift), duration: 50, mode: smooth},
            {...moveAlong(-shift), duration: 100, mode: smooth},
            {...moveAlong(shift), duration: 100, mode: smooth},
            {...moveAlong(-shift), duration: 100, mode: smooth},
            {...moveAlong(0), duration: 50, mode: smooth},
        ];
    case WINDOW_ATTENTION_ANIMATION.PULSE:
        return [
            {scale_x: 1.25, scale_y: 1.25, duration: 160, mode: out},
            {scale_x: 1, scale_y: 1, duration: 160, mode: into},
            {scale_x: 1.15, scale_y: 1.15, duration: 130, mode: out},
            {scale_x: 1, scale_y: 1, duration: 130, mode: into},
        ];
    case WINDOW_ATTENTION_ANIMATION.WIGGLE:
        return [
            {rotation_angle_z: -14, duration: 70, mode: smooth},
            {rotation_angle_z: 14, duration: 140, mode: smooth},
            {rotation_angle_z: -10, duration: 120, mode: smooth},
            {rotation_angle_z: 8, duration: 110, mode: smooth},
            {rotation_angle_z: 0, duration: 80, mode: out},
        ];
    }
    return [];
}

function restActor(actor) {
    actor.set_pivot_point(0.5, 0.5);
    actor.scale_x = 1;
    actor.scale_y = 1;
    actor.translation_x = 0;
    actor.translation_y = 0;
    actor.rotation_angle_z = 0;
}

// Marks the application icons whose windows asked for attention: a highlight
// that stays until the window is focused and an animation that repeats the
// configured number of times while the application is not in front.
export class TaskbarWindowAttentionController {
    constructor({
        settings,
        attentionModel,
        getItems,
        windowsForItem,
        getIconSize,
        appearanceController,
    }) {
        this._settings = settings;
        this._attentionModel = attentionModel;
        this._getItems = getItems;
        this._windowsForItem = windowsForItem;
        this._getIconSize = getIconSize;
        this._appearanceController = appearanceController;
        this._states = new Map();
    }

    enable() {
        this._attentionModel.connectObject('changed', () => this.sync(), this);
        for (const key of [...WINDOW_ATTENTION_SETTING_KEYS, 'panel-position']) {
            this._settings.connectObject(
                `changed::${key}`, () => this._restart(), this
            );
        }
        St.Settings.get().connectObject(
            'notify::enable-animations', () => this._restart(), this
        );
    }

    destroy() {
        this._attentionModel.disconnectObject(this);
        this._settings.disconnectObject(this);
        St.Settings.get().disconnectObject(this);
        for (const [item, state] of this._states) {
            item.disconnectObject(this);
            this._stopMotion(item, state);
            item._taskbarAttentionMark.hide();
        }
        this._states.clear();
        this._states = null;
        this._attentionModel = null;
        this._settings = null;
        this._getItems = null;
        this._windowsForItem = null;
        this._getIconSize = null;
        this._appearanceController = null;
    }

    sync() {
        for (const item of this._getItems())
            this.syncItem(item);
    }

    syncItem(item) {
        const marked = this._attentionModel.hasMarks()
            ? this._attentionModel.markedWindows(this._windowsForItem(item))
            : [];
        if (marked.length === 0) {
            this._clear(item);
            return;
        }

        const state = this._state(item);
        this._syncHighlight(item);
        if (this._isInFront(marked))
            this._stopMotion(item, state);
        else
            this._startMotion(item, state);
    }

    syncGeometry(item) {
        if (this._states?.has(item))
            this._syncHighlight(item);
    }

    _restart() {
        for (const [item, state] of this._states) {
            this._stopMotion(item, state);
            state.plays = 0;
            state.done = false;
        }
        this.sync();
    }

    _state(item) {
        let state = this._states.get(item);
        if (state)
            return state;

        state = {timeoutId: 0, playing: false, plays: 0, done: false};
        this._states.set(item, state);
        // The item is gone by then, so only the timer needs to be released.
        item.connectObject('destroy', () => {
            this._releaseTimer(state);
            this._states?.delete(item);
        }, this);
        return state;
    }

    _clear(item) {
        const state = this._states.get(item);
        if (!state)
            return;

        item.disconnectObject(this);
        this._stopMotion(item, state);
        this._states.delete(item);
        item._taskbarAttentionMark.hide();
    }

    // The application of a marked window is in front. For a folder that is
    // the member the window belongs to, not any application in the folder.
    _isInFront(markedWindows) {
        const focused = taskbarFocusWindow();
        if (!focused)
            return false;

        const focusedApp = this._attentionModel.applicationOf(focused);
        return markedWindows.some(window =>
            this._attentionModel.applicationOf(window) === focusedApp);
    }

    _syncHighlight(item) {
        const mark = item._taskbarAttentionMark;
        if (!this._settings.get_boolean(WINDOW_ATTENTION_SETTINGS.highlightEnabled)) {
            mark.hide();
            return;
        }

        const [red, green, blue] = parseColor(
            this._settings.get_string(WINDOW_ATTENTION_SETTINGS.highlightColor)
        );
        const rgba = alpha => `rgba(${red}, ${green}, ${blue}, ${alpha})`;
        const renderScale = hoverRenderScale(this._settings);
        const glass = this._appearanceController.glassRect(item);
        const radius = (this._appearanceController.highlightCornerRadius() ?? 0) *
            renderScale;
        let {x, y, width, height} = glass;
        let style;
        switch (this._settings.get_string(WINDOW_ATTENTION_SETTINGS.highlightStyle)) {
        case WINDOW_ATTENTION_HIGHLIGHT_STYLE.FILL:
            style = `background-color: ${rgba(0.6)};border-radius: ${radius}px;`;
            break;
        case WINDOW_ATTENTION_HIGHLIGHT_STYLE.UNDERLINE: {
            const edge = OPPOSITE_EDGE[this._appearanceController.indicatorPosition()] ??
                'top';
            const horizontal = edge === 'top' || edge === 'bottom';
            const length = Math.round(
                (horizontal ? width : height) * UNDERLINE_LENGTH_RATIO
            );
            if (horizontal) {
                x += Math.round((width - length) / 2);
                y += edge === 'bottom' ? height - UNDERLINE_THICKNESS : 0;
                width = length;
                height = UNDERLINE_THICKNESS;
            } else {
                y += Math.round((height - length) / 2);
                x += edge === 'right' ? width - UNDERLINE_THICKNESS : 0;
                height = length;
                width = UNDERLINE_THICKNESS;
            }
            style = `background-color: ${rgba(1)};` +
                `border-radius: ${UNDERLINE_THICKNESS * renderScale}px;`;
            break;
        }
        default:
            style = `background-color: ${rgba(0.22)};border-radius: ${radius}px;` +
                `box-shadow: inset 0 0 ${GLOW_BLUR * renderScale}px ${2 * renderScale}px ${rgba(0.95)};`;
        }
        mark.set_position(x, y);
        mark.set_size(width * renderScale, height * renderScale);
        mark.set_scale(1 / renderScale, 1 / renderScale);
        mark.set_style(style);
        mark.opacity = Math.round(
            this._settings.get_int(WINDOW_ATTENTION_SETTINGS.highlightOpacity) * 2.55
        );
        mark.show();
    }

    _startMotion(item, state) {
        if (state.timeoutId || state.playing || state.done)
            return;

        this._play(item, state);
    }

    _play(item, state) {
        state.timeoutId = 0;
        const effect = this._settings.get_string(WINDOW_ATTENTION_SETTINGS.animation);
        if (effect === WINDOW_ATTENTION_ANIMATION.NONE ||
            !St.Settings.get().enable_animations) {
            state.done = true;
            return;
        }

        const actor = item._taskbarIconClickTarget;
        if (!actor.get_stage() || !actor.has_allocation()) {
            // A folder member is laid out only once its popup is open.
            this._schedule(item, state, RETRY_DELAY);
            return;
        }

        const speed = this._settings.get_int(WINDOW_ATTENTION_SETTINGS.animationSpeed);
        const frames = attentionFrames(
            effect,
            this._getIconSize(),
            this._settings.get_string('panel-position')
        );
        restActor(actor);
        state.playing = true;
        let index = 0;
        const next = () => {
            if (!this._states?.has(item))
                return;

            if (index === frames.length) {
                state.playing = false;
                this._finishPlay(item, state);
                return;
            }

            const {duration, mode, ...properties} = frames[index++];
            actor.ease({
                ...properties,
                duration: Math.max(
                    MIN_FRAME_DURATION,
                    Math.round(duration * 100 / speed)
                ),
                mode,
                onComplete: next,
            });
        };
        next();
    }

    _finishPlay(item, state) {
        state.plays++;
        const count = this._settings.get_int(WINDOW_ATTENTION_SETTINGS.repeatCount);
        if (count > 0 && state.plays >= count) {
            state.done = true;
            return;
        }

        this._schedule(
            item,
            state,
            this._settings.get_int(WINDOW_ATTENTION_SETTINGS.repeatInterval) * 1000
        );
    }

    _schedule(item, state, delay) {
        this._releaseTimer(state);
        state.timeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, delay, () => {
            state.timeoutId = 0;
            if (this._states?.has(item))
                this.syncItem(item);
            return GLib.SOURCE_REMOVE;
        });
    }

    _releaseTimer(state) {
        if (!state.timeoutId)
            return;

        GLib.Source.remove(state.timeoutId);
        state.timeoutId = 0;
    }

    _stopMotion(item, state) {
        this._releaseTimer(state);
        if (!state.playing)
            return;

        state.playing = false;
        const actor = item._taskbarIconClickTarget;
        actor.remove_all_transitions();
        restActor(actor);
    }
}
