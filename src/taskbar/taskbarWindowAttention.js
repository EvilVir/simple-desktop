// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Graphene from 'gi://Graphene';
import Meta from 'gi://Meta';
import St from 'gi://St';

import {connectElementStyles, elementEffects} from '../shared/elementStyle.js';
import {syncStyleEffects} from '../shared/styleEffectPaint.js';
import {syncStateEffect} from '../shared/highlightEffectPaint.js';
import {placeSurfaceEffect} from '../shared/surfaceEffectPlaces.js';
import {highlightCss, syncSurfaceGradient} from '../shared/gradientPaint.js';
import {highlightBlurEnabled} from '../panel/highlightBlur.js';
import {HIGHLIGHT_FADE_DURATION} from '../shared/highlightFadeDuration.js';
import {APPLICATION_CLICK_ANIMATION, hoverRenderScale} from '../shared/applicationAnimations.js';
import {
    HIGHLIGHT_THEME,
    highlightFadeStyle,
    highlightTheme,
    setHighlightLayerStyle,
    TASKBAR_HIGHLIGHT_SETTING_KEYS,
} from '../shared/highlightSettings.js';
import {placeRadius} from '../shared/cornerRadius.js';
import {ACCENT_COLOR_KEY, ATTENTION_PLACE, INDICATOR_OPACITY_KEYS, INDICATOR_SOURCE_KEYS} from '../shared/stylePlaces.js';
import {NEUTRAL_ICON_COLOR} from '../shared/iconColor.js';
import {parseColor} from '../shared/surfaceStyle.js';
import {withThemedSiblings} from '../shared/themedKeys.js';
import {
    ATTENTION_PLACE_KEYS,
    SPARK_FIELDS,
    SPARK_PATH,
    WINDOW_ATTENTION_SETTING_KEYS,
    WINDOW_ATTENTION_SETTINGS,
} from '../shared/windowAttentionSettings.js';
import {hideAttentionLayer, showAttentionLayer} from './attentionBorder.js';
import {LAUNCH_ZOOM_DURATION, attentionDuration, attentionFrames} from './attentionAnimation.js';
import {animatePinnedLaunch} from './taskbarItemLifecycle.js';
import {taskbarFocusWindow} from './taskbarItemWindows.js';
import {
    FOLDER_ITEM_ATTENTION, NO_ATTENTION_BLUR, iconStateStylesAssigned, iconSurfaceCss,
} from './taskbarIconStyles.js';

// The Attention option keys of the application icons and of the folder
// popup applications.
const ICON_ATTENTION_KEYS = [ATTENTION_PLACE, FOLDER_ITEM_ATTENTION].map(place => ATTENTION_PLACE_KEYS[place]);
// The look of the spark changes without restarting the animation.
const SPARK_SETTING_KEYS = new Set(ICON_ATTENTION_KEYS.flatMap(keys =>
    SPARK_FIELDS.filter(field => field !== 'spark').map(field => keys[field])));

// The spark of the border runs one lap in this many milliseconds, before the
// speed is applied.
const BORDER_LAP_DURATION = 1125;
// The settings preview plays at most this many times, at most this many
// seconds apart.
const PREVIEW_PLAYS = 2;
const PREVIEW_MAX_INTERVAL = 2;
const MOTION_PROPERTIES = [
    'scale_x',
    'scale_y',
    'translation_x',
    'translation_y',
    'rotation_angle_z',
    'rotation_angle_y',
];
const RETRY_DELAY = 250;

// Back to rest, opacity too: Roll and Dim fade the icon, and a play cut
// short (the window stops asking) left it half transparent (fix list F21).
function restActor(actor) {
    actor.set_pivot_point(0.5, 0.5);
    actor.opacity = 255;
    actor.scale_x = 1;
    actor.scale_y = 1;
    actor.translation_x = 0;
    actor.translation_y = 0;
    actor.rotation_angle_z = 0;
    actor.rotation_angle_y = 0;
}

// The mark and the running indicators move with the icon, so they are
// transformed about the center of the icon, which is not the center of the
// box they are drawn in.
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

