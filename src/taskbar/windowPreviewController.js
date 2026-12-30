// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Graphene from 'gi://Graphene';
import Meta from 'gi://Meta';
import Pango from 'gi://Pango';
import Shell from 'gi://Shell';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';

import {highlightCss} from '../shared/gradientPaint.js';
import {HighlightBlur} from '../panel/highlightBlur.js';
import {applyPopupCss, MenuPopupBlur, popupSurfaceStyle} from '../panel/menuPopupStyler.js';
import {fadeBlursWith} from '../panel/nativeBlurSurface.js';
import {panelArrowSide} from '../panel/panelMenuPositioner.js';
import {popupEffects, popupPadding} from '../panel/popupSurfaceStyle.js';
import {placeRadiusCss} from '../shared/cornerRadius.js';
import {
    paddingKeysOf, placePaddingCss, readMargin, readPadding, styleMarginCss, WINDOW_CARD_MARGIN_KEY,
    WINDOW_CARD_PADDING_KEY, WINDOW_MINIATURE_PADDING_KEY, WINDOW_POPUP_MARGIN_KEY, WINDOW_TITLE_PADDING_KEY,
} from '../shared/stylePadding.js';
import {PreviewHighlightBlurSettings} from '../shared/highlightScopeSettings.js';
import {
    closePopupMenu,
    extentsRect,
    openPopupMenu,
} from '../popupMenuUtils.js';
import {
    HIGHLIGHT_BLUR_SETTINGS,
    PREVIEW_HIGHLIGHT_STYLE_KEYS,
    previewHighlightLook,
} from '../shared/highlightSettings.js';
import {cardHoverKeys, connectElementStyles, elementEffects, elementText, titleTextAlign} from '../shared/elementStyle.js';
import {closeButtonPlaces, windowPartPlaces} from '../shared/styleGroupData.js';
import {HOVER_ACTION} from '../shared/interactionActions.js';
import {dynamicTaskbarEnabled} from '../shared/panelModeSettings.js';
import {panelPosition} from '../shared/panelPositionUtils.js';
import {
    GLOBAL_POPUP_STYLE_KEYS,
    POPUP_STYLE_SCOPES,
    popupStyleOverrideKeys,
} from '../shared/popupStyleSettings.js';
import {POPUP_SPACING_KEYS, popupLengthStyle} from '../shared/popupSpacing.js';
import {
    WINDOW_CLOSE_BUTTON_KEYS, WINDOW_MINIATURE_HEIGHT_KEY, WINDOW_MINIATURE_WIDTH_KEY, WINDOW_PREVIEW_ICON_KEYS,
} from '../shared/styleOptionPages/windowPopups.js';
import {appendStyle} from '../shared/styleUtils.js';
import {surfaceTextCss} from '../shared/surfaceStyle.js';
import {withThemedSiblings} from '../shared/themedKeys.js';
import {previewTitlePadding} from '../shared/unstyledPadding.js';
import {
    connectPanelThemeChanged,
    disconnectPanelThemeChanged,
    panelUsesLightTheme,
} from '../themeUtils.js';
import {getScrollDelta, PanelScrollDirection, pointerButtonIsPressed} from '../inputUtils.js';
import {sortWindowsByCreation, windowsForTaskbarItem} from './taskbarItemWindows.js';
import {IconDominantColorCache} from './iconDominantColor.js';
import {
    acquireMprisPlayerWatcher,
    releaseMprisPlayerWatcher,
} from './mprisPlayerWatcher.js';
import {
    isInsideMediaStrip,
    mediaEntriesForApp,
    mediaEntriesKey,
    PreviewMediaStrip,
} from './previewMediaControls.js';
import {animatePopupIn, animatePopupOut} from './popupAnimation.js';
import {WindowPreviewMenu} from './windowPreviewMenu.js';
import {WindowPeekController} from './windowPeekController.js';
import {
    createIconTop, destroyNeighbours, positionIconTop, releaseIconTop, stackIconTop, syncNeighbours,
} from './taskbarIconTop.js';
import {TaskbarTooltipController} from './taskbarTooltipController.js';
import {
    alignCloseButton,
    closeButtonCorner,
    popupTitleText,
    stateFadeCss,
    syncMiniatureStyle,
    syncTitleStyle,
    thumbnailEffects,
    thumbnailIcon,
    thumbnailPlace,
    thumbnailShapePlace,
    thumbnailState,
    thumbnailSurface,
    thumbnailSurfaceCss,
    syncTitleRoom,
    titleAlignedVertically,
    watchCloseButtonStyle,
    watchThumbnailPress,
} from '../windowSwitching/windowThumbnailStyle.js';
import {CardShadowRoom} from '../windowSwitching/cardShadowRoom.js';
import {ATTENTION_PLACE_KEYS} from '../shared/windowAttentionSettings.js';
import {AttentionActorAnimation} from './attentionAnimation.js';
import {syncContentShadows, syncStyleEffects} from '../shared/styleEffectPaint.js';
import {connectHighlightMaterial, syncHighlightMaterial} from '../shared/highlightMaterial.js';
import {readStyleEffects, STYLE_EFFECT_KEYS} from '../shared/styleEffects.js';

const PREVIEW_TITLE_PLACES = windowPartPlaces('previewTitle');
const PREVIEW_ICON_PLACE = 'previewIcon';
const HOVER_EFFECT_KEYS = STYLE_EFFECT_KEYS.previewHighlight;
const PREVIEW_MINIATURE_PLACES = windowPartPlaces('previewMiniature');
const PREVIEW_CLOSE_BUTTON_PLACES = closeButtonPlaces('preview');
const ENHANCED_THUMBNAIL_RADIUS = 12;
const PREVIEW_WIDTH = 260;
const PREVIEW_HEIGHT = 146;
const PREVIEW_CLOSE_RECHECK_INTERVAL = 50;
const PREVIEW_REPOSITION_DURATION = 150;
const PREVIEW_SWITCH_SAMPLE_INTERVAL = 40;
const PREVIEW_SWITCH_MAX_DELAY = 300;
// Pointer motions older than this do not tell where the pointer is heading.
const POINTER_TRAIL_AGE = 100;
const POINTER_TRAIL_LENGTH = 4;
const ANCHOR_STABLE_FRAMES = 8;
const MEDIA_STRIP_MIN_WIDTH = 190;
const MEDIA_ENABLED_KEY = 'window-preview-media-controls-enabled';
const ENHANCED_STYLE_KEY = 'window-preview-enhanced-style';
const PREVIEW_OFFSET_ENABLED_KEY = 'window-preview-offset-enabled';
const PREVIEW_OFFSET_KEY = 'window-preview-offset';
const ANIMATION_KEY = 'window-preview-animation';
const ANIMATION_DURATION_KEY = 'window-preview-animation-duration';
const ENHANCED_STYLE_CLASS = 'simple-taskbar-preview-enhanced';
const MEDIA_STYLE_CLASS = 'simple-taskbar-preview-media-controls';
// The max-height of .simple-taskbar-preview-scroll in the stylesheet, without
// and with media controls.
const SCROLL_MAX_HEIGHT = 220;
const MEDIA_SCROLL_MAX_HEIGHT = 300;
const PREVIEW_ITEM_PLACES = {
    rest: 'previewItemRest',
    pressed: 'previewItemPressed',
    attention: 'previewItemAttention',
};
// The place of the hover state of a card, drawn by the highlight.
const PREVIEW_HOVER_PLACE = 'previewHighlight';
// A box that zooms in and out grows from its side next to the panel.
const PREVIEW_PIVOTS = Object.freeze({
    top: [0.5, 0],
    bottom: [0.5, 1],
    left: [0, 0.5],
    right: [1, 0.5],
});

// Draws the scroll bars over the previews while they fit, so the box keeps
// no room for them, and gives them their own room while the previews scroll.
function keepScrollBarRoomWhileScrolling(scrollView) {
    const overflows = adjustment => adjustment.upper - adjustment.page_size > 0.5;
    let laterId = 0;
    const sync = () => {
        laterId = 0;
        const overlay = !overflows(scrollView.hadjustment) && !overflows(scrollView.vadjustment);
        if (scrollView.overlay_scrollbars !== overlay)
            scrollView.overlay_scrollbars = overlay;
        return GLib.SOURCE_REMOVE;
    };
    // The bounds change while the box lays the previews out, so the room
    // follows before the next frame.
    const queueSync = () => {
        if (!laterId)
            laterId = global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, sync);
    };
    // The scroll view disposes its adjustments before its destroy signal,
    // so the adjustment itself owns each connection.
    for (const adjustment of [scrollView.hadjustment, scrollView.vadjustment]) {
        adjustment.connect('notify::upper', queueSync);
        adjustment.connect('notify::page-size', queueSync);
    }
    scrollView.connect('destroy', () => {
        if (laterId)
            global.compositor.get_laters().remove(laterId);
        laterId = 0;
    });
}

// The close button of the enhanced style is in the close layer of the box, at
// its origin. It sits inside the chosen corner of the highlight of its
// preview (top right unless a style moves it), CLOSE_BUTTON_INSET pixels
// from both edges, then moved by the offsets of the style.
const CLOSE_BUTTON_INSET = 6;

// The rectangle of an actor in the coordinates of one of its ancestors. The
// scale of the box while it opens or closes is above that ancestor, so a
// button placed during the animation still fits once it ends.
function rectIn(actor, ancestor) {
    const [width, height] = actor.get_size();
    const [start, end] = [[0, 0], [width, height]].map(([x, y]) =>
        actor.apply_relative_transform_to_point(ancestor, new Graphene.Point3D({x, y, z: 0})));
    return {x1: start.x, y1: start.y, x2: end.x, y2: end.y};
}

function placeCloseButtonInHighlight(bin, preview, corner) {
    const layer = bin.get_parent();
    const body = layer.get_parent();
    const previewRect = rectIn(preview, body);
    const layerRect = rectIn(layer, body);
    const x = corner.left ? previewRect.x1 + CLOSE_BUTTON_INSET : previewRect.x2 - CLOSE_BUTTON_INSET - bin.width;
    const y = corner.bottom ? previewRect.y2 - CLOSE_BUTTON_INSET - bin.height : previewRect.y1 + CLOSE_BUTTON_INSET;
    bin.translation_x = x - layerRect.x1 + corner.offsetX;
    bin.translation_y = y - layerRect.y1 + corner.offsetY;
}

function pointInTriangle([px, py], [ax, ay], [bx, by], [cx, cy]) {
    const side = (x1, y1, x2, y2) => (px - x2) * (y1 - y2) - (x1 - x2) * (py - y2);
    const d1 = side(ax, ay, bx, by);
    const d2 = side(bx, by, cx, cy);
    const d3 = side(cx, cy, ax, ay);
    return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
}

