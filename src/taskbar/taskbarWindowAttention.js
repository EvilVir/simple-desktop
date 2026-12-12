// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {highlightCss, syncSurfaceGradient} from '../shared/gradientPaint.js';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Graphene from 'gi://Graphene';
import Meta from 'gi://Meta';
import St from 'gi://St';

import {highlightBlurEnabled} from '../panel/highlightBlur.js';
import {HIGHLIGHT_FADE_DURATION, setHighlightLayerOpacity} from '../panel/highlightLayerFade.js';
import {hoverRenderScale} from '../shared/applicationAnimations.js';
import {
    HIGHLIGHT_APPEARANCE_SETTINGS,
    HIGHLIGHT_THEME,
    highlightFadeStyle,
    highlightTheme,
    setHighlightLayerStyle,
    TASKBAR_HIGHLIGHT_SETTING_KEYS,
} from '../shared/classicHighlightSettings.js';
import {themedKey, withThemedSiblings} from '../shared/themedKeys.js';
import {
    WINDOW_ATTENTION_ANIMATION,
    WINDOW_ATTENTION_HIGHLIGHT_EFFECT,
    WINDOW_ATTENTION_SETTING_KEYS,
    WINDOW_ATTENTION_SETTINGS,
} from '../shared/windowAttentionSettings.js';
import {taskbarFocusWindow} from './taskbarItemWindows.js';
import {
    FOLDER_ITEM_ATTENTION, NO_ATTENTION_BLUR, iconStateStylesAssigned, iconSurfaceCss,
} from './taskbarIconStyles.js';

function showAttentionLayer(layer, opacity, fade) {
    if (fade && !layer.visible)
        layer.opacity = 0;
    layer._taskbarAttentionFadingOut = false;
    layer.show();
    setHighlightLayerOpacity(layer, opacity, fade);
}

function hideAttentionLayer(layer, fade, afterHide = null) {
    const hide = () => {
        layer._taskbarAttentionFadingOut = false;
        layer.hide();
        afterHide?.();
    };
    if (!fade || !layer.visible) {
        if (layer._taskbarAttentionFadingOut)
            layer.remove_transition('opacity');
        hide();
        return;
    }

    if (layer._taskbarAttentionFadingOut)
        return;

    layer._taskbarAttentionFadingOut = true;
    setHighlightLayerOpacity(layer, 0, true);
    const transition = layer.get_transition('opacity');
    if (transition) {
        transition.connect('completed', () => {
            if (layer._taskbarAttentionFadingOut)
                hide();
        });
    } else {
        hide();
    }
}

const DEFAULT_COLOR = [255, 152, 0];
// The base durations are played this much faster at the speed shown as 100%.
const SPEED_REFERENCE = 1.125;
const GLOW_BLUR = 12;
const GLOW_SPREAD = 1;
const LINE_THICKNESS = 3;
const LINE_LENGTH_RATIO = 0.7;
// The spark of the border runs one lap in this many milliseconds, before the
// speed is applied.
const BORDER_LAP_DURATION = 1125;
// The settings preview plays at most this many times, at most this many
// seconds apart.
const PREVIEW_PLAYS = 2;
const PREVIEW_MAX_INTERVAL = 2;
// The stock highlight color of the dark and the light theme.
const STOCK_COLOR = '#eeeeec';
const STOCK_LIGHT_COLOR = '#000000';
const MIN_FRAME_DURATION = 20;
const MOTION_PROPERTIES = [
    'scale_x',
    'scale_y',
    'translation_x',
    'translation_y',
    'rotation_angle_z',
];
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