// The square the picture of an icon is drawn in, in the coordinates of its
// click target: the content box of the St.Icon with the transform of
// "Normalize icon sizes" (iconNormalizer.js), or an empty one before its
// first layout.
function iconSquare(item) {
    const icon = item._taskbarIcon;
    const [width, height] = icon.allocation.get_size();
    if (!(width > 0 && height > 0))
        return {x: 0, y: 0, side: 0};

    let box = new Clutter.ActorBox({x1: 0, y1: 0, x2: width, y2: height});
    box = icon.peek_theme_node()?.get_content_box(box) ?? box;
    const side = Math.min(box.get_width(), box.get_height());
    const left = box.x1 + (box.get_width() - side) / 2;
    const top = box.y1 + (box.get_height() - side) / 2;
    const transform = icon.get_child_transform();
    const [start, end] = [[left, top], [left + side, top + side]].map(([x, y]) => {
        const point = new Graphene.Point3D({x, y, z: 0});
        return icon.apply_relative_transform_to_point(item._taskbarIconClickTarget,
            transform ? transform.transform_point3d(point) : point);
    });
    return {x: start.x, y: start.y, side: end.x - start.x};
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
        this._attentionModel.connectObject(
            'changed', () => this.sync(),
            'sample-changed', () => this.sync(),
            this
        );
        for (const key of [...WINDOW_ATTENTION_SETTING_KEYS, 'panel-position',
            ...ICON_ATTENTION_KEYS.flatMap(keys => Object.values(keys))]) {
            const sync = SPARK_SETTING_KEYS.has(key) ? () => this._syncHighlights() : () => this._restart();
            this._settings.connectObject(`changed::${key}`, sync, this);
        }
        for (const key of withThemedSiblings([
            ...TASKBAR_HIGHLIGHT_SETTING_KEYS,
            'running-indicator-position',
            'windows-xp-theme-enabled',
            'custom-indicator-colors-enabled',
            'match-icon-color',
            'focused-indicator-color',
            'unfocused-indicator-color',
            ...Object.values(INDICATOR_SOURCE_KEYS),
            ...Object.values(INDICATOR_OPACITY_KEYS),
            ACCENT_COLOR_KEY,
        ])) {
            this._settings.connectObject(
                `changed::${key}`, () => this._syncHighlights(), this
            );
        }
        connectElementStyles(this._settings, [ATTENTION_PLACE, FOLDER_ITEM_ATTENTION],
            () => this._syncHighlights(), this);
        St.Settings.get().connectObject(
            'notify::enable-animations', () => this._restart(), this
        );
        // A new icon theme gives the icons, and so the spark of Icon
        // Dominant, other colors.
        St.TextureCache.get_default().connectObject(
            'icon-theme-changed', () => this._syncHighlights(), this
        );
    }

    destroy() {
        this._attentionModel.disconnectObject(this);
        this._settings.disconnectObject(this);
        St.Settings.get().disconnectObject(this);
        St.TextureCache.get_default().disconnectObject(this);
        if (this._laidOutLaterId)
            global.compositor.get_laters().remove(this._laidOutLaterId);
        this._laidOut = null;
        const items = [...this._states.keys()];
        for (const [item, state] of this._states) {
            item.disconnectObject(this);
            this._followIcon(item, state, false);
            this._stopMotion(item, state);
            this._hideHighlight(item, false);
        }
        this._states.clear();
        this._states = null;
        for (const item of items)
            this._appearanceController.syncAttentionShown(item, false);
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
        const sampleWindow = this._attentionModel.sampleWindow('attention');
        const hasMarks = this._attentionModel.hasMarks();
        if (sampleWindow || hasMarks)
            windows ??= this._windowsForItem(item);
        const sample = Boolean(sampleWindow && windows.includes(sampleWindow));
        const marked = hasMarks ? this._attentionModel.markedWindows(windows) : [];
        if (!sample && marked.length === 0) {
            this._clear(item);
            return;
        }

        const state = this._state(item);
        if (sample !== state.sample) {
            this._stopMotion(item, state);
            state.plays = 0;
            state.done = false;
            state.sample = sample;
        }
        state.preview = !sample && marked.every(window =>
            this._attentionModel.isPreview(window));
        // The preview can be among real marks, like those of a folder with
        // the preferences and another application in it.
        state.hasPreview = marked.some(window =>
            this._attentionModel.isPreview(window));
        if (!state.hasPreview)
            state.previewReported = false;
        this._syncHighlight(item);
        if (!sample && this._isInFront(marked)) {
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
            sample: false,
            preview: false,
            hasPreview: false,
            previewReported: false,
            bindings: [],
            followsIcon: false,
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
        this._followIcon(item, state, false);
        this._stopMotion(item, state);
        this._hideHighlight(item);
        this._states.delete(item);
        // Once the state is gone, so that the new geometry of the button
        // does not draw the mark again.
        this._appearanceController.syncAttentionShown(item, false);
    }

    _hideHighlight(item, fade = true) {
        this._appearanceController.syncAttentionLabelStyle(item, null);
        const mark = item._taskbarAttentionMark;
        hideAttentionLayer(mark, fade, () => item._taskbarHighlightBlur.setTargetOverride(mark, NO_ATTENTION_BLUR));
        syncStateEffect(mark, null, {fade});
        hideAttentionLayer(item._taskbarAttentionBorder, fade);
        this._syncOverlay(item);
    }

    // The scroll view of the taskbar and the panel clip a halo drawn past the
    // item, so a mark with a glow or shadow is drawn above the panel, like the
    // icon is while it moves, for as long as the mark is shown.
    _syncOverlay(item) {
        const state = this._states?.get(item);
        const mark = item._taskbarAttentionMark;
        const wanted = Boolean(state) && (state.playing || (item._taskbarAttentionHalo &&
            mark.visible && !mark._taskbarAttentionFadingOut));
        if (!state || (wanted === state.overlay && state.playing === state.jumping))
            return;

        state.overlay = wanted;
        state.jumping = state.playing;
        this._onPlaying(item, wanted, state.playing);
    }

    _syncHighlights() {
        for (const [item, state] of this._states) {
            this._syncHighlight(item);
            if (state.sample && state.done) {
                state.plays = 0;
                state.done = false;
                this._startMotion(item, state);
            }
        }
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

    // The Attention style of a folder member of its own, or null while it
    // draws that of the application buttons.
    _folderSurface(item) {
        return item._taskbarAppFolderId
            ? this._appearanceController.iconStateSurface(item, FOLDER_ITEM_ATTENTION) : null;
    }

    // The Attention option keys of an item: those of the style it draws. A
    // folder member's Attention style that sets only options has no look of
    // its own: the options it sets are the member's, the others those of the
    // application buttons.
    _keys(item, folderSurface = this._folderSurface(item)) {
        const [app, folder] = ICON_ATTENTION_KEYS;
        if (folderSurface || !item._taskbarAppFolderId)
            return folderSurface ? folder : app;

        return Object.fromEntries(Object.entries(folder).map(([field, key]) =>
            [field, this._settings.styled?.(key) ? key : app[field]]));
    }

    // The shadows and the surface effect of the mark. A folder member whose
    // Attention style sets only some of these has no look of its own, so
    // place is that of the application buttons: it draws the ones it sets
    // and takes the others from there (audit item N15).
    _effects(item, place) {
        const effects = elementEffects(this._settings, place);
        if (!item._taskbarAppFolderId || place === FOLDER_ITEM_ATTENTION)
            return effects;
        const own = elementEffects(this._settings, FOLDER_ITEM_ATTENTION);
        return Object.fromEntries(Object.entries(effects).map(([name, effect]) => [name, own[name] ?? effect]));
    }

    _surfaceEffect(item, place) {
        const own = item._taskbarAppFolderId ? placeSurfaceEffect(this._settings, FOLDER_ITEM_ATTENTION) : null;
        return own ?? placeSurfaceEffect(this._settings, place);
    }

    // The mark is the Attention style drawn on the icon: without a style, the
    // highlight of the chosen highlight style. With the spark on, the border
    // is drawn by the spark's layer.
    _syncHighlight(item) {
        // Off the stage, the item has no theme to take the colors from.
        if (!item.get_stage())
            return;

        const mark = item._taskbarAttentionMark;
        const border = item._taskbarAttentionBorder;
        const folderSurface = this._folderSurface(item);
        if (folderSurface && (!item._taskbarIconStyleRunning || item._taskbarFocused)) {
            this._hideHighlight(item);
            return;
        }
        const place = folderSurface ? FOLDER_ITEM_ATTENTION : ATTENTION_PLACE;
        const surface = folderSurface ??
            this._appearanceController.iconStateSurface(item, ATTENTION_PLACE);
        this._appearanceController.syncAttentionLabelStyle(item, surface);
        this._appearanceController.syncAttentionShown(item, true);
        const effects = this._effects(item, place);
        syncStyleEffects(mark, {...effects, bottom: true});
        // A halo past the item is clipped by the panel unless drawn above it.
        item._taskbarAttentionHalo = Boolean(effects.shadow || effects.glow);

        const keys = this._keys(item, folderSurface);
        const spark = this._settings.get_boolean(keys.spark);
        const theme = highlightTheme(item);
        const fade = iconStateStylesAssigned(item, this._settings);
        // The spark takes the color of the border of the style or, without
        // one or with the color None, that of the running indicator of the
        // icon.
        const [red, green, blue] = surface?.border?.some(Boolean) ? surface.border
            : this._appearanceController.resolvedIndicatorColor(item);
        const renderScale = hoverRenderScale(this._settings);
        const box = this._appearanceController.highlightRect(item);
        const radius = placeRadius(this._settings, place,
            this._appearanceController.highlightCornerRadius(item) ?? 0);
        const look = this._appearanceController.highlightLook(
            null,
            item.has_style_class_name('focused'),
            theme
        );
        mark.set_style_class_name(
            `simple-taskbar-attention-mark${look ? ` ${look.styleClass}` : ''}`
        );
        let style = highlightCss(mark, look) || 'background-color: rgba(255, 255, 255, 0.35);';
        // A folder item keeps the border of its own Attention style below the
        // spark.
        const drawn = surface && spark && !folderSurface?.border
            ? {...surface, border: null, borderWidth: 0}
            : surface;
        if (drawn?.custom)
            style = `border-radius: ${radius * renderScale}px;` +
                (drawn.border ? '' : 'border-width: 0;');
        if (drawn)
            style += iconSurfaceCss(drawn, renderScale,
                drawn.custom && syncSurfaceGradient(mark, drawn));
        // A styled Attention state whose Border is off draws none over the
        // theme look, not the theme border.
        if (drawn && !drawn.custom && !drawn.border && !drawn.themeBorder && !spark)
            style += 'border-color: transparent;';
        mark.set_position(box.x, box.y);
        mark.set_size(box.width * renderScale, box.height * renderScale);
        mark.set_scale(1 / renderScale, 1 / renderScale);
        const fadeStyle = fade ? highlightFadeStyle(this._settings, theme, HIGHLIGHT_FADE_DURATION) : '';
        setHighlightLayerStyle(mark, fadeStyle + style, Boolean(surface?.custom && !surface.translucent));
        item._taskbarHighlightBlur.setTargetOverride(mark, surface?.blur ?? NO_ATTENTION_BLUR);
        const opacity = surface?.custom ? 255 : Math.round(
            this._settings.get_int(WINDOW_ATTENTION_SETTINGS.highlightOpacity) * 2.55
        );
        showAttentionLayer(mark, opacity);
        // The surface effect of the Attention style, below the mark; the
        // Windows XP theme draws none.
        syncStateEffect(mark, this._settings.get_boolean('windows-xp-theme-enabled') ? null
            : this._surfaceEffect(item, place), {
            fade,
            blurRadius: surface?.blur?.enabled ? surface.blur.radius : 0,
            dominant: () => this._appearanceController.dominantColor(item),
        });
        this._syncOverlay(item);

        if (!spark) {
            hideAttentionLayer(border);
            return;
        }

        // The spark is shown only while it runs its lap, and the border
        // stands still, around the button, while animations are off.
        const still = !St.Settings.get().enable_animations;
        // St scales the lengths in the style of the mark by the theme
        // scale factor, so the border does the same.
        const scaleFactor = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        const borderWidth = this._settings.get_int(keys.borderWidth);
        const sparkSize = this._settings.get_int(keys.sparkSize);
        const outline = !still && this._settings.get_string(keys.sparkPath) === SPARK_PATH.ICON
            ? this._appearanceController.iconOutline(item) : null;
        this._placeSpark(item, Boolean(outline));
        let sparkBox = box;
        let outlineRect = null;
        if (outline) {
            const {x, y, side} = iconSquare(item);
            const margin = side > 0 ? Math.ceil(Math.max(sparkSize, borderWidth) * scaleFactor) + 1 : 0;
            sparkBox = {x: x - margin, y: y - margin, width: side + margin * 2, height: side + margin * 2};
            outlineRect = {x: margin * renderScale, y: margin * renderScale, side: side * renderScale};
        }
        border.set_position(sparkBox.x, sparkBox.y);
        border.set_size(sparkBox.width * renderScale, sparkBox.height * renderScale);
        border.set_scale(1 / renderScale, 1 / renderScale);
        border.sync({
            radius,
            renderScale,
            scaleFactor,
            color: [red, green, blue],
            still,
            light: theme !== HIGHLIGHT_THEME.DARK,
            opacity,
            borderWidth,
            sparkColor: this._sparkColor(item, keys),
            sparkSize,
            sparkTrail: this._settings.get_int(keys.sparkTrail) / 100,
            sparkGlow: this._settings.get_int(keys.sparkGlow),
            outline,
            outlineRect,
        });
    }

    // On the edge of the icon the spark is drawn right above the icon, inside
    // the actor every animation of the icon and every clone of it moves, and
    // on the edge of the button with the mark.
    _placeSpark(item, onIcon) {
        const border = item._taskbarAttentionBorder;
        const host = item._taskbarSparkHost;
        this._followIcon(item, this._states?.get(item), onIcon);
        if (onIcon === Boolean(host))
            return;

        border.get_parent().remove_child(border);
        if (onIcon) {
            item._taskbarSparkHost = new St.Widget({
                layout_manager: new Clutter.FixedLayout(),
                x_expand: true,
                y_expand: true,
                reactive: false,
            });
            item._taskbarSparkHost.add_child(border);
            item._taskbarIconClickTarget.insert_child_above(item._taskbarSparkHost, item._taskbarIcon);
        } else {
            item._taskbarSparkHost = undefined;
            host.destroy();
            item._taskbarAttentionMotion.add_child(border);
        }
    }

    // The icon gets another place, size or picture after the mark was synced.
    _followIcon(item, state, follow) {
        if (!state || state.followsIcon === follow)
            return;

        state.followsIcon = follow;
        const icon = item._taskbarIcon;
        if (!follow) {
            icon.disconnectObject(this);
            return;
        }
        const queue = () => this._queueHighlight(item);
        icon.connectObject(
            'notify::allocation', queue,
            'notify::child-transform', queue,
            'notify::translation-x', queue,
            'notify::gicon', queue,
            this
        );
    }

    // The color of the spark: the dominant color of the icon, the accent
    // color, each with its Color transparency, or the color the style sets
    // (null: the color of the border). None paints no spark.
    _sparkColor(item, keys) {
        const source = this._settings.get_string(keys.sparkColorSource);
        if (source === 'none')
            return [0, 0, 0, 0];
        const stored = parseColor(this._settings.get_string(keys.sparkColor));
        const transparency = this._settings.get_int(keys.sparkColorTransparency);
        // An icon without a color gives a neutral one, not the custom color
        // stored below the source.
        const color = source === 'accent' ? parseColor(this._settings.get_string(ACCENT_COLOR_KEY))
            : source === 'dominant' ? this._appearanceController.dominantColor(item) ??
                (stored || transparency ? NEUTRAL_ICON_COLOR : null) : null;
        if (!color)
            return stored;
        const [red, green, blue, alpha = 1] = color;
        return [red, green, blue, alpha * (1 - transparency / 100)];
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
        const keys = this._keys(item);
        const effect = this._settings.get_string(keys.animation);
        const none = effect === APPLICATION_CLICK_ANIMATION.NONE;
        // The spark of the border runs a lap each time, with or without an
        // animation of the icon.
        const lap = this._settings.get_boolean(keys.spark);
        if ((none && !lap) ||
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
        let parts = lap && !none ? 2 : 1;
        const partDone = () => {
            if (--parts === 0 && this._states?.has(item))
                this._finishPlay(item, state);
        };
        if (lap) {
            state.lapping = true;
            item._taskbarAttentionBorder.playLap(
                attentionDuration(BORDER_LAP_DURATION, speed),
                () => {
                    state.lapping = false;
                    partDone();
                }
            );
            // A clone learns only from its source itself that the glow now
            // reaches past the icon.
            if (item._taskbarSparkHost) {
                item._taskbarIconContainer.invalidate_paint_volume();
                item._taskbarSlot.invalidate_paint_volume();
            }
        }
        if (none)
            return;

        if (effect === APPLICATION_CLICK_ANIMATION.GNOME_ZOOM_OUT) {
            // GNOME's zoom plays on a copy of the icon, at its own speed.
            animatePinnedLaunch(item);
            state.timeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, LAUNCH_ZOOM_DURATION, () => {
                state.timeoutId = 0;
                partDone();
                return GLib.SOURCE_REMOVE;
            });
            return;
        }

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
        const hideHighlight = animateHighlight &&
            (markShown || !highlightBlurEnabled(this._settings));
        this._setHighlightHidden(item, hideHighlight);
        this._syncOverlay(item);
        let index = 0;
        let ended = false;
        const end = () => {
            ended = true;
            this._releaseBindings(state);
            state.playing = false;
            this._setHighlightHidden(item, false);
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
            const frameDuration = attentionDuration(duration, speed);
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

    _setHighlightHidden(item, hidden) {
        // The mark substitutes for the icon highlight while it moves.
        item._taskbarHighlightMirror.visible = hidden && !item._taskbarAttentionMark.visible;
        item._taskbarHighlightHost.opacity = hidden ? 0 : 255;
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
        this._setHighlightHidden(item, false);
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