// A window joins the tab list before it draws, with a 0×0 actor that gives
// no preview.
function windowIsUndrawn(window) {
    return !window.get_compositor_private()?.get_size().every(size => size > 0);
}

function currentPointer() {
    const [x, y] = global.get_pointer();
    return [x, y];
}

export class WindowPreviewController {
    constructor(
        getTaskbarItems,
        getInterestingWindows,
        settings,
        onPreviewActivated,
        getHoverAnimationOutwardReserve,
        isPointerInMagnifyBounds,
        getHoverAnimationTooltipRect,
        getPositionActor,
        getHoverAnimationIconRect,
        setHoverAnimationPreviewLock,
        itemCopy,
        isHoverAnimating
    ) {
        this._getTaskbarItems = getTaskbarItems;
        this._getInterestingWindows = getInterestingWindows;
        this._settings = settings;
        this._scrollDirection = new PanelScrollDirection(settings);
        this._onPreviewActivated = onPreviewActivated;
        this._getPositionActor = getPositionActor;
        this._getHoverAnimationIconRect = getHoverAnimationIconRect;
        this._setHoverAnimationPreviewLock = setHoverAnimationPreviewLock;
        this._itemCopy = itemCopy;
        this._getHoverAnimationOutwardReserve = getHoverAnimationOutwardReserve;
        this._isPointerInMagnifyBounds = isPointerInMagnifyBounds;
        this._previewItem = null;
        this._previewItemDestroyId = 0;
        this._previewPendingItem = null;
        this._previewOpenId = 0;
        this._previewCloseId = 0;
        this._previewSwitchId = 0;
        this._previewSwitchItem = null;
        this._previewSwitchItemDestroyId = 0;
        this._previewSwitchShows = true;
        this._previewSwitchAnimate = true;
        this._previewSwitchPointer = null;
        this._previewSwitchStart = 0;
        this._pointerTrail = [];
        this._pointerTrailId = 0;
        this._drawWait = null;
        this._undrawnWatch = null;
        this._previewRefreshId = 0;
        this._refreshDeferred = false;
        this._anchorLaterId = 0;
        this._iconLayoutId = 0;
        this._anchorStableFrames = 0;
        this._draggedCopies = new Set();
        this._previewHoverItem = null;
        this._previewMediaRow = null;
        this._mediaStrips = [];
        this._volumeStrip = null;
        this._mediaWatcher = null;
        this._mediaKey = '';
        this._closingPreviewMenus = new Set();
        // The open preview of each taskbar button, and the item each copy
        // of an icon above a preview stands for. Both go with the controller.
        this._previewMenus = new WeakMap();
        this._topCloneItems = new WeakMap();
        this._previewHighlights = new Set();
        this._iconColors = new IconDominantColorCache();
        this._peekController = new WindowPeekController(settings, () => Boolean(this._previewItem));
        this._tooltipController = new TaskbarTooltipController({
            settings,
            getItemAtPointer: () => this._taskbarItemAtPointer(),
            getHoverAnimationOutwardReserve,
            getHoverAnimationTooltipRect,
            isHoverAnimating,
            isPointerInMagnifyBounds,
            raiseOverlays: () => this.raiseOverlays(),
        });
        this._hoverActionChangedId = settings.connect(
            'changed::application-hover-action',
            () => {
                const item = this._taskbarItemAtPointer();
                if (this.hoverAction === HOVER_ACTION.SHOW_PREVIEWS) {
                    this.hideTooltip();
                    if (!item)
                        return;
                    if (this._windowsForItem(item).length > 0)
                        this.schedule(item);
                    else
                        this.scheduleTooltip(item);
                    return;
                }

                this.hide();
                if (this.hoverAction === HOVER_ACTION.SHOW_TOOLTIP && item)
                    this.scheduleTooltip(item);
                else
                    this.hideTooltip();
            }
        );
        this._overviewShowingId = Main.overview.connect('showing', () => {
            this.hideTooltip(false);
            this.hide();
        });
        settings.connectObject(`changed::${POPUP_SPACING_KEYS.preview.spacing}`, () => {
            const box = this._previewMenus.get(this._previewItem?._taskbarButton)?.previewBox;
            box?.set_style(this._previewSpacingStyle());
        }, this);
        settings.connectObject(`changed::${MEDIA_ENABLED_KEY}`, () => {
            this._syncMediaWatcher();
            if (this._previewItem)
                this._queueRefresh(this._previewItem._taskbarApp);
        }, this);
        const refreshPreviews = () => {
            if (this._previewItem)
                this._queueRefresh(this._previewItem._taskbarApp);
        };
        for (const key of [ENHANCED_STYLE_KEY, WINDOW_MINIATURE_HEIGHT_KEY, WINDOW_MINIATURE_WIDTH_KEY,
            WINDOW_CARD_MARGIN_KEY, ...Object.values(WINDOW_CLOSE_BUTTON_KEYS), ...Object.values(WINDOW_PREVIEW_ICON_KEYS)])
            settings.connectObject(`changed::${key}`, refreshPreviews, this);
        settings.connectObject(`changed::${PREVIEW_OFFSET_ENABLED_KEY}`, () => this.hide(), this);
        settings.connectObject(`changed::${PREVIEW_OFFSET_KEY}`, () => {
            const menu = this._previewMenus.get(this._previewItem?._taskbarButton);
            if (menu?.previewOffset)
                this._applyPreviewOffset(menu);
        }, this);
        for (const key of withThemedSiblings([
            ...popupStyleOverrideKeys(POPUP_STYLE_SCOPES.preview),
            ...GLOBAL_POPUP_STYLE_KEYS,
            WINDOW_POPUP_MARGIN_KEY,
        ]))
            settings.connectObject(`changed::${key}`, () => this._syncPreviewStyle(), this);
        connectPanelThemeChanged(settings, () => this._syncPreviewTheme(), this);
        const syncHighlights = () => {
            for (const syncHighlight of this._previewHighlights)
                syncHighlight();
            const menu = this._previewMenus.get(this._previewItem?._taskbarButton);
            if (menu) {
                this._syncScrollHeight(menu);
                this._syncShadowRoom(menu);
            }
        };
        for (const key of [...PREVIEW_HIGHLIGHT_STYLE_KEYS, ...Object.values(HOVER_EFFECT_KEYS),
            ...cardHoverKeys(PREVIEW_HOVER_PLACE)])
            settings.connectObject(`changed::${key}`, syncHighlights, this);
        connectElementStyles(settings, [...Object.values(PREVIEW_ITEM_PLACES), ...Object.values(PREVIEW_TITLE_PLACES),
            ...Object.values(PREVIEW_MINIATURE_PLACES), PREVIEW_ICON_PLACE], syncHighlights, this);
        connectHighlightMaterial(settings, 'previewCards', syncHighlights, this);
        this._syncMediaWatcher();
    }

    get currentItem() {
        return this._previewItem;
    }

    get hoverItem() {
        return this._previewHoverItem;
    }

    get tooltipItem() {
        return this._tooltipController.item;
    }

    get isOpen() {
        return Boolean(
            this._previewItem || this._closingPreviewMenus.size > 0
        );
    }

    getOpenPreview() {
        const item = this._previewItem;
        const menu = this._previewMenus.get(item?._taskbarButton);
        return menu?.box.mapped ? {item, body: menu.box} : null;
    }

    get hoverAction() {
        return this._settings.get_string('application-hover-action');
    }

    // The open preview of a taskbar button, if it has one.
    previewMenu(button) {
        return this._previewMenus.get(button) ?? null;
    }

    destroy() {
        this._clearTimeouts();
        this._settings.disconnectObject(this);
        disconnectPanelThemeChanged(this);
        Main.overview.disconnect(this._overviewShowingId);
        this._overviewShowingId = 0;
        this._settings.disconnect(this._hoverActionChangedId);
        this._hoverActionChangedId = 0;
        this._tooltipController.hide(false);
        this._hidePreview(false);
        this._releaseMediaWatcher();
        this._peekController.destroy();
        this._peekController = null;
        this._tooltipController.destroy();
        this._tooltipController = null;

        this.destroyDraggableCopies();
        this._draggedCopies = null;
        this._previewHighlights = null;
        this._iconColors.destroy();

        this._getTaskbarItems = null;
        this._getInterestingWindows = null;
        this._onPreviewActivated = null;
        this._getPositionActor = null;
        this._getHoverAnimationOutwardReserve = null;
        this._getHoverAnimationIconRect = null;
        this._setHoverAnimationPreviewLock = null;
        this._itemCopy = null;
        this._isPointerInMagnifyBounds = null;
        this._scrollDirection.destroy();
        this._scrollDirection = null;
        this._settings = null;
        this._previewHoverItem = null;
    }

    removeItem(item) {
        if (this._previewPendingItem === item)
            this._clearTimeout('_previewOpenId');
        if (this._previewSwitchItem === item)
            this._clearSwitch();
        if (this._drawWait?.item === item)
            this._clearDrawWait();
        if (this._previewHoverItem === item)
            this._previewHoverItem = null;
        if (this._tooltipController.item === item)
            this.hideTooltip();
        if (this._previewItem === item)
            this.hide();
    }

    // The taskbar calls this before it destroys the drag controller that
    // made the copies of the icons above the previews draggable: the copies
    // of closing previews and the copies still being dragged.
    destroyDraggableCopies() {
        const menus = [...this._closingPreviewMenus];
        this._closingPreviewMenus.clear();
        for (const menu of menus)
            this._destroyPreviewMenu(menu);
        for (const copy of [...this._draggedCopies])
            copy.destroy();
    }

    destroyButton(button) {
        if (this._previewItem?._taskbarButton === button)
            this.hide();
        else if (this._previewMenus.has(button))
            this._destroyPreviewMenu(this._previewMenus.get(button));
        this._previewMenus.delete(button);
    }

    windowsChanged(app) {
        if (this._previewItem?._taskbarApp === app)
            this._queueRefresh(app);
        if (this._tooltipController.item?._taskbarApp === app)
            this.hideTooltip();
    }