// Every effect ends back at rest. Distance is how far the icon travels at the
// peak and zoom how large it gets there (1 keeps the size); "away" is the
// direction from the screen edge the panel sits on, "along" the panel.
// - Bounce: jumps distance away and is zoom large at the top.
// - Squeeze: squashes to zoom wide, then stretches to zoom tall while lifting
//   distance away; the other axis follows at 1 / zoom.
// - Shake: swings distance along the panel to either side, zoom large while
//   it shakes.
// - Wiggle: the tip swings distance to either side, which sets the angle from
//   half the icon size (at most 45 degrees), and the icon is zoom large while
//   it wiggles.
// The second, smaller beat of an effect uses a fraction of both amounts.
function attentionFrames(effect, iconSize, position, distance, zoom) {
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
    case WINDOW_ATTENTION_ANIMATION.BOUNCE:
        return [
            {...moveAway(distance), ...grow(zoom), duration: 200, mode: out},
            {...moveAway(0), ...grow(1), duration: 180, mode: into},
            {...moveAway(distance * 0.45), ...grow(part(0.45)), duration: 130, mode: out},
            {...moveAway(0), ...grow(1), duration: 120, mode: into},
        ];
    case WINDOW_ATTENTION_ANIMATION.SQUEEZE:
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
    case WINDOW_ATTENTION_ANIMATION.SHAKE:
        return [
            {...moveAlong(distance), ...grow(zoom), duration: 50, mode: smooth},
            {...moveAlong(-distance), duration: 100, mode: smooth},
            {...moveAlong(distance), duration: 100, mode: smooth},
            {...moveAlong(-distance), duration: 100, mode: smooth},
            {...moveAlong(0), ...grow(1), duration: 50, mode: smooth},
        ];
    case WINDOW_ATTENTION_ANIMATION.WIGGLE: {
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

// The mark and the running indicators move with the icon, so they are
// transformed about the center of the icon, which is not the center of the
// glass they are drawn in.
function restMotions(item) {
    const [iconWidth, iconHeight] = item._taskbarIconContainer.get_size();
    const center = item._taskbarIconContainer.apply_transform_to_point(
        new Graphene.Point3D({x: iconWidth / 2, y: iconHeight / 2, z: 0})
    );
    for (const motion of [
        item._taskbarAttentionMotion,
        item._taskbarIndicatorMotion,
    ]) {
        restActor(motion);
        const [width, height] = motion.get_size();
        const [ok, x, y] = motion.transform_stage_point(center.x, center.y);
        if (ok && width > 0 && height > 0)
            motion.set_pivot_point(x / width, y / height);
    }
}

function isLightTheme(actor) {
    for (let parent = actor; parent; parent = parent.get_parent()) {
        if (parent.has_style_class_name?.('simple-taskbar-theme-light'))
            return true;
    }

    return false;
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
        getOpenFolder,
        onPlaying,
    }) {
        this._settings = settings;
        this._attentionModel = attentionModel;
        this._getItems = getItems;
        this._windowsForItem = windowsForItem;
        this._getIconSize = getIconSize;
        this._appearanceController = appearanceController;
        this._getOpenFolder = getOpenFolder;
        this._onPlaying = onPlaying;
        this._states = new Map();
        this._laidOut = new Set();
        this._laidOutLaterId = 0;
    }

    enable() {
        this._attentionModel.connectObject('changed', () => this.sync(), this);
        for (const key of [...WINDOW_ATTENTION_SETTING_KEYS, 'panel-position']) {
            this._settings.connectObject(
                `changed::${key}`, () => this._restart(), this
            );
        }
        for (const key of withThemedSiblings([
            ...TASKBAR_HIGHLIGHT_SETTING_KEYS,
            'running-indicator-position',
            'windows-xp-theme-enabled',
            'custom-indicator-colors-enabled',
            'match-icon-color',
            'focused-indicator-color',
            'unfocused-indicator-color',
        ])) {
            this._settings.connectObject(
                `changed::${key}`, () => this._syncHighlights(), this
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
        if (this._laidOutLaterId)
            global.compositor.get_laters().remove(this._laidOutLaterId);
        this._laidOut = null;
        for (const [item, state] of this._states) {
            item.disconnectObject(this);
            this._stopMotion(item, state);
            this._hideHighlight(item, false);
        }
        this._states.clear();
        this._states = null;
        this._attentionModel = null;
        this._settings = null;
        this._getItems = null;
        this._windowsForItem = null;
        this._getIconSize = null;
        this._appearanceController = null;
        this._getOpenFolder = null;
        this._onPlaying = null;
    }

    sync() {
        for (const item of this._getItems())
            this.syncItem(item);
    }

    syncItem(item, windows = null) {
        const marked = this._attentionModel.hasMarks()
            ? this._attentionModel.markedWindows(windows ?? this._windowsForItem(item))
            : [];
        if (marked.length === 0) {
            this._clear(item);
            return;
        }

        const state = this._state(item);
        state.preview = marked.every(window =>
            this._attentionModel.isPreview(window));
        // The preview can be among real marks, like those of a folder with
        // the preferences and another application in it.
        state.hasPreview = marked.some(window =>
            this._attentionModel.isPreview(window));
        if (!state.hasPreview)
            state.previewReported = false;
        this._syncHighlight(item);
        if (this._isInFront(marked)) {
            this._stopMotion(item, state);
            // Nothing plays while the application of a real mark is in
            // front, the preview among the marks included.
            this._reportPreview(state, false);
        } else if (item === this._getOpenFolder()) {
            // While the popup of a folder is open, only the members in it
            // play. The folder keeps its count and plays again once the
            // popup closes.
            this._stopMotion(item, state);
        } else {
            this._startMotion(item, state);
        }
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
            state.previewReported = false;
        }
        this.sync();
    }

    _state(item) {
        let state = this._states.get(item);
        if (state)
            return state;

        state = {
            timeoutId: 0,
            playing: false,
            lapping: false,
            overlay: false,
            jumping: false,
            plays: 0,
            done: false,
            preview: false,
            hasPreview: false,
            previewReported: false,
            bindings: [],
        };
        this._states.set(item, state);
        // The item is gone by then, so only the timer needs to be released.
        item.connectObject('destroy', () => {
            state.bindings = [];
            if (state.playing || state.overlay)
                this._onPlaying(item, false);
            this._releaseTimer(state);
            this._states?.delete(item);
        }, this);
        // An item synced before it was on the stage, like a member of a
        // folder popup, takes the colors of its theme once it is laid out
        // there.
        item.connectObject('stage-views-changed', () => {
            if (item.mapped)
                this._queueHighlight(item);
        }, this);
        return state;
    }

    // The stage views of an item change while the stage is laid out, so its
    // highlight is synced before the next redraw.
    _queueHighlight(item) {
        this._laidOut.add(item);
        if (this._laidOutLaterId)
            return;

        this._laidOutLaterId = global.compositor.get_laters().add(
            Meta.LaterType.BEFORE_REDRAW,
            () => {
                this._laidOutLaterId = 0;
                for (const laidOut of this._laidOut) {
                    if (this._states.has(laidOut))
                        this._syncHighlight(laidOut);
                }
                this._laidOut.clear();
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    _clear(item) {
        const state = this._states.get(item);
        if (!state)
            return;

        item.disconnectObject(this);
        this._stopMotion(item, state);
        this._hideHighlight(item);
        this._states.delete(item);
    }

    _hideHighlight(item, fade = iconStateStylesAssigned(item, this._settings)) {
        this._appearanceController.syncAttentionLabelStyle(item, null);
        const mark = item._taskbarAttentionMark;
        hideAttentionLayer(mark, fade, () => item._taskbarHighlightBlur.setTargetOverride(mark, NO_ATTENTION_BLUR));
        hideAttentionLayer(item._taskbarAttentionLine, fade);
        hideAttentionLayer(item._taskbarAttentionBorder, fade);
        this._syncOverlay(item);
    }

    // The scroll view of the taskbar and the panel clip a halo drawn past the
    // item, so a mark with a glow is drawn above the panel, like the icon is
    // while it jumps, for as long as the mark is shown.
    _syncOverlay(item) {
        const state = this._states?.get(item);
        const wanted = Boolean(state) && (state.playing || (
            item._taskbarAttentionMark.visible &&
            !item._taskbarAttentionMark._taskbarAttentionFadingOut &&
            this._settings.get_string(WINDOW_ATTENTION_SETTINGS.highlightEffect) ===
                WINDOW_ATTENTION_HIGHLIGHT_EFFECT.GLOW));
        if (!state || (wanted === state.overlay && state.playing === state.jumping))
            return;

        state.overlay = wanted;
        state.jumping = state.playing;
        this._onPlaying(item, wanted, state.playing);
    }

    _syncHighlights() {
        for (const item of this._states.keys())
            this._syncHighlight(item);
    }

    // The application of a marked window is in front. For a folder that is
    // the member the window belongs to, not any application in the folder.
    // The preview of the settings is played whether it is in front or not.
    _isInFront(markedWindows) {
        const focused = taskbarFocusWindow();
        if (!focused)
            return false;

        const focusedApp = this._attentionModel.applicationOf(focused);
        return markedWindows.some(window =>
            !this._attentionModel.isPreview(window) &&
            this._attentionModel.applicationOf(window) === focusedApp);
    }

    // The mark is the highlight of the chosen highlight style drawn on the
    // icon, tinted with the attention color, with an optional effect on top.
    _syncHighlight(item) {
        // Off the stage, the item has no theme to take the colors from.
        if (!item.get_stage())
            return;

        const mark = item._taskbarAttentionMark;
        const line = item._taskbarAttentionLine;
        const border = item._taskbarAttentionBorder;
        if (!this._settings.get_boolean(WINDOW_ATTENTION_SETTINGS.highlightEnabled)) {
            this._hideHighlight(item);
            return;
        }
        const surface = item._taskbarAppFolderId
            ? this._appearanceController.iconStateSurface(item, FOLDER_ITEM_ATTENTION) : null;
        if (surface && (!item._taskbarIconStyleRunning || item._taskbarFocused)) {
            this._hideHighlight(item);
            return;
        }
        this._appearanceController.syncAttentionLabelStyle(item, surface);

        const custom = this._settings.get_boolean(
            WINDOW_ATTENTION_SETTINGS.highlightCustomColor
        );
        const customColor = this._settings.get_string(
            WINDOW_ATTENTION_SETTINGS.highlightColor
        );
        const theme = highlightTheme(item);
        const fade = iconStateStylesAssigned(item, this._settings);
        const light = theme !== HIGHLIGHT_THEME.DARK;
        const highlightColor = this._settings.get_boolean(
            themedKey(HIGHLIGHT_APPEARANCE_SETTINGS.customEnabled, light)
        )
            ? this._settings.get_string(themedKey(HIGHLIGHT_APPEARANCE_SETTINGS.color, light))
            : isLightTheme(item) ? STOCK_LIGHT_COLOR : STOCK_COLOR;
        const effect = this._settings.get_string(
            WINDOW_ATTENTION_SETTINGS.highlightEffect
        );
        // Glow, line and border carry the color: the custom one or, when that
        // is off, the one of the running indicator of the icon.
        const [red, green, blue] = custom
            ? parseColor(customColor)
            : effect === WINDOW_ATTENTION_HIGHLIGHT_EFFECT.NONE
                ? parseColor(highlightColor)
                : this._appearanceController.resolvedIndicatorColor(item);
        const rgba = alpha => `rgba(${red}, ${green}, ${blue}, ${alpha})`;
        const renderScale = hoverRenderScale(this._settings);
        const glass = this._appearanceController.glassRect(item);
        // An effect carries the color, so that the base stays the normal
        // highlight and the effect does not drown in a colored fill.
        const look = this._appearanceController.highlightLook(
            custom && effect === WINDOW_ATTENTION_HIGHLIGHT_EFFECT.NONE
                ? customColor
                : null,
            item.has_style_class_name('focused'),
            theme
        );
        mark.set_style_class_name(
            `simple-taskbar-attention-mark${look ? ` ${look.styleClass}` : ''}`
        );
        let style = highlightCss(mark, look) || 'background-color: rgba(255, 255, 255, 0.35);';
        if (surface?.custom)
            style = `border-radius: ${(this._appearanceController.highlightCornerRadius() ?? 0) * renderScale}px;` +
                (surface.border ? '' : 'border-width: 0;');
        if (surface)
            style += iconSurfaceCss(surface, renderScale,
                surface.custom && syncSurfaceGradient(mark, surface));
        if (effect === WINDOW_ATTENTION_HIGHLIGHT_EFFECT.GLOW) {
            style += `box-shadow: 0 0 ${GLOW_BLUR * renderScale}px ` +
                `${GLOW_SPREAD * renderScale}px ${rgba(0.6)};`;
        }
        mark.set_position(glass.x, glass.y);
        mark.set_size(glass.width * renderScale, glass.height * renderScale);
        mark.set_scale(1 / renderScale, 1 / renderScale);
        const fadeStyle = fade ? highlightFadeStyle(this._settings, theme, HIGHLIGHT_FADE_DURATION) : '';
        setHighlightLayerStyle(mark, fadeStyle + style, Boolean(surface?.custom && !surface.translucent));
        item._taskbarHighlightBlur.setTargetOverride(mark, surface?.blur ?? NO_ATTENTION_BLUR);
        const opacity = surface?.custom ? 255 : Math.round(
            this._settings.get_int(WINDOW_ATTENTION_SETTINGS.highlightOpacity) * 2.55
        );
        showAttentionLayer(mark, opacity, fade);
        this._syncOverlay(item);

        if (effect === WINDOW_ATTENTION_HIGHLIGHT_EFFECT.BORDER) {
            // The spark is shown only while it runs its lap, and the border
            // stands still while animations are off.
            border.set_position(glass.x, glass.y);
            border.set_size(glass.width * renderScale, glass.height * renderScale);
            border.set_scale(1 / renderScale, 1 / renderScale);
            if (fade && !border.visible)
                border.opacity = 0;
            // St scales the lengths in the style of the mark by the theme
            // scale factor, so the border does the same.
            border.sync({
                radius: this._appearanceController.highlightCornerRadius() ?? 0,
                renderScale,
                scaleFactor: St.ThemeContext.get_for_stage(global.stage).scale_factor,
                color: [red, green, blue],
                still: !St.Settings.get().enable_animations,
                light: highlightTheme(item) !== HIGHLIGHT_THEME.DARK,
            });
            border._taskbarAttentionFadingOut = false;
            setHighlightLayerOpacity(border, opacity, fade && border.visible);
        } else {
            hideAttentionLayer(border, fade);
        }

        if (effect !== WINDOW_ATTENTION_HIGHLIGHT_EFFECT.LINE) {
            hideAttentionLayer(line, fade);
            return;
        }

        // The line sits on the edge opposite to the running indicators.
        const edge = OPPOSITE_EDGE[this._appearanceController.indicatorPosition()] ??
            'top';
        const horizontal = edge === 'top' || edge === 'bottom';
        const length = Math.round(
            (horizontal ? glass.width : glass.height) * LINE_LENGTH_RATIO
        );
        const [width, height] = horizontal
            ? [length, LINE_THICKNESS]
            : [LINE_THICKNESS, length];
        line.set_position(
            horizontal
                ? glass.x + Math.round((glass.width - length) / 2)
                : glass.x + (edge === 'right' ? glass.width - LINE_THICKNESS : 0),
            horizontal
                ? glass.y + (edge === 'bottom' ? glass.height - LINE_THICKNESS : 0)
                : glass.y + Math.round((glass.height - length) / 2)
        );
        line.set_size(width, height);
        line.set_style(
            `background-color: ${rgba(1)};border-radius: ${LINE_THICKNESS / 2}px;`
        );
        showAttentionLayer(line, opacity, fade);
    }

    _startMotion(item, state) {
        // The plays of an item can be over before a preview joins its marks,
        // like at once with Animation None.
        if (state.done)
            this._reportPreview(state, false);
        if (state.timeoutId || state.playing || state.lapping || state.done)
            return;

        // A member of a folder plays, with a count of its own, only while
        // the popup of its folder is open, not while it closes.
        if (this._isClosedMember(item))
            return;

        this._play(item, state);
    }

    _isClosedMember(item) {
        return Boolean(item._taskbarAppFolderId) &&
            this._getOpenFolder()?._taskbarApp.folderId !== item._taskbarAppFolderId;
    }

    _play(item, state) {
        state.timeoutId = 0;
        const effect = this._settings.get_string(WINDOW_ATTENTION_SETTINGS.animation);
        // The spark of the border runs a lap each time, with or without an
        // animation of the icon.
        const lap =
            this._settings.get_boolean(WINDOW_ATTENTION_SETTINGS.highlightEnabled) &&
            this._settings.get_string(WINDOW_ATTENTION_SETTINGS.highlightEffect) ===
                WINDOW_ATTENTION_HIGHLIGHT_EFFECT.BORDER;
        if ((effect === WINDOW_ATTENTION_ANIMATION.NONE && !lap) ||
            !St.Settings.get().enable_animations) {
            this._finish(state, false);
            return;
        }

        const actor = item._taskbarIconClickTarget;
        if (!actor.get_stage() || !actor.has_allocation()) {
            // A folder member is laid out only once its popup is open.
            this._schedule(item, state, RETRY_DELAY);
            return;
        }

        const speed = this._settings.get_int(WINDOW_ATTENTION_SETTINGS.animationSpeed);
        // The play ends once both the icon and the spark came to rest.
        let parts = lap && effect !== WINDOW_ATTENTION_ANIMATION.NONE ? 2 : 1;
        const partDone = () => {
            if (--parts === 0 && this._states?.has(item))
                this._finishPlay(item, state);
        };
        if (lap) {
            state.lapping = true;
            item._taskbarAttentionBorder.playLap(
                Math.round(BORDER_LAP_DURATION * 100 / (speed * SPEED_REFERENCE)),
                () => {
                    state.lapping = false;
                    partDone();
                }
            );
        }
        if (effect === WINDOW_ATTENTION_ANIMATION.NONE)
            return;

        const frames = attentionFrames(
            effect,
            this._getIconSize(),
            this._settings.get_string('panel-position'),
            this._settings.get_int(WINDOW_ATTENTION_SETTINGS.animationDistance),
            this._settings.get_int(WINDOW_ATTENTION_SETTINGS.animationZoom) / 100
        );
        const animateHighlight = this._settings.get_boolean(
            WINDOW_ATTENTION_SETTINGS.animateHighlight
        );
        restActor(actor);
        restMotions(item);
        const motions = animateHighlight
            ? [item._taskbarAttentionMotion, item._taskbarIndicatorMotion]
            : [item._taskbarIndicatorMotion];
        state.bindings = motions.flatMap(motion => MOTION_PROPERTIES.map(property =>
            actor.bind_property(
                property, motion, property, GObject.BindingFlags.SYNC_CREATE
            )));
        state.playing = true;
        const markShown = item._taskbarAttentionMark.visible;
        const hideGlass = animateHighlight &&
            (markShown || !highlightBlurEnabled(this._settings));
        this._setGlassHidden(item, hideGlass);
        this._syncOverlay(item);
        let index = 0;
        let ended = false;
        const end = () => {
            ended = true;
            this._releaseBindings(state);
            state.playing = false;
            this._setGlassHidden(item, false);
            this._syncOverlay(item);
            partDone();
        };
        const next = () => {
            if (!this._states?.has(item))
                return;

            if (index === frames.length) {
                end();
                return;
            }

            const {duration, mode, ...properties} = frames[index++];
            const frameDuration = Math.max(
                MIN_FRAME_DURATION,
                Math.round(duration * 100 / (speed * SPEED_REFERENCE))
            );
            actor.ease({
                ...properties,
                duration: frameDuration,
                mode,
            });
            // ease() reports only the first property, but on a busy shell
            // the others can finish a frame later and would be cut short by
            // the next beat, so the beat ends with the last of them.
            const transitions = Object.keys(properties)
                .map(name => actor.get_transition(name.replaceAll('_', '-')))
                .filter(transition => transition);
            let remaining = transitions.length;
            if (remaining === 0) {
                next();
                return;
            }

            for (const transition of transitions) {
                transition.connect('stopped', (_transition, finished) => {
                    if (finished) {
                        if (--remaining === 0)
                            next();
                        return;
                    }

                    // Something else, like the click animation, took the
                    // icon over in the middle of a beat. The play ends there,
                    // so that the next one still comes after the interval.
                    // It ends once the stop is over, as destroying the item
                    // stops it too, and by then the item's state is gone.
                    if (ended || !state.playing || state.timeoutId ||
                        !this._states?.has(item))
                        return;

                    state.timeoutId = GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
                        state.timeoutId = 0;
                        end();
                        // The mark and the indicators stop following the icon.
                        for (const motion of [
                            item._taskbarAttentionMotion,
                            item._taskbarIndicatorMotion,
                        ])
                            restActor(motion);
                        return GLib.SOURCE_REMOVE;
                    });
                });
            }
        };
        next();
    }

    _finishPlay(item, state) {
        if (this._isClosedMember(item))
            return;

        state.plays++;
        if (state.plays >= PREVIEW_PLAYS)
            this._reportPreview(state);
        let count = this._settings.get_int(WINDOW_ATTENTION_SETTINGS.repeatCount);
        if (state.preview)
            count = count === 0 ? PREVIEW_PLAYS : Math.min(count, PREVIEW_PLAYS);
        if (count > 0 && state.plays >= count) {
            this._finish(state);
            return;
        }

        const interval = this._settings.get_int(
            WINDOW_ATTENTION_SETTINGS.repeatInterval
        );
        this._schedule(
            item,
            state,
            (state.preview ? Math.min(interval, PREVIEW_MAX_INTERVAL) : interval) * 1000
        );
    }

    _finish(state, played = true) {
        state.done = true;
        this._reportPreview(state, played);
    }

    // A preview among the marks of an item is reported once, after the item
    // played as often as a preview does or once its plays are over, even if
    // real marks keep it playing, and at once as a static one when the item
    // does not play it.
    _reportPreview(state, played = true) {
        if (!state.hasPreview || state.previewReported)
            return;

        state.previewReported = true;
        this._attentionModel.previewFinished(played);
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

    _setGlassHidden(item, hidden) {
        // The mark substitutes for the icon highlight while it moves.
        item._taskbarGlassMirror.visible = hidden && !item._taskbarAttentionMark.visible;
        item._taskbarGlassHost.opacity = hidden ? 0 : 255;
    }

    _releaseBindings(state) {
        for (const binding of state.bindings)
            binding.unbind();
        state.bindings = [];
    }

    _releaseTimer(state) {
        if (!state.timeoutId)
            return;

        GLib.Source.remove(state.timeoutId);
        state.timeoutId = 0;
    }

    _stopMotion(item, state) {
        this._releaseTimer(state);
        if (state.lapping) {
            state.lapping = false;
            item._taskbarAttentionBorder.stop();
        }
        if (!state.playing)
            return;

        state.playing = false;
        this._setGlassHidden(item, false);
        this._syncOverlay(item);
        this._releaseBindings(state);
        const actor = item._taskbarIconClickTarget;
        actor.remove_all_transitions();
        restActor(actor);
        for (const motion of [
            item._taskbarAttentionMotion,
            item._taskbarIndicatorMotion,
        ])
            restActor(motion);
    }
}