    schedule(item) {
        this._clearTimeout('_previewCloseId');
        this._clearTimeout('_previewOpenId');
        if (this.hoverAction !== HOVER_ACTION.SHOW_PREVIEWS)
            return;
        if (this._overviewIsVisible()) {
            this.hide();
            return;
        }
        if (this._windowsForItem(item).length === 0)
            return;
        if (this._previewItem === item)
            return;

        this._previewPendingItem = item;
        this._previewOpenId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            this._settings.get_int('show-window-previews-timeout'),
            () => {
                this._previewOpenId = 0;
                this._previewPendingItem = null;
                this.show(item);
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    scheduleClose(delay = this._settings.get_int('leave-timeout')) {
        this._clearTimeout('_previewOpenId');
        this._clearDrawWait();
        if (!this._previewItem || this._previewCloseId)
            return;
        this._previewCloseId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            delay,
            () => {
                this._previewCloseId = 0;
                // Closing the volume bubble schedules this again.
                if (this.volumePopoverIsOpen || this._pointerIsOverPreview(this._previewItem))
                    return GLib.SOURCE_REMOVE;
                if (pointerButtonIsPressed() ||
                    this._pointerIsBetweenIconAndPreview(this._previewItem)) {
                    this.scheduleClose(PREVIEW_CLOSE_RECHECK_INTERVAL);
                    return GLib.SOURCE_REMOVE;
                }
                if (this.isPointerInMagnifyBounds() &&
                    this._taskbarItemAtPointer() === this._previewItem) {
                    this.scheduleClose();
                    return GLib.SOURCE_REMOVE;
                }
                this.hide(true);
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    // The pointer reached another icon while a preview is open: show its
    // previews, or close the open one when `withPreview` is false (an icon
    // without windows or a folder), animated as `animateClose` says. Both
    // happen at once unless the pointer is only crossing the icon on its way
    // into the open preview; then they wait until it stops heading there, at
    // most PREVIEW_SWITCH_MAX_DELAY.
    scheduleSwitch(item, withPreview = true, animateClose = true) {
        this._clearTimeout('_previewOpenId');
        this._clearTimeout('_previewCloseId');
        if (this.hoverAction !== HOVER_ACTION.SHOW_PREVIEWS) {
            this.hide();
            return;
        }
        if (this._overviewIsVisible()) {
            this.hide();
            return;
        }
        if (this._previewSwitchItem === item)
            return;

        const held = this._previewSwitchPointer !== null;
        const start = held ? this._previewSwitchStart : GLib.get_monotonic_time();
        this._clearSwitch();
        const pointer = currentPointer();
        const from = this._previousPointer(pointer);
        if (!from || !this._movingTowardPreview(from, pointer)) {
            if (!withPreview) {
                this.hide(animateClose);
                return;
            }
            this._setPreviewSwitchItem(item);
            this._previewSwitchId = GLib.idle_add(GLib.PRIORITY_HIGH_IDLE, () => {
                this._previewSwitchId = 0;
                const target = this._previewSwitchItem;
                this._setPreviewSwitchItem(null);
                if (target && target.mapped)
                    this.show(target);
                return GLib.SOURCE_REMOVE;
            });
            return;
        }

        this._setPreviewSwitchItem(item);
        this._previewSwitchShows = withPreview;
        this._previewSwitchAnimate = animateClose;
        this._previewSwitchPointer = pointer;
        this._previewSwitchStart = start;
        this._previewSwitchId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            PREVIEW_SWITCH_SAMPLE_INTERVAL,
            () => this._checkSwitch()
        );
    }

    _checkSwitch() {
        const pointer = currentPointer();
        const from = this._previewSwitchPointer;
        this._previewSwitchPointer = pointer;
        const waited = GLib.get_monotonic_time() - this._previewSwitchStart >=
            PREVIEW_SWITCH_MAX_DELAY * 1000;
        if (!waited && this._movingTowardPreview(from, pointer))
            return GLib.SOURCE_CONTINUE;

        this._previewSwitchId = 0;
        const target = this._previewSwitchItem;
        const shows = this._previewSwitchShows;
        const animate = this._previewSwitchAnimate;
        this._clearSwitch();
        // Only an icon the pointer stopped on takes over. Anywhere else, the
        // motion over the preview or the leave of the icon decides.
        const menu = this._previewMenus.get(this._previewItem?._taskbarButton);
        if (!target?.mapped || !this._pointerIsOnItem(target) ||
            (menu && this._pointerIsInsideBox(menu)))
            return GLib.SOURCE_REMOVE;

        if (shows)
            this.show(target);
        else
            this.hide(animate);
        return GLib.SOURCE_REMOVE;
    }

    // The pointer moved from `from` into the triangle spanned by `from` and
    // the near side of the open preview's box, the box the user sees at its
    // custom distance.
    _movingTowardPreview([fromX, fromY], [x, y]) {
        const menu = this._previewMenus.get(this._previewItem?._taskbarButton);
        if (!menu?.isOpen || !menu.box.mapped || (x === fromX && y === fromY))
            return false;

        const {x1: left, y1: top, x2: right, y2: bottom} = extentsRect(menu.box);
        let corners;
        if (fromY >= bottom)
            corners = [[left, bottom], [right, bottom]];
        else if (fromY <= top)
            corners = [[left, top], [right, top]];
        else if (fromX <= left)
            corners = [[left, top], [left, bottom]];
        else if (fromX >= right)
            corners = [[right, top], [right, bottom]];
        else
            return false;
        return pointInTriangle([x, y], [fromX, fromY], ...corners);
    }

    // While a preview is open, the last pointer motions tell where the
    // pointer heads when it reaches another icon.
    _startPointerTrail() {
        this._pointerTrail = [{point: currentPointer(), time: GLib.get_monotonic_time()}];
        if (this._pointerTrailId)
            return;

        this._pointerTrailId = global.stage.connect('captured-event', (_stage, event) => {
            if (event.type() !== Clutter.EventType.MOTION)
                return Clutter.EVENT_PROPAGATE;

            this._pointerTrail.push({point: event.get_coords(), time: GLib.get_monotonic_time()});
            if (this._pointerTrail.length > POINTER_TRAIL_LENGTH)
                this._pointerTrail.shift();
            return Clutter.EVENT_PROPAGATE;
        });
    }

    _stopPointerTrail() {
        if (this._pointerTrailId)
            global.stage.disconnect(this._pointerTrailId);
        this._pointerTrailId = 0;
        this._pointerTrail = [];
    }

    // The latest recent pointer position other than the current one. Motion
    // coordinates can be fractional, so a pixel apart counts as the same.
    _previousPointer([x, y]) {
        const since = GLib.get_monotonic_time() - POINTER_TRAIL_AGE * 1000;
        for (let i = this._pointerTrail.length - 1; i >= 0; i--) {
            const {point, time} = this._pointerTrail[i];
            if (time < since)
                return null;
            if (Math.abs(point[0] - x) > 1 || Math.abs(point[1] - y) > 1)
                return point;
        }
        return null;
    }

    _pointerIsOnItem(item) {
        return item.hover || this._taskbarItemAtPointer() === item;
    }

    // A window joins the tab list before it draws, and its 0×0 actor gives
    // no preview. Show the previews once it draws, if the pointer is still on
    // the icon and nothing else opened meanwhile.
    _waitForFirstDraw(item, windows) {
        this._clearDrawWait();
        const undrawn = windows.filter(windowIsUndrawn);
        if (undrawn.length === 0)
            return;

        const wait = {item, windows: undrawn, idleId: 0};
        // Mutter emits `shown` once the window draws; `first-frame` does not
        // come on Wayland.
        const retry = () => {
            wait.idleId ||= GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
                wait.idleId = 0;
                this._clearDrawWait();
                if (item.mapped && !this._previewItem && !this._previewOpenId &&
                    !this._previewSwitchId && this.hoverAction === HOVER_ACTION.SHOW_PREVIEWS &&
                    this._pointerIsOnItem(item))
                    this.show(item);
                return GLib.SOURCE_REMOVE;
            });
        };
        for (const window of undrawn)
            window.connectObject('shown', retry, 'unmanaged', () => this._clearDrawWait(), wait);
        item.connectObject('destroy', () => this._clearDrawWait(), wait);
        this._drawWait = wait;
    }

    // The open preview leaves out the windows that have not drawn yet; each
    // joins it once it draws. The watch ends with the preview.
    _watchUndrawn(item, windows) {
        this._clearUndrawnWatch();
        const undrawn = windows.filter(windowIsUndrawn);
        if (undrawn.length === 0)
            return;

        const watch = {windows: new Set(undrawn)};
        for (const window of undrawn) {
            window.connectObject(
                'shown', () => this._queueRefresh(item._taskbarApp),
                'unmanaged', () => {
                    window.disconnectObject(watch);
                    watch.windows.delete(window);
                },
                watch);
        }
        this._undrawnWatch = watch;
    }

    _clearUndrawnWatch() {
        const watch = this._undrawnWatch;
        if (!watch)
            return;

        this._undrawnWatch = null;
        for (const window of watch.windows)
            window.disconnectObject(watch);
    }

    _clearDrawWait() {
        const wait = this._drawWait;
        if (!wait)
            return;

        this._drawWait = null;
        if (wait.idleId)
            GLib.Source.remove(wait.idleId);
        for (const window of wait.windows)
            window.disconnectObject(wait);
        wait.item.disconnectObject(wait);
    }

    scheduleTooltip(item) {
        this._tooltipController.schedule(item);
    }

    hideTooltip(animate = true) {
        this._tooltipController.hide(animate);
    }

    syncTooltipPosition() {
        this._tooltipController.syncPosition();
    }

    followTooltip() {
        this._tooltipController.follow();
    }

    scheduleTooltipClose() {
        this._tooltipController.scheduleClose();
    }

    isPointerInMagnifyBounds() {
        return this._isPointerInMagnifyBounds();
    }

    _setTrackedItem(name, destroyName, item, onDestroy) {
        if (this[name] === item)
            return;

        if (this[destroyName]) {
            this[name].disconnect(this[destroyName]);
            this[destroyName] = 0;
        }
        this[name] = item;
        if (item) {
            this[destroyName] = item.connect('destroy', () => {
                this[destroyName] = 0;
                onDestroy();
            });
        }
    }

    _setPreviewItem(item) {
        this._setTrackedItem(
            '_previewItem',
            '_previewItemDestroyId',
            item,
            () => this.hide()
        );
    }

    _setPreviewSwitchItem(item) {
        this._setTrackedItem(
            '_previewSwitchItem',
            '_previewSwitchItemDestroyId',
            item,
            () => this._clearSwitch()
        );
    }

    show(item) {
        this._clearTimeouts();
        this.hideTooltip();
        if (this._overviewIsVisible()) {
            this.hide();
            return;
        }
        const windows = sortWindowsByCreation(this._previewWindows(item));
        if (windows.length === 0)
            return;

        if (this._previewItem === item &&
            this._previewMenus.get(item._taskbarButton)?.isOpen)
            return;

        this.hide();

        const button = item._taskbarButton;
        const monitor = Main.layoutManager.findMonitorForActor(item) ??
            Main.layoutManager.primaryMonitor;
        const menu = new WindowPreviewMenu(
            button,
            0.5,
            panelArrowSide(this._settings)
        );
        const light = panelUsesLightTheme(this._settings);
        const themeClass = light
            ? 'simple-taskbar-preview-light'
            : 'simple-taskbar-preview-dark';
        menu.actor.add_style_class_name('simple-taskbar-preview-menu');
        menu.actor.add_style_class_name(themeClass);
        menu.box.add_style_class_name(
            'simple-taskbar-preview-popup-content'
        );
        menu.previewItem = item;
        menu.previewLight = light;
        menu.previewBoxStyle = menu.box.get_style();
        const padding = popupLengthStyle(this._settings, POPUP_SPACING_KEYS.preview.padding, 'padding');
        if (padding) {
            menu.previewBoxStyle = appendStyle(menu.previewBoxStyle, padding);
            menu.box.set_style(menu.previewBoxStyle);
        }
        const blur = this._applyPreviewStyle(menu);
        // The padding of a style part replaces that room as well.
        const ownPadding = Boolean(padding || popupPadding(this._settings, POPUP_STYLE_SCOPES.preview));
        const section = new PopupMenu.PopupMenuSection();
        const previewBox = new St.BoxLayout({
            style_class: 'simple-taskbar-preview-list',
            style: this._previewSpacingStyle(),
        });
        const viewport = new St.Viewport({
            layout_manager: new Clutter.BinLayout(),
        });
        viewport.add_child(previewBox);
        // The close buttons of the enhanced style sit on the border of the
        // box. Inside a scroll view they could be seen there but not hovered
        // or clicked, because a scroll view picks only inside its box, so
        // they are in a layer above the previews.
        const closeLayer = new St.Widget({x_expand: true, y_expand: true});
        menu.previewCloseLayer = closeLayer;
        // The close buttons follow their previews when the box lays them out
        // again or scrolls them.
        const closeButtonSyncs = new Set();
        menu.previewCloseSyncs = closeButtonSyncs;
        const scrollView = new St.ScrollView({
            style_class: 'simple-taskbar-preview-scroll',
            style: `max-width: ${Math.max(320, monitor.width - 32)}px;`,
            hscrollbar_policy: St.PolicyType.AUTOMATIC,
            vscrollbar_policy: St.PolicyType.AUTOMATIC,
            enable_mouse_scrolling: true,
            // The scroll view keeps room for its scroll bars around the
            // previews even while they fit. A padding of the user's own
            // replaces that room, and the scroll bars get theirs back only
            // while the previews scroll.
            overlay_scrollbars: ownPadding,
            child: viewport,
        });
        menu.previewScrollBaseStyle = scrollView.get_style() ?? '';
        menu.previewScroll = scrollView;
        menu.previewShadowRoom = new CardShadowRoom({
            scrollView,
            popup: menu.box,
            content: previewBox,
            // One row of cards, with nothing above or below it.
            getGap: () => ({x: previewBox.get_theme_node().get_length('spacing'), y: Infinity}),
        });
        this._syncShadowRoom(menu);
        if (ownPadding)
            keepScrollBarRoomWhileScrolling(scrollView);
        let closeButtonSyncId = 0;
        const queueCloseButtonSync = () => {
            if (closeButtonSyncId || !closeButtonSyncs.size)
                return;

            closeButtonSyncId = global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, () => {
                closeButtonSyncId = 0;
                const view = rectIn(scrollView, closeLayer.get_parent());
                for (const sync of closeButtonSyncs)
                    sync(view);
                return GLib.SOURCE_REMOVE;
            });
        };
        menu.previewQueueCloseSync = queueCloseButtonSync;
        const scrollPreviews = event => {
            const adjustment = scrollView.hadjustment;
            const increment = Math.max(
                adjustment.step_increment,
                PREVIEW_WIDTH / 2
            );
            const delta = getScrollDelta(event, increment) * this._scrollDirection.sign(event);

            adjustment.set_value(adjustment.get_value() + delta);
            return Clutter.EVENT_STOP;
        };
        const mediaRow = new St.BoxLayout({
            style_class: 'simple-taskbar-preview-media-row',
            orientation: Clutter.Orientation.VERTICAL,
            x_align: Clutter.ActorAlign.CENTER,
        });
        this._populatePreviews(item, windows, menu, previewBox, mediaRow);
        if (previewBox.get_n_children() === 0) {
            this._deactivateMediaStrips();
            // Not in the menu yet, so they do not go with it.
            mediaRow.destroy();
            scrollView.destroy();
            closeLayer.destroy();
            menu.destroy();
            this._waitForFirstDraw(item, windows);
            return;
        }

        const column = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL});
        column.add_child(scrollView);
        column.add_child(mediaRow);
        const body = new St.Widget({layout_manager: new Clutter.BinLayout()});
        body.add_child(column);
        body.add_child(closeLayer);
        section.actor.add_child(body);
        menu.addMenuItem(section);
        // The close buttons reach past the box. The boxes around them would
        // cut them off, and so would the box pointer while it always draws
        // offscreen. It still does while it fades, so the fade stays one
        // image.
        for (let actor = closeLayer; actor && actor !== menu.actor; actor = actor.get_parent()) {
            if ('clip_to_view' in actor)
                actor.clip_to_view = false;
        }
        menu.actor.offscreen_redirect = Clutter.OffscreenRedirect.AUTOMATIC_FOR_OPACITY;
        closeLayer.connect('notify::allocation', queueCloseButtonSync);
        previewBox.connect('notify::allocation', queueCloseButtonSync);
        scrollView.hadjustment.connect('notify::value', queueCloseButtonSync);
        menu.actor.connect('notify::mapped', queueCloseButtonSync);
        menu.actor.connect('destroy', () => {
            if (closeButtonSyncId)
                global.compositor.get_laters().remove(closeButtonSyncId);
            closeButtonSyncId = 0;
            closeButtonSyncs.clear();
        });
        // Window previews are visual flyouts rather than modal menus, so they
        // must not consume the first click intended for the source icon.
        menu.actor.track_hover = true;
        menu.actor.hide();
        fadeBlursWith(menu.actor);
        Main.uiGroup.add_child(menu.actor);
        menu.previewOffset = this._settings.get_boolean(PREVIEW_OFFSET_ENABLED_KEY);
        if (menu.previewOffset)
            menu.previewAnchor = this._createAnchor(menu);
        this._syncAnchor(menu, item);
        if (menu.previewOffset)
            this._applyPreviewOffset(menu);
        menu.previewBox = previewBox;
        this._previewMenus.set(button, menu);
        this._previewMediaRow = mediaRow;
        this._setPreviewItem(item);
        this._setHoverItem(item);

        this._connectMenuInteraction(menu, item, button, scrollPreviews);

        this._openPreview(menu, item, monitor, blur);
        if (!item._taskbarAppFolderPopupActor)
            this._setHoverAnimationPreviewLock(item, () => this._pointerIsInsideBox(menu));
        this._startPointerTrail();
        this._watchUndrawn(item, windows);
    }

    _connectMenuInteraction(menu, item, button, scrollPreviews) {
        menu.actor.connect('notify::hover', actor => {
            if (this._previewItem !== item)
                return;
            if (actor.hover)
                this._clearTimeout('_previewCloseId');
            else {
                this._peekController.restore();
                this.scheduleClose();
            }
        });
        menu.actor.connect('captured-event', (_actor, event) => {
            if (this._previewItem !== item)
                return Clutter.EVENT_PROPAGATE;

            if (event.type() === Clutter.EventType.SCROLL) {
                if (isInsideMediaStrip(global.stage.get_event_actor(event)))
                    return Clutter.EVENT_PROPAGATE;
                return scrollPreviews(event);
            }
            if (event.type() !== Clutter.EventType.MOTION)
                return Clutter.EVENT_PROPAGATE;
            if (pointerButtonIsPressed())
                return Clutter.EVENT_PROPAGATE;

            const hoveredItem = this._taskbarItemAtPointer();
            const pointerInsidePreview = this._pointerIsOverPreview(item);
            if (hoveredItem)
                this._setHoverItem(hoveredItem);
            else if (!pointerInsidePreview)
                this._setHoverItem(null);

            if (hoveredItem && hoveredItem !== item &&
                this._windowsForItem(hoveredItem).length > 0) {
                this.scheduleSwitch(hoveredItem);
                return Clutter.EVENT_PROPAGATE;
            }

            if (this._previewSwitchId)
                this._clearSwitch();

            if (pointerInsidePreview)
                this._clearTimeout('_previewCloseId');
            else
                this.scheduleClose();

            return Clutter.EVENT_PROPAGATE;
        });
        menu.connect('open-state-changed', (_popup, isOpen) => {
            if (!isOpen && this._previewItem === item &&
                this._previewMenus.get(button) === menu)
                this.scheduleClose();
        });
    }

    _openPreview(menu, item, monitor, blur) {
        const animation = this._settings.get_string(ANIMATION_KEY);
        openPopupMenu(menu, animation === 'default');
        if (menu.previewOffset)
            menu._boxPointer.setPosition(menu.previewAnchor, 0.5);
        else
            this._positionPreview(menu, item);
        if (animation !== 'default') {
            menu.actor.set_pivot_point(...PREVIEW_PIVOTS[panelPosition(this._settings)]);
            animatePopupIn(menu.actor, this._animationOptions(menu));
        }
        menu.previewBlur = new MenuPopupBlur({
            menu,
            getMonitorIndex: () => monitor.index,
        });
        menu.previewBlur.enable();
        menu.previewBlur.sync(blur);
        this._stackPreview(menu, item);
        this._queueAnchorFollow();
        this._watchIconLayout(menu, item);
    }

    hide(animate = false) {
        this._clearTimeouts();
        this._hidePreview(animate);
    }

    _hidePreview(animate) {
        this._stopPointerTrail();
        this._clearUndrawnWatch();
        this._refreshDeferred = false;
        this._clearAnchorFollow();
        this._setHoverAnimationPreviewLock(null, null);
        this._peekController.restore();
        this._releaseHoverItem();
        const item = this._previewItem;
        this._setPreviewItem(null);
        this._deactivateMediaStrips();
        if (!item)
            return;

        const button = item._taskbarButton;
        const menu = this._previewMenus.get(button);
        this._previewMenus.delete(button);
        this._previewMediaRow = null;
        item._taskbarAppFolderReleaseHover?.();
        if (!menu)
            return;

        if (!animate || !menu.isOpen) {
            this._destroyPreviewMenu(menu);
            return;
        }

        this._closingPreviewMenus.add(menu);
        menu.connect('menu-closed', () => {
            if (this._closingPreviewMenus.delete(menu))
                this._destroyPreviewMenu(menu);
        });
        this._followClosingTopClone(menu, item);
        const options = this._animationOptions(menu);
        if (options.style === 'default') {
            closePopupMenu(menu);
            return;
        }

        // The box takes no input while it animates out, as it does while
        // GNOME closes it.
        Shell.util_set_hidden_from_pick(menu.actor, true);
        menu.previewLeaving = true;
        animatePopupOut(menu.actor, options, () => {
            menu.previewLeaving = false;
            if (!this._closingPreviewMenus.delete(menu))
                return;

            closePopupMenu(menu, false);
            this._destroyPreviewMenu(menu);
        });
    }

    // The box rests at the translation that keeps it clear of the hover
    // animation, which the animations start from and return to.
    _animationOptions(menu) {
        return {
            style: this._settings.get_string(ANIMATION_KEY),
            duration: this._settings.get_int(ANIMATION_DURATION_KEY),
            position: panelPosition(this._settings),
            rest: {
                translation_x: menu.actor.translation_x,
                translation_y: menu.actor.translation_y,
            },
        };
    }

    // The icon eases back while its preview fades out, and the copy above the
    // preview has to move with it, or the icon is drawn twice until the
    // preview is gone. The box itself closes where it is.
    _followClosingTopClone(menu, item) {
        const top = menu.previewTop;
        if (!top)
            return;

        menu.previewTopLaterId = global.compositor.get_laters().add(
            Meta.LaterType.BEFORE_REDRAW,
            () => {
                if (item.mapped && !this._copyIsDragging(top)) {
                    this._syncTopClone(menu, item, this._enlargedIconRect(item));
                    this._syncClosingTopOpacity(top, item);
                }
                return GLib.SOURCE_CONTINUE;
            }
        );
        item.connectObject('destroy', () => this._stopClosingTopClone(menu), top);
    }

    // An item that animates out fades, and so does its icon unless a hover
    // clone draws it: the clones are not faded with the item.
    _syncClosingTopOpacity(top, item) {
        const icon = item._taskbarIconContainer;
        if (item._taskbarAppFolderPopupActor || !icon)
            return;

        top.opacity = this._getHoverAnimationIconRect(item) ? 255 : icon.get_paint_opacity();
    }

    _stopClosingTopClone(menu) {
        if (menu.previewTopLaterId)
            global.compositor.get_laters().remove(menu.previewTopLaterId);
        menu.previewTopLaterId = 0;
    }

    _destroyPreviewMenu(menu) {
        menu.previewLeaving = false;
        this._stopClosingTopClone(menu);
        const anchor = menu.previewAnchor;
        const top = menu.previewTop;
        menu.previewItem = null;
        menu.previewAnchor = null;
        menu.previewTop = null;
        destroyNeighbours(menu);
        menu.previewBlur?.destroy();
        menu.previewBlur = null;
        menu.destroy();
        anchor?.destroy();
        // A copy being dragged lives until the drag ends.
        if (top && this._copyIsDragging(top)) {
            releaseIconTop(top);
            this._draggedCopies.add(top);
            top.connect('destroy', () => this._draggedCopies?.delete(top));
        } else {
            top?.destroy();
        }
    }

    // With a custom distance the box is positioned against an invisible actor
    // that mirrors the live extents of the enlarged icon, which a plain icon
    // actor does not report while a hover animation draws a clone of it.
    _createAnchor(menu) {
        const anchor = new St.Widget({opacity: 0, reactive: false});
        // Shell shutdown destroys the chrome, the anchor with it, while the
        // extension stays enabled, and hides the preview only after that.
        anchor.connect('destroy', () => {
            if (menu.previewAnchor === anchor)
                menu.previewAnchor = null;
        });
        Main.uiGroup.add_child(anchor);
        // It must not be the topmost actor under the pointer.
        Main.uiGroup.set_child_below_sibling(anchor, null);
        return anchor;
    }

    _enlargedIconRect(item) {
        const rect = item._taskbarAppFolderIconRect?.() ??
            this._getHoverAnimationIconRect(item);
        if (rect)
            return rect;

        return extentsRect(item._taskbarIconContainer ?? item._taskbarIcon);
    }

    _syncTopClone(menu, item, rect) {
        const member = Boolean(item._taskbarAppFolderPopupActor);
        const source = item._taskbarIconFace;
        let clone = menu.previewTop;
        if (!source?.mapped) {
            clone?.hide();
            return;
        }

        if (!clone) {
            clone = createIconTop(item, menu.previewOffset);
            source.connectObject('notify::mapped', () => {
                if (!source.mapped)
                    clone.hide();
                else if (this._previewItem === item)
                    this._queueAnchorFollow();
            }, clone);
            // Without a custom distance the button keeps its own input.
            if (menu.previewOffset)
                this._connectTopInput(item, clone, member);
            menu.previewTop = clone;
            this._stackPreview(menu, item);
        }
        positionIconTop(clone, rect);
        syncNeighbours(menu, clone, menu.box, this._itemsBeside(item), other => this._enlargedIconRect(other));
    }

    // The other icons on the bar, or in the folder popup, of the item.
    _itemsBeside(item) {
        const popup = item._taskbarAppFolderPopupActor?.();
        return this._getTaskbarItems().filter(other => other !== item && other._taskbarIconFace &&
            other._taskbarAppFolderPopupActor?.() === popup);
    }

    // The slots do not draw the lifted icons, so the copies have to follow
    // whatever moves an icon or the box: a new item, the animation of the box,
    // another preview that gives an icon back. After the layout of each drawn
    // frame the places are compared, and only a change asks for more frames.
    _watchIconLayout(menu, item) {
        let last = '';
        this._iconLayoutId = global.stage.connect('after-update', () => {
            if (!item.mapped || !menu.box.mapped)
                return;

            const layout = JSON.stringify([
                extentsRect(menu.box),
                ...[item, ...this._itemsBeside(item)].filter(other => other.mapped).map(other =>
                    [this._enlargedIconRect(other), other._taskbarIconFace?.opacity]),
            ]);
            if (layout === last)
                return;
            last = layout;
            this._queueAnchorFollow();
        });
    }

    _connectTopInput(item, clone, member) {
        this._topCloneItems.set(clone, item);
        // The copy covers the item, so it handles the item's input.
        for (const signal of ['button-press-event', 'button-release-event', 'scroll-event']) {
            clone.connect(signal, (_actor, event) => member
                ? item._taskbarAppFolderCopyInput?.(event) ?? Clutter.EVENT_PROPAGATE
                : this._itemCopy?.handleInput(item, clone, event) ?? Clutter.EVENT_PROPAGATE);
        }
        // The copy hides the member from the pointer, so it keeps the
        // preview open instead of the member's own hover.
        clone.connect('enter-event', () => {
            if (this._previewItem === item)
                this._clearTimeout('_previewCloseId');
            return Clutter.EVENT_PROPAGATE;
        });
        clone.connect('leave-event', () => {
            if (this._previewItem === item)
                this.scheduleClose();
            return Clutter.EVENT_PROPAGATE;
        });
        if (member)
            item._taskbarAppFolderAttachCopy?.(clone);
        else
            this._attachItemCopy(item, clone);
    }

    _attachItemCopy(item, clone) {
        const draggable = this._itemCopy.makeDraggable(item, clone);
        if (!draggable)
            return;

        const ended = draggable.connect('drag-end', () => {
            this._itemCopy?.release(clone);
            this.copyDragEnded(clone);
        });
        clone.connect('destroy', () => {
            if (!this._itemCopy)
                return;
            draggable.disconnect(ended);
            this._itemCopy.release(clone);
        });
    }

    _copyIsDragging(clone) {
        return this._itemCopy?.isDragging(clone) ?? false;
    }

    // A copy above a preview that closed while it was dragged goes once the
    // drag ends.
    copyDragEnded(clone) {
        if (this._draggedCopies?.has(clone))
            clone.destroy();
    }

    _syncAnchor(menu, item) {
        const anchor = menu.previewAnchor;
        if (!item.mapped)
            return false;

        const {x1, y1, x2, y2} = this._enlargedIconRect(item);
        this._syncTopClone(menu, item, {x1, y1, x2, y2});
        // GNOME positions a default-distance preview against the button.
        // Its icon can still overlap the box, especially in a folder.
        if (!menu.previewOffset || !anchor)
            return false;
        const last = menu.previewAnchorRect;
        if (last && Math.abs(last.x1 - x1) < 0.01 && Math.abs(last.y1 - y1) < 0.01 &&
            Math.abs(last.x2 - x2) < 0.01 && Math.abs(last.y2 - y2) < 0.01)
            return false;

        menu.previewAnchorRect = {x1, y1, x2, y2};
        anchor.set_position(x1, y1);
        anchor.set_size(x2 - x1, y2 - y1);
        anchor.allocate_preferred_size(x1, y1);
        return true;
    }

    // The preview of a bar item sits above the panel and its highlight, the
    // preview of a folder popup member above the popup background, and the
    // icon is drawn again above either. Without a custom distance the preview
    // goes above everything, like any menu. The blur of the box stays right
    // below the box.
    _stackPreview(menu, item) {
        let base = item._taskbarAppFolderPopupActor?.();
        const children = Main.uiGroup.get_children();
        if (base?.get_parent() !== Main.uiGroup)
            base = this._getPositionActor();
        const host = this._itemCopy.getStackBase();
        if (host && children.indexOf(host) > children.indexOf(base))
            base = host;
        if (!menu.previewOffset)
            Main.uiGroup.set_child_above_sibling(menu.actor, null);
        else if (base?.get_parent() === Main.uiGroup)
            Main.uiGroup.set_child_above_sibling(menu.actor, base);
        menu.previewBlur?.surface?.restack();
        if (menu.previewTop)
            stackIconTop(menu, menu.previewTop, menu.actor);
    }

    syncPreviewPosition() {
        const item = this._previewItem;
        const menu = this._previewMenus.get(item?._taskbarButton);
        if (!menu?.isOpen || !this._syncAnchor(menu, item))
            return;

        menu.actor.queue_relayout();
        this._queueAnchorFollow();
    }

    followPreviewPosition() {
        const menu = this._previewMenus.get(this._previewItem?._taskbarButton);
        if (menu?.isOpen)
            this._queueAnchorFollow();
    }

    // Without a custom distance the box keeps GNOME's placement against its
    // button, moved outward by the room the hover animation takes whenever
    // that room changes. That room belongs to the bar, so the preview of a
    // folder member stays against the member.
    syncPreviewReserve() {
        const item = this._previewItem;
        const menu = this._previewMenus.get(item?._taskbarButton);
        if (!menu?.isOpen || menu.previewOffset || item._taskbarAppFolderPopupActor)
            return;

        const outward = this._getHoverAnimationOutwardReserve();
        if (!outward && !menu.previewAnchor)
            return;

        if (!menu.previewAnchor)
            this._anchorPreview(menu, item);
        const [property, target] = this._previewOffset(outward);
        if (menu.actor[property] === target)
            return;

        menu.actor.remove_transition(property);
        menu.actor.ease({
            [property]: target,
            duration: PREVIEW_REPOSITION_DURATION,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
        });
    }

    // Follows an enlarged icon that is still animating, frame by frame, and
    // stops once it has been still for a few frames.
    _queueAnchorFollow() {
        this._anchorStableFrames = 0;
        if (this._anchorLaterId)
            return;

        this._anchorLaterId = global.compositor.get_laters().add(
            Meta.LaterType.BEFORE_REDRAW,
            () => {
                const item = this._previewItem;
                const menu = this._previewMenus.get(item?._taskbarButton);
                if (!menu?.isOpen) {
                    this._anchorLaterId = 0;
                    return GLib.SOURCE_REMOVE;
                }

                if (this._syncAnchor(menu, item)) {
                    this._anchorStableFrames = 0;
                    menu.actor.queue_relayout();
                } else if (++this._anchorStableFrames >= ANCHOR_STABLE_FRAMES) {
                    this._anchorLaterId = 0;
                    return GLib.SOURCE_REMOVE;
                }
                return GLib.SOURCE_CONTINUE;
            }
        );
    }

    _clearAnchorFollow() {
        if (this._anchorLaterId)
            global.compositor.get_laters().remove(this._anchorLaterId);
        this._anchorLaterId = 0;
        if (this._iconLayoutId)
            global.stage.disconnect(this._iconLayoutId);
        this._iconLayoutId = 0;
    }

    _positionPreview(menu, item) {
        if (dynamicTaskbarEnabled(this._settings))
            menu._boxPointer.setPosition(item, 0.5);

        if (item._taskbarAppFolderPopupActor)
            return;

        const outward = this._getHoverAnimationOutwardReserve();
        if (!outward)
            return;

        this._anchorPreview(menu, item);
        const [property, offset] = this._previewOffset(outward);
        menu.actor.remove_transition(property);
        menu.actor[property] = offset;
    }

    _anchorPreview(menu, item) {
        const source = dynamicTaskbarEnabled(this._settings) ? item : item._taskbarButton;
        const [x, y] = source.get_transformed_position();
        const [width, height] = source.get_transformed_size();
        const anchor = this._createAnchor(menu);
        anchor.set_position(x, y);
        anchor.set_size(width, height);
        anchor.allocate_preferred_size(x, y);
        menu.previewAnchor = anchor;
        menu._boxPointer.setPosition(anchor, 0.5);
    }

    _previewOffset(outward) {
        const position = panelPosition(this._settings);
        const property = position === 'top' || position === 'bottom'
            ? 'translation_y'
            : 'translation_x';
        const direction = position === 'top' || position === 'left'
            ? 1
            : -1;
        return [property, direction * outward];
    }

    _applyPreviewOffset(menu) {
        const theme = St.ThemeContext.get_for_stage(global.stage);
        const node = menu.actor.get_theme_node();
        // BoxPointer adds the invisible arrow area between the source and the visible box.
        const inset = node.get_length('-arrow-rise') + node.get_length('-arrow-border-width');
        const distance = this._settings.get_int(PREVIEW_OFFSET_KEY);
        menu.actor.set_style(`-boxpointer-gap: ${distance - inset / theme.scale_factor}px;`);
        menu.actor.queue_relayout();
    }

    // The box takes the override of the window preview or the Menus and
    // Popups style, with the theme of the preview, and the bubble
    // of its volume slider the same background. Returns the blur the style
    // asks for.
    _applyPreviewStyle(menu) {
        // The visible box uses margin inside the BoxPointer's outer
        // allocation, so the usual anchoring and screen-edge clamp apply.
        const margin = styleMarginCss(this._settings, WINDOW_POPUP_MARGIN_KEY);
        const {css, blur, surface} = popupSurfaceStyle(
            this._settings, POPUP_STYLE_SCOPES.preview, menu.previewLight, menu.box);
        const style = css + margin;
        // The stylesheet colours the titles, so the popup's text reaches
        // them only through their style.
        menu.previewTitleText = popupTitleText(surface,
            popupEffects(this._settings, POPUP_STYLE_SCOPES.preview).textShadow);
        if (applyPopupCss(menu.box, menu.previewBoxStyle, [style], menu.previewStyled)) {
            menu.previewStyled = Boolean(style);
            menu.previewTrackSurface = surface ? {...surface, border: null} : null;
            this._volumeStrip?.volumePopover.syncTheme();
        }
        return blur;
    }

    _syncPreviewStyle() {
        const menu = this._previewMenus.get(this._previewItem?._taskbarButton);
        if (!menu)
            return;
        menu.previewBlur?.sync(this._applyPreviewStyle(menu));
        for (const syncHighlight of this._previewHighlights)
            syncHighlight();
    }

    // An open preview takes a new theme of its panel, with its values.
    _syncPreviewTheme() {
        const menu = this._previewMenus.get(this._previewItem?._taskbarButton);
        if (!menu)
            return;

        const light = panelUsesLightTheme(this._settings);
        if (menu.previewLight === light)
            return;

        menu.actor.remove_style_class_name(
            light ? 'simple-taskbar-preview-dark' : 'simple-taskbar-preview-light'
        );
        menu.actor.add_style_class_name(
            light ? 'simple-taskbar-preview-light' : 'simple-taskbar-preview-dark'
        );
        menu.previewLight = light;
        this._syncPreviewStyle();
        this._volumeStrip?.volumePopover.syncTheme();
        for (const syncHighlight of this._previewHighlights)
            syncHighlight();
    }

    _overviewIsVisible() {
        return Main.overview.visible || Main.overview.visibleTarget;
    }

    // Hover never previews a folder, but a folder click action may show them.
    _windowsForItem(item) {
        if (item._taskbarApp?._simpleTaskbarAppFolder)
            return [];

        return this._previewWindows(item);
    }

    _previewWindows(item) {
        return windowsForTaskbarItem(
            item,
            app => this._getInterestingWindows(app)
        );
    }

    _clearTimeout(name) {
        const id = this[name];
        if (id)
            GLib.Source.remove(id);
        this[name] = 0;
        if (name === '_previewOpenId')
            this._previewPendingItem = null;
    }

    _clearTimeouts() {
        this._clearTimeout('_previewOpenId');
        this._clearTimeout('_previewCloseId');
        this._peekController.cancel();
        this._clearSwitch();
        this._clearDrawWait();
        if (this._previewRefreshId)
            GLib.Source.remove(this._previewRefreshId);
        this._previewRefreshId = 0;
    }

    _clearSwitch() {
        if (this._previewSwitchId)
            GLib.Source.remove(this._previewSwitchId);
        this._previewSwitchId = 0;
        this._previewSwitchPointer = null;
        this._setPreviewSwitchItem(null);
    }

    _pointerIsOverPreview(item) {
        if (!item.mapped)
            return false;

        const [x, y] = global.get_pointer();
        const actor = global.stage.get_actor_at_pos(Clutter.PickMode.ALL, x, y);
        const menu = this._previewMenus.get(item._taskbarButton);
        const top = menu?.previewTop;
        return item.contains(actor) || menu?.actor.contains(actor) === true ||
            (top && actor === top) ||
            this.volumePopoverContains(actor);
    }

    get volumePopoverIsOpen() {
        return this._volumeStrip !== null;
    }

    // The volume bubble of a media strip lies outside the preview menu, in
    // Main.uiGroup.
    volumePopoverContains(actor) {
        return this._volumeStrip?.volumePopover.contains(actor) === true;
    }

    // The pointer is inside the open preview of a member of a folder popup,
    // or on its volume bubble, which can reach beyond the box.
    isPointerInMemberPreview() {
        const item = this._previewItem;
        const menu = this._previewMenus.get(item?._taskbarButton);
        return Boolean(item?._taskbarAppFolderPopupActor && menu &&
            (this._pointerIsInsideBox(menu) || this._pointerIsOnVolumePopover()));
    }

    _pointerIsOnVolumePopover() {
        const popover = this._volumeStrip?.volumePopover;
        if (!popover?.visible)
            return false;

        const [x, y] = global.get_pointer();
        const {x1, y1, x2, y2} = extentsRect(popover);
        return x >= x1 && x < x2 && y >= y1 && y < y2;
    }

    _pointerIsInsideBox(menu) {
        if (!menu.box.mapped)
            return false;

        const [x, y] = global.get_pointer();
        const {x1, y1, x2, y2} = extentsRect(menu.box);
        return x >= x1 && x < x2 && y >= y1 && y < y2;
    }

    // Only a box at a custom distance holds the preview open across the gap;
    // with GNOME's placement it closes as it always did.
    _pointerIsBetweenIconAndPreview(item) {
        const menu = this._previewMenus.get(item._taskbarButton);
        if (!item.mapped || !menu?.previewOffset || !menu.box.mapped)
            return false;

        const [x, y] = global.get_pointer();
        const icon = this._enlargedIconRect(item);
        const box = menu.box.get_transformed_extents();
        const [iconStart, iconEnd] = [{x: icon.x1, y: icon.y1}, {x: icon.x2, y: icon.y2}];
        const [boxStart, boxEnd] = [box.get_top_left(), box.get_bottom_right()];
        const within = (value, start, end) => value >= start && value <= end;
        const insideBoxWidth = within(x, boxStart.x, boxEnd.x);
        const insideBoxHeight = within(y, boxStart.y, boxEnd.y);
        if (insideBoxWidth && insideBoxHeight)
            return true;

        const insideWidth = insideBoxWidth && within(x, iconStart.x, iconEnd.x);
        const insideHeight = insideBoxHeight && within(y, iconStart.y, iconEnd.y);
        switch (menu._boxPointer.arrowSide) {
        case St.Side.TOP:
            return insideWidth && within(y, iconEnd.y, boxStart.y);
        case St.Side.BOTTOM:
            return insideWidth && within(y, boxEnd.y, iconStart.y);
        case St.Side.LEFT:
            return insideHeight && within(x, iconEnd.x, boxStart.x);
        case St.Side.RIGHT:
            return insideHeight && within(x, boxEnd.x, iconStart.x);
        }
        return false;
    }

    _taskbarItemAtPointer() {
        const [x, y] = global.get_pointer();
        const actor = global.stage.get_actor_at_pos(Clutter.PickMode.ALL, x, y);

        const cloneItem = this._topCloneItems.get(actor);
        if (cloneItem?.mapped)
            return cloneItem;
        const hoverItem = this._itemCopy?.hoverCloneItem(actor);
        if (hoverItem?.mapped)
            return hoverItem;

        for (const item of this._getTaskbarItems()) {
            if (item.mapped && item.contains(actor))
                return item;
        }

        return null;
    }

    _setHoverItem(item) {
        if (this._previewHoverItem === item)
            return;

        this._previewHoverItem?.remove_style_pseudo_class('hover');
        this._previewHoverItem = item;
        item?.add_style_pseudo_class('hover');

        if (item && this._windowsForItem(item).length === 0)
            this.scheduleTooltip(item);
        else
            this.hideTooltip();
    }

    getBadgeSibling(item) {
        let menu = this._previewMenus.get(item._taskbarButton);
        if (!menu && this._closingPreviewMenus) {
            for (const closing of this._closingPreviewMenus) {
                if (closing.previewItem === item) {
                    menu = closing;
                    break;
                }
            }
        }
        if (!menu)
            return null;

        const top = menu.previewTop;
        if (top?.mapped && top.get_parent() === Main.uiGroup)
            return top;

        return menu.actor?.mapped && menu.actor.get_parent() === Main.uiGroup
            ? menu.actor
            : null;
    }

    raiseOverlays() {
        const menu = this._previewMenus.get(this._previewItem?._taskbarButton);
        if (menu)
            this._stackPreview(menu, this._previewItem);
        this._volumeStrip?.volumePopover.raise();
        this._tooltipController.raise();
    }

    // The pointer is on another item, so the one kept highlighted for its
    // preview no longer has a reason to be.
    dropHoverItem(except) {
        const item = this._previewHoverItem;
        if (!item || item === except)
            return;

        this._previewHoverItem = null;
        item.remove_style_pseudo_class('hover');
        item._taskbarAppFolderReleaseHover?.();
    }

    _releaseHoverItem() {
        const item = this._previewHoverItem;
        this._previewHoverItem = null;
        if (item && item !== this._taskbarItemAtPointer())
            item.remove_style_pseudo_class('hover');
    }

    _queueRefresh(app) {
        if (this._previewRefreshId)
            return;

        this._previewRefreshId = GLib.idle_add(GLib.PRIORITY_HIGH_IDLE, () => {
            this._previewRefreshId = 0;
            const item = this._previewItem;
            // Rebuilding the cards would destroy a volume bubble in use.
            if (item?._taskbarApp === app && this._volumeStrip)
                this._refreshDeferred = true;
            else if (item?._taskbarApp === app)
                this._refresh(item);
            return GLib.SOURCE_REMOVE;
        });
    }

    _refresh(item) {
        const button = item._taskbarButton;
        const menu = this._previewMenus.get(button);
        const previewBox = menu?.previewBox;
        const windows = sortWindowsByCreation(this._previewWindows(item));
        if (!previewBox || windows.length === 0) {
            this.hide(true);
            return;
        }

        this._peekController.cancel();
        this._peekController.restore();
        this._deactivateMediaStrips();
        previewBox.destroy_all_children();
        this._previewMediaRow?.destroy_all_children();
        this._populatePreviews(item, windows, menu, previewBox, this._previewMediaRow);
        menu.actor.queue_relayout();
        this._watchUndrawn(item, windows);
    }

    _syncMediaWatcher() {
        if (!this._settings.get_boolean(MEDIA_ENABLED_KEY)) {
            this._releaseMediaWatcher();
            return;
        }
        if (this._mediaWatcher)
            return;

        this._mediaWatcher = acquireMprisPlayerWatcher(this);
        this._mediaWatcher.subscribe(this, () => {
            const item = this._previewItem;
            if (item && mediaEntriesKey(this._mediaEntries(item, this._windowsForItem(item))) !== this._mediaKey)
                this._queueRefresh(item._taskbarApp);
        });
    }

    _mediaEntries(item, windows) {
        return this._mediaWatcher
            ? mediaEntriesForApp(this._mediaWatcher.players, item._taskbarApp, windows)
            : [];
    }

    _releaseMediaWatcher() {
        if (!this._mediaWatcher)
            return;

        this._mediaWatcher.unsubscribe(this);
        this._mediaWatcher = null;
        releaseMprisPlayerWatcher(this);
    }

    _previewSpacingStyle() {
        return popupLengthStyle(this._settings, POPUP_SPACING_KEYS.preview.spacing, 'spacing') || null;
    }

    _syncShadowRoom(menu) {
        menu.previewShadowRoom.setShadowed(Boolean(readStyleEffects(this._settings, HOVER_EFFECT_KEYS).shadow) ||
            Object.values(PREVIEW_ITEM_PLACES).some(place => elementEffects(this._settings, place).shadow));
    }

    // The padding of the window cards and of their titles adds to their
    // height, so the scroll view of the box grows by it before it scrolls.
    _syncScrollHeight(menu) {
        const scrollView = menu.previewScroll;
        if (!scrollView)
            return;
        const extraHeight = sides => sides ? sides.top + sides.bottom : 0;
        const padding = [WINDOW_CARD_PADDING_KEY, WINDOW_TITLE_PADDING_KEY, WINDOW_MINIATURE_PADDING_KEY]
            .reduce((sum, key) => sum + Math.max(...paddingKeysOf(key)
                .map(stateKey => extraHeight(readPadding(this._settings, stateKey)))), 0);
        const margins = extraHeight(readMargin(this._settings, WINDOW_CARD_MARGIN_KEY));
        const size = this._settings.get_int(WINDOW_MINIATURE_HEIGHT_KEY);
        // A vertically aligned title takes no room of its own (takeTitleGap).
        const room = padding + margins + Math.max(0, size - PREVIEW_HEIGHT);
        const base = menu.actor.has_style_class_name(MEDIA_STYLE_CLASS) ? MEDIA_SCROLL_MAX_HEIGHT : SCROLL_MAX_HEIGHT;
        scrollView.set_style(menu.previewScrollBaseStyle + (room ? `max-height: ${base + room}px;` : ''));
    }

    _populatePreviews(item, windows, menu, previewBox, mediaRow) {
        const enhanced = this._settings.get_boolean(ENHANCED_STYLE_KEY);
        if (enhanced)
            menu.actor.add_style_class_name(ENHANCED_STYLE_CLASS);
        else
            menu.actor.remove_style_class_name(ENHANCED_STYLE_CLASS);
        if (this._settings.get_boolean(MEDIA_ENABLED_KEY))
            menu.actor.add_style_class_name(MEDIA_STYLE_CLASS);
        else
            menu.actor.remove_style_class_name(MEDIA_STYLE_CLASS);
        this._syncScrollHeight(menu);

        const entries = this._mediaEntries(item, windows);
        this._mediaKey = mediaEntriesKey(entries);
        const unplaced = new Set(entries);
        for (const window of windows) {
            const created = this._createWindowPreview(window, item._taskbarApp, enhanced, menu);
            if (!created)
                continue;

            const {slot: preview, width} = created;

            const own = entries.filter(entry => entry.window === window);
            if (own.length === 0) {
                previewBox.add_child(preview);
                continue;
            }

            const column = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL});
            column.add_child(preview);
            for (const entry of own) {
                unplaced.delete(entry);
                const strip = this._createMediaStrip(entry, item, menu, width);
                if (enhanced) {
                    strip.y_expand = true;
                    strip.y_align = Clutter.ActorAlign.CENTER;
                }
                column.add_child(strip);
            }
            previewBox.add_child(column);
        }
        for (const entry of unplaced)
            mediaRow.add_child(this._createMediaStrip(entry, item, menu, PREVIEW_WIDTH));
        mediaRow.visible = mediaRow.get_n_children() > 0;
    }

    _createMediaStrip({player}, item, menu, width) {
        const strip = new PreviewMediaStrip({
            player,
            app: item._taskbarApp,
            width: Math.max(MEDIA_STRIP_MIN_WIDTH, width),
            onVolumePopoverChanged: (owner, open) => this._volumePopoverChanged(owner, open),
            getTrackSurface: () => menu.previewTrackSurface,
        });
        this._mediaStrips.push(strip);
        return strip;
    }

    _volumePopoverChanged(strip, open) {
        if (open) {
            this._volumeStrip?.volumePopover.dismiss();
            this._volumeStrip = strip;
            this._clearTimeout('_previewCloseId');
        } else if (this._volumeStrip === strip) {
            this._volumeStrip = null;
            if (this._refreshDeferred && this._previewItem) {
                this._refreshDeferred = false;
                this._queueRefresh(this._previewItem._taskbarApp);
            }
            this.scheduleClose();
        }
    }

    _deactivateMediaStrips() {
        for (const strip of this._mediaStrips)
            strip.deactivate();
        this._mediaStrips = [];
    }

    _createWindowPreview(window, app, enhanced, menu) {
        const source = window.get_compositor_private();
        if (!source)
            return null;

        const [sourceWidth, sourceHeight] = source.get_size();
        if (sourceWidth <= 0 || sourceHeight <= 0)
            return null;

        const maxWidth = this._settings.get_int(WINDOW_MINIATURE_WIDTH_KEY) || PREVIEW_WIDTH;
        const maxHeight = this._settings.get_int(WINDOW_MINIATURE_HEIGHT_KEY) || PREVIEW_HEIGHT;
        const scale = Math.min(1, maxWidth / sourceWidth, maxHeight / sourceHeight);
        const previewWidth = Math.max(1, Math.round(sourceWidth * scale));
        const previewHeight = Math.max(1, Math.round(sourceHeight * scale));
        const clone = new Clutter.Clone({
            source,
            width: previewWidth,
            height: previewHeight,
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
            x_expand: true,
            y_expand: true,
        });
        const thumbnail = new St.Widget({
            style_class: 'simple-taskbar-preview-thumbnail',
            layout_manager: new Clutter.BinLayout(),
            width: previewWidth,
            height: previewHeight,
            clip_to_allocation: true,
        });
        thumbnail.add_child(clone);
        if (enhanced)
            thumbnail.x_align = Clutter.ActorAlign.CENTER;
        // Keep the shadow outside the clip and keep the same actors across states.
        const miniature = new St.Bin({
            child: thumbnail,
            x_align: enhanced ? Clutter.ActorAlign.CENTER : Clutter.ActorAlign.FILL,
        });

        const title = window.get_title() || _('Untitled Window');
        const label = new St.Label({
            style_class: 'simple-taskbar-preview-title',
            text: title,
            width: previewWidth,
            x_align: Clutter.ActorAlign.START,
        });
        label.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        const content = new St.BoxLayout({
            style_class: 'simple-taskbar-preview-content',
            orientation: Clutter.Orientation.VERTICAL,
        });
        if (enhanced) {
            label.set_width(-1);
            label.x_expand = true;
            label.x_align = Clutter.ActorAlign.FILL;
            label.y_align = Clutter.ActorAlign.CENTER;
        }
        const icon = thumbnailIcon(this._settings, WINDOW_PREVIEW_ICON_KEYS, app);
        if (icon?.overPreview) {
            thumbnail.add_child(icon.actor);
            content.add_child(label);
        } else if (icon) {
            // The row is as tall as the icon with its padding, and the
            // title stays in one line with the icon (audit item N22).
            label.y_align = Clutter.ActorAlign.CENTER;
            const header = new St.BoxLayout();
            header.add_child(icon.actor);
            header.add_child(label);
            content.add_child(header);
        } else {
            content.add_child(label);
        }
        content.add_child(miniature);

        const previewButton = new St.Button({
            style_class: 'simple-taskbar-preview-button',
            reactive: true,
            can_focus: true,
            track_hover: true,
            accessible_name: title,
            child: content,
        });
        previewButton.connect('button-press-event', (_actor, event) => {
            if (event.get_button() !== Clutter.BUTTON_MIDDLE ||
                !this._settings.get_boolean('preview-middle-click-close') ||
                !window.can_close())
                return Clutter.EVENT_PROPAGATE;

            this.hide();
            window.delete(global.get_current_time());
            return Clutter.EVENT_STOP;
        });
        previewButton.connect('clicked', () => {
            this.hide();
            this._onPreviewActivated();
            Main.activateWindow(window);
            Main.overview.hide();
        });

        const preview = new St.Widget({
            style_class: 'simple-taskbar-preview-item',
            layout_manager: new Clutter.BinLayout(),
            reactive: true,
            track_hover: true,
        });
        const margin = styleMarginCss(this._settings, WINDOW_CARD_MARGIN_KEY);
        preview.add_child(previewButton);
        const getLight = () => menu.actor.has_style_class_name('simple-taskbar-preview-light');
        const blurSettings = new PreviewHighlightBlurSettings(this._settings, getLight);
        // The hovered card blurs in the Blur Mode of its style.
        const itemBlur = new HighlightBlur({settings: blurSettings, targets: [preview],
            keys: {...HIGHLIGHT_BLUR_SETTINGS, mode: 'window-preview-highlight-blur-mode',
                source: 'window-preview-highlight-color-source'}});
        itemBlur.enable();
        new HighlightBlur({
            settings: blurSettings,
            targets: [previewButton],
        }).enable();

        // An inline highlight has no :hover or :focus, so it is set and
        // cleared with each state. A focused button draws the only layer:
        // the hovered item under it stays clear, also of its :hover color,
        // so two gradients of different widths never meet at an edge.
        let focused = false;
        let pressed = false;
        const attentionAnimation = new AttentionActorAnimation(this._settings, preview,
            ATTENTION_PLACE_KEYS.previewItemAttention.animation);
        const syncHighlight = () => {
            const state = {pressed, highlighted: preview.hover || focused};
            const stateName = thumbnailState(window, state);
            attentionAnimation.sync(thumbnailPlace(PREVIEW_ITEM_PLACES, window,
                {pressed, highlighted: preview.hover || focused}) === PREVIEW_ITEM_PLACES.attention);
            const light = getLight();
            const dominant = () => this._iconColors.getAppColor(app);
            const focusLook = focused ? previewHighlightLook(this._settings, 'focus', light, dominant) : null;
            const hoverLook = preview.hover && !focusLook
                ? previewHighlightLook(this._settings, 'hover', light, dominant) : null;
            const surface = thumbnailSurface(this._settings, PREVIEW_ITEM_PLACES, window, {
                pressed,
                highlighted: preview.hover || focused,
                getDominant: dominant,
            });
            const clear = {style: 'background-color: transparent;'};
            const itemStyle = thumbnailSurfaceCss(preview, surface, focusLook && preview.hover ? clear : hoverLook,
                {bare: true});
            const focusStyle = highlightCss(previewButton, surface?.custom && focused ? clear : focusLook) || null;
            itemBlur.setTargetOverride(preview, surface?.custom ? surface.blur : null);
            const fade = stateFadeCss(this._settings, Object.values(PREVIEW_ITEM_PLACES));
            const shapePlace = thumbnailShapePlace(PREVIEW_ITEM_PLACES, window,
                {pressed, highlighted: preview.hover || focused}, PREVIEW_HOVER_PLACE);
            const radius = placeRadiusCss(this._settings, shapePlace);
            preview.set_style(fade + (itemStyle ?? '') + radius +
                placePaddingCss(this._settings, shapePlace) + margin || null);
            previewButton.set_style((focusStyle ?? '') + radius || null);
            const effects = stateName === 'hover' ? readStyleEffects(this._settings, HOVER_EFFECT_KEYS)
                : thumbnailEffects(this._settings, PREVIEW_ITEM_PLACES, window, state);
            syncStyleEffects(preview, {...effects, bottom: true});
            syncContentShadows(preview, {
                iconShadow: elementEffects(this._settings, PREVIEW_ICON_PLACE).iconShadow ?? effects.iconShadow,
            });
            // The rim goes after the focus look of the button too.
            syncHighlightMaterial(preview, this._settings, shapePlace, surface, content, dominant);
            icon?.actor.set_style(placePaddingCss(this._settings, PREVIEW_ICON_PLACE) || null);
            const titlePlace = PREVIEW_TITLE_PLACES[stateName];
            // The hovered card's text is the hover place's, the others'
            // that of their surface.
            const text = stateName === 'hover'
                ? elementText(this._settings, PREVIEW_HOVER_PLACE, dominant)
                : surface?.text;
            const popupText = menu.previewTitleText;
            const titleStyle = {
                shapePlace: titlePlace,
                fallbackText: text ? surfaceTextCss({text}) : '',
                fallbackEffects: effects,
                popupText: popupText.css,
                popupTextShadow: popupText.textShadow,
                // The stylesheet keeps the same room while nothing changes it.
                themePadding: previewTitlePadding(this._settings,
                    titleTextAlign(this._settings, titlePlace, text?.align).halign),
            };
            // A vertically aligned title, by its own style or the card's,
            // moves in its row and the gap below it.
            const row = label.get_parent() === content ? label : label.get_parent();
            const besideIcon = icon && !icon.overPreview ? icon.actor : null;
            syncTitleRoom(preview, content, row, titleAlignedVertically(this._settings, titlePlace, text),
                (room, gap) => {
                    syncTitleStyle(this._settings, label, titlePlace, {...titleStyle, minHeight: room});
                    besideIcon?.set_style(placePaddingCss(this._settings, PREVIEW_ICON_PLACE) +
                        (gap ? `margin-bottom: ${gap}px;` : '') || null);
                });
            syncMiniatureStyle(this._settings, miniature, thumbnail, PREVIEW_MINIATURE_PLACES[stateName],
                enhanced ? ENHANCED_THUMBNAIL_RADIUS : 0, dominant);
        };
        previewButton.connect('key-focus-in', () => {
            focused = true;
            syncHighlight();
        });
        previewButton.connect('key-focus-out', () => {
            focused = false;
            syncHighlight();
        });
        preview.connect('notify::hover', syncHighlight);
        watchThumbnailPress(previewButton, value => {
            pressed = value;
            syncHighlight();
        }, preview);
        window.connectObject(
            'notify::demands-attention', syncHighlight,
            'notify::urgent', syncHighlight,
            preview
        );
        this._previewHighlights.add(syncHighlight);
        preview.connect('destroy', () => this._previewHighlights?.delete(syncHighlight));
        syncHighlight();
        preview.connect('notify::hover', actor => {
            if (actor.hover)
                this._peekController.schedule(window, actor);
            else
                this._peekController.leave();
        });

        this._addCloseButton(preview, window, enhanced, menu);

        // The blur of the highlight is added beside the preview, which in
        // the box of previews would take a place of its own and push the
        // preview aside, so the preview gets a parent of its own.
        const slot = new St.Widget({layout_manager: new Clutter.BinLayout()});
        slot.add_child(preview);
        return {slot, width: previewWidth};
    }

    _addCloseButton(preview, window, enhanced, menu) {
        if (this._settings.get_boolean(WINDOW_CLOSE_BUTTON_KEYS.visible) && window.can_close()) {
            const corner = closeButtonCorner(this._settings, WINDOW_CLOSE_BUTTON_KEYS);
            const closeButton = new St.Button({
                style_class: enhanced
                    ? 'window-close simple-taskbar-preview-close-enhanced'
                    : 'simple-taskbar-preview-close',
                can_focus: true,
                track_hover: true,
                accessible_name: _('Close Window'),
                child: new St.Icon({
                    style_class: 'simple-taskbar-preview-close-icon',
                    icon_name: 'window-close-symbolic',
                }),
            });
            const closeLayer = enhanced ? menu.previewCloseLayer : null;
            const closeButtonBin = new St.Widget({
                layout_manager: new Clutter.BinLayout(),
                opacity: closeLayer ? 255 : 0,
                x_expand: !closeLayer,
                y_expand: !closeLayer,
            });
            closeButtonBin.add_child(closeButton);
            watchCloseButtonStyle(this._settings, closeButton, PREVIEW_CLOSE_BUTTON_PLACES);
            // The highlight layer places the enhanced button itself.
            if (!closeLayer)
                alignCloseButton(closeButtonBin, corner);
            closeButton.connect('clicked', () => {
                window.delete(global.get_current_time());
            });
            if (closeLayer) {
                // The close button of the enhanced style shows while the box
                // does, inside the highlight of its preview. A preview
                // scrolled out of the box hides it.
                const closeButtonSyncs = menu.previewCloseSyncs;
                const syncCloseButton = view => {
                    // A button that was never laid out has no size yet. Its
                    // first layout syncs it again. One laid out again in the
                    // same place (its icon loads after the first layout of
                    // the first popup) does not, so a shown button tries
                    // again after the layout of the next frame.
                    if (!closeButtonBin.has_allocation()) {
                        if (closeButtonBin.mapped)
                            menu.previewQueueCloseSync();
                        return;
                    }

                    const rect = rectIn(preview, closeLayer.get_parent());
                    closeButtonBin.visible = corner.left
                        ? rect.x1 > view.x1 - 1 && rect.x1 < view.x2 - 1
                        : rect.x2 > view.x1 + 1 && rect.x2 < view.x2 + 1;
                    if (!closeButtonBin.visible)
                        return;

                    placeCloseButtonInHighlight(closeButtonBin, preview, corner);
                };
                closeButtonSyncs.add(syncCloseButton);
                closeButtonBin.connect('notify::allocation', menu.previewQueueCloseSync);
                closeButtonBin.connect('destroy', () => closeButtonSyncs.delete(syncCloseButton));
                // The preview stays hovered while its close button is: moving
                // onto the button does not leave the preview, and leaving the
                // button checks the preview again.
                preview.connect('leave-event', (_actor, event) => {
                    const related = event.get_related();
                    return related && closeButtonBin.contains(related)
                        ? Clutter.EVENT_STOP
                        : Clutter.EVENT_PROPAGATE;
                });
                closeButton.connect('notify::hover', () => {
                    if (!closeButton.hover)
                        preview.sync_hover();
                });
                preview.connectObject('destroy', () => closeButtonBin.destroy(), closeButtonBin);
                closeLayer.add_child(closeButtonBin);
            } else {
                const setCloseButtonVisible = visible => {
                    closeButtonBin.remove_all_transitions();
                    closeButtonBin.ease({
                        opacity: visible ? 255 : 0,
                        duration: 100,
                        mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                    });
                };
                closeButton.connect('clicked', () => setCloseButtonVisible(false));
                closeButton.connect('key-focus-in', () => setCloseButtonVisible(true));
                closeButton.connect('key-focus-out', () => {
                    if (!preview.hover)
                        setCloseButtonVisible(false);
                });
                preview.connect('notify::hover', actor => setCloseButtonVisible(actor.hover));
                preview.add_child(closeButtonBin);
            }
        }
    }
}
