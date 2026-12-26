// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import St from 'gi://St';

import {
    APP_ICON_HOVER_ANIMATION,
    APP_ICON_HOVER_ANIMATION_SETTINGS,
} from '../shared/applicationAnimations.js';
import {taskbarItemHighlightTest} from '../shared/highlightSettings.js';
import {
    TaskbarHoverAnimationAnimator,
} from './taskbarHoverAnimationAnimator.js';
import {
    TaskbarHoverAnimationCloneController,
} from './taskbarHoverAnimationCloneController.js';
import {
    TaskbarHoverAnimationGeometry,
} from './taskbarHoverAnimationGeometry.js';
import {
    TaskbarHoverAnimationSettings,
} from './taskbarHoverAnimationSettings.js';
import {
    TaskbarHoverAnimationSmoothing,
} from './taskbarHoverAnimationUtils.js';

const MAGNIFY_TIMELINE_DURATION = 1000;
const MAGNIFIED_ICON_HIT_PADDING = 4;

function extentsRect(extents) {
    return {
        x1: extents.get_x(),
        y1: extents.get_y(),
        x2: extents.get_x() + extents.get_width(),
        y2: extents.get_y() + extents.get_height(),
    };
}

export class TaskbarIconHoverAnimationController {
    constructor({
        settings,
        taskbarActor,
        getLocationActor,
        getStartButton,
        dragController,
        getIconSize,
        getItemIconSize = _item => getIconSize(),
        getRasterScale,
        getPanelThickness,
        getVertical,
        isDragging,
        isBlocked,
        getMonitor,
        getPositionActor,
        getNeighbourActors,
        getEdgeActor,
        raiseOverlays,
        getOpenPreview,
        onMagnifyFrame,
        onCloneAnimated,
        onReserveChanged,
        onExtentsChanged,
        onCloneButtonPress,
        onCloneActivate,
        onCloneScroll,
    }) {
        this._settings = settings;
        this._taskbarActor = taskbarActor;
        this._getLocationActor = getLocationActor;
        this._getStartButton = getStartButton;
        this._getPositionActor = getPositionActor;
        this._getOpenPreview = getOpenPreview;
        this._onMagnifyFrameDone = onMagnifyFrame;
        this._cursorTracker = global.backend.get_cursor_tracker();
        this._trackedItems = new Set();
        this._viewport = null;
        this._hadjustmentValueId = 0;
        this._vadjustmentValueId = 0;
        this._positionActor = null;
        this._lastMotionTimestamp = 0;
        this._lastPointerX = null;
        this._lastPointerY = null;
        this._popupLock = null;
        this._restPopupItem = null;
        this._previewLock = null;
        this._menuLock = null;
        this._lockPoint = null;
        this._lastTrackedPoint = null;
        this._magnifyUpdatePending = false;
        this._cloneGeometryDirty = false;
        this._magnifyTimeline = null;
        this._smoothing = new TaskbarHoverAnimationSmoothing();
        this._settingsController = new TaskbarHoverAnimationSettings({
            settings,
            getIconSize,
            getItemIconSize,
            getRasterScale,
        });
        this._geometry = new TaskbarHoverAnimationGeometry({
            taskbarActor,
            getLocationActor,
            getStartButton,
            getStretchEntry: item => this._cloneController.getStretchEntry(item),
            getVertical,
            getAnimationType: () =>
                this._settingsController.getAnimationType(),
            getPanelPosition: () =>
                this._settingsController.getPanelPosition(),
            getMonitor,
        });
        this._cloneController = new TaskbarHoverAnimationCloneController({
            geometry: this._geometry,
            dragController,
            stackAbovePositionActor: Boolean(settings.isDock),
            getAnimationType: () =>
                this._settingsController.getAnimationType(),
            getMonitor,
            getVertical,
            isDragging,
            raiseOverlays,
            onCloneButtonPress,
            onCloneActivate,
            onCloneScroll,
            smoothing: this._smoothing,
        });
        this._animator = new TaskbarHoverAnimationAnimator({
            settings: this._settingsController,
            geometry: this._geometry,
            clones: this._cloneController,
            getIconSize,
            getPanelThickness,
            getVertical,
            isDragging,
            isBlocked,
            getNeighbourActors,
            getEdgeActor,
            onReserveChanged,
            onExtentsChanged,
            onCloneAnimated,
            queueMagnifyFrames: () => this._startMagnifyFrames(),
            queueMagnifyUpdate: () => this._requestMagnifyUpdate(),
            smoothing: this._smoothing,
        });
    }

    enable() {
        this._viewport = this._taskbarActor.get_parent();
        this._geometry.setViewport(this._viewport);
        this._viewport.connectObject(
            'motion-event', (_actor, event) => this._onMotionEvent(event),
            'leave-event', actor => this._onLeaveEvent(actor),
            'notify::allocation', () => this._updateCloneGeometry(),
            // Shell shutdown destroys the bar while the extension stays
            // enabled, and its last main loop still runs the Magnify frames.
            'destroy', () => this._removeLaterSources(),
            this
        );
        this._cursorTracker.connectObject(
            'position-invalidated', () => this._onPointerPositionInvalidated(),
            this
        );
        // Plain handler ids: adjustments have no destroy signal, so tracked
        // handlers would be disconnected from a disposed adjustment when the
        // shell exits without disabling the extension.
        this._hadjustmentValueId = this._viewport.hadjustment.connect(
            'notify::value', () => this._updateCloneGeometry()
        );
        this._vadjustmentValueId = this._viewport.vadjustment.connect(
            'notify::value', () => this._updateCloneGeometry()
        );
        this._positionActor = this._getPositionActor();
        this._geometry.setPositionActor(this._positionActor);
        this._positionActor.connectObject(
            'notify::x', () => this._updateCloneGeometry(),
            'notify::y', () => this._updateCloneGeometry(),
            'notify::translation-x', () => this._updateCloneGeometry(),
            'notify::translation-y', () => this._updateCloneGeometry(),
            'notify::allocation', () => this._updateCloneGeometry(),
            this
        );
        this._taskbarActor.connectObject(
            'child-added', (_actor, child) => this._trackItem(child),
            'child-removed', (_actor, child) => this.removeItem(child),
            'notify::allocation', () => this._queueMagnifyUpdate(),
            this
        );
        const locationActor = this._getLocationActor();
        locationActor.connectObject(
            'child-added', (_actor, child) => this._trackItem(child),
            'child-removed', (_actor, child) => this.removeItem(child),
            this
        );
        for (const actor of [locationActor, this._getStartButton()]) {
            actor.connectObject(
                'motion-event', (_actor, event) => this._onMotionEvent(event),
                'leave-event', target => this._onLeaveEvent(target),
                'notify::allocation', () => this._updateCloneGeometry(),
                'notify::mapped', () => this._updateCloneGeometry(),
                this
            );
        }
        this._settings.connectObject(
            'changed::animate-appicon-hover-animation-type',
            () => this._onAnimationTypeChanged(),
            'changed::panel-position',
            () => this._onAnimationTypeChanged(),
            'changed::combine-app-buttons-mode',
            () => this._onAnimationTypeChanged(),
            'changed::default-gnome-panel',
            () => this._onAnimationTypeChanged(),
            'changed::default-panel-show-running-windows',
            () => this._onAnimationTypeChanged(),
            'changed::hide-app-labels',
            () => this._onAnimationTypeChanged(),
            'changed::application-click-animation',
            () => this._onClickAnimationChanged(),
            this
        );
        for (const key of Object.values(APP_ICON_HOVER_ANIMATION_SETTINGS)) {
            this._settings.connectObject(
                `changed::${key}`,
                () => this._onAnimationSettingsChanged(),
                this
            );
        }

        for (const child of [
            ...this._taskbarActor.get_children(),
            ...locationActor.get_children(),
        ])
            this._trackItem(child);
    }

    disable() {
        this._cloneController.clearAttention();
        this._removeLaterSources();
        this._disconnectSignals();
        this._animator.resetAnimations();
    }

    _disconnectSignals() {
        if (!this._viewport)
            return;

        this._viewport.disconnectObject(this);
        this._cursorTracker.disconnectObject(this);
        this._viewport.hadjustment.disconnect(this._hadjustmentValueId);
        this._hadjustmentValueId = 0;
        this._viewport.vadjustment.disconnect(this._vadjustmentValueId);
        this._vadjustmentValueId = 0;
        this._positionActor.disconnectObject(this);
        this._taskbarActor.disconnectObject(this);
        this._getLocationActor().disconnectObject(this);
        this._getStartButton().disconnectObject(this);
        this._settings.disconnectObject(this);
        for (const item of this._trackedItems)
            this._disconnectItem(item);
        this._trackedItems.clear();
        this._viewport = null;
    }

    destroy() {
        this._removeLaterSources();
        this._disconnectSignals();
        this._animator.destroy();
        this._animator = null;
        this._cloneController.destroy();
        this._cloneController = null;
        this._settingsController.destroy();
        this._settingsController = null;
        this._geometry.destroy();
        this._geometry = null;
        this._smoothing = null;
        this._trackedItems = null;
        this._cursorTracker = null;
        this._viewport = null;
        global.stage.disconnectObject(this);
        this._popupLock = null;
        this._previewLock = null;
        this._menuLock = null;
        this._lastTrackedPoint = null;
        this._positionActor = null;
        this._getPositionActor = null;
        this._getOpenPreview = null;
        this._onMagnifyFrameDone = null;
        this._getStartButton = null;
        this._getLocationActor = null;
        this._taskbarActor = null;
        this._settings = null;
    }

    _removeLaterSources() {
        if (this._magnifyTimeline) {
            this._magnifyTimeline.stop();
            this._magnifyTimeline.disconnectObject(this);
            this._magnifyTimeline = null;
        }
        this._magnifyUpdatePending = false;
        this._cloneGeometryDirty = false;
        this._lockPoint = null;
    }

    getReserve() {
        return this._animator.getReserve();
    }

    getOutwardReserve() {
        return this._animator.getOutwardReserve();
    }

    isPointerInMagnifyBounds() {
        if (!this._animator.isMagnifyActive())
            return false;

        const [pointerX, pointerY] = global.get_pointer();
        return this._geometry.isPointerInMagnifyBounds(
            pointerX,
            pointerY,
            this._animator.getOutwardReserve(),
            this._animator.getPointerExtents()
        );
    }

    setAttentionPlaying(item, playing) {
        this._cloneController.setAttention(item, playing);
    }

    getCloneHost() {
        return this._cloneController.host;
    }

    hoverCloneItem(actor) {
        return this._cloneController.cloneItem(actor);
    }

    getEnlargedIconRect(item, includeHighlight = false) {
        return this._cloneController.getIconRect(item, includeHighlight);
    }

    // The rect of an item as its copy draws it. Simple and Ripple without
    // animations keep the tooltip at their reserve, as before it followed.
    getTooltipRect(item, includeHighlight) {
        if (this._settingsController.getAnimationType() !== APP_ICON_HOVER_ANIMATION.MAGNIFY &&
            !St.Settings.get().enable_animations)
            return null;

        return this._cloneController.getVisualRect(item, includeHighlight);
    }

    // Whether the icons move in this frame: the Magnify frames run, or a
    // Simple or Ripple ease does.
    isAnimating() {
        return Boolean(this._magnifyTimeline?.is_playing()) || this._cloneController.isEasing();
    }

    syncIconResolution(item) {
        this._geometry.invalidate();
        this._settingsController.syncIconResolution(item);
    }

    dropAnimations() {
        if (!this._viewport)
            return;

        this._lockPoint = null;
        this._animator.dropAnimations();
    }

    // While the pointer is in the region of an open popup (but not on the bar
    // itself) the animation is held as if the pointer were still on the
    // item, at the spot it was last tracked on.
    setPopupLock(item, contains, popup) {
        this._popupLock = {item, contains};
        this._cloneController.setPopup(popup, item);
    }

    // A popup opened while the pointer is off the bar and its enlarged
    // icons has nothing to hold: Magnify there is on its way out, and a hold
    // would keep the zoom for as long as the pointer rests on the popup. It
    // ends now, and the popup stands from the folder icon at rest.
    releaseForPopup(item) {
        this._restPopupItem = null;
        if (!this._viewport || this._menuLock ||
            this._settingsController.getAnimationType() !== APP_ICON_HOVER_ANIMATION.MAGNIFY)
            return;

        const [pointerX, pointerY] = global.get_pointer();
        if (this._isPointerInMagnifyZone(pointerX, pointerY))
            return;

        this._restPopupItem = item;
        this._lockPoint = null;
        this._magnifyUpdatePending = false;
        this._animator.dropAnimations();
    }

    clearPopupLock() {
        this._restPopupItem = null;
        if (!this._popupLock)
            return;

        this._popupLock = null;
        this._cloneController.clearPopup();
        this.syncPopupLock();
    }

    // The same hold for the open window preview of an item, so the enlarged
    // icon, and the preview placed against it, stay put while the pointer is
    // inside the preview.
    setPreviewLock(item, contains) {
        this._previewLock = {item, contains};
        // The preview's icon copy covers the bar item, so once the pointer is
        // on the copy the bar sees neither motion nor a leave when it goes on.
        global.stage.connectObject(
            'captured-event', (_stage, event) => this._onPreviewPointerEvent(event), this);
    }

    clearPreviewLock() {
        global.stage.disconnectObject(this);
        if (!this._previewLock)
            return;

        this._previewLock = null;
        this.syncPopupLock();
    }

    // The same hold while the menu of an item is open, wherever the pointer
    // is, the bar included: the menu's grab takes the hover from the item.
    setMenuLock(item) {
        this._menuLock = {item, contains: () => true};
        const [pointerX, pointerY] = global.get_pointer();
        this._lockedPointer(pointerX, pointerY);
    }

    clearMenuLock() {
        const lock = this._menuLock;
        if (!lock)
            return;

        this._menuLock = null;
        const [pointerX, pointerY] = global.get_pointer();
        this._lockedPointer(pointerX, pointerY);
        // The item lost its hover to the grab while the hold ignored it. On
        // the item it gets it back once the grab ends; anywhere else it rests.
        if (this._viewport && !this._pointerOnActor(lock.item, pointerX, pointerY))
            this._animator.onItemHoverChanged(lock.item);
    }

    _onPreviewPointerEvent(event) {
        if (event.type() !== Clutter.EventType.MOTION || !this._viewport)
            return Clutter.EVENT_PROPAGATE;

        const type = this._settingsController.getAnimationType();
        if (!type || type === APP_ICON_HOVER_ANIMATION.MAGNIFY ||
            type === APP_ICON_HOVER_ANIMATION.SIMPLE || this._animator.isDragging())
            return Clutter.EVENT_PROPAGATE;

        const [pointerX, pointerY] = event.get_coords();
        if (this._lockedPointer(pointerX, pointerY))
            return Clutter.EVENT_PROPAGATE;

        if (this._isPointerInPreviewRegion(pointerX, pointerY, true))
            return Clutter.EVENT_PROPAGATE;

        if (this._isPointerInMagnifyZone(pointerX, pointerY))
            this._trackPointer(pointerX, pointerY);
        else
            this._animator.dropAnimations();
        return Clutter.EVENT_PROPAGATE;
    }

    // Called for pointer motion outside the bar, which the bar never sees.
    syncPopupLock() {
        if (!this._viewport)
            return;

        const [pointerX, pointerY] = global.get_pointer();
        if (this._lockedPointer(pointerX, pointerY) ||
            !this._pointerOnBar(pointerX, pointerY))
            return;

        const type = this._settingsController.getAnimationType();
        if (type && type !== APP_ICON_HOVER_ANIMATION.MAGNIFY &&
            type !== APP_ICON_HOVER_ANIMATION.SIMPLE)
            this._trackPointer(pointerX, pointerY);
    }

    // Magnify holds only while it is on: once it ended, its clones still
    // easing back have nothing to hold.
    _holdsAnimation() {
        return this._settingsController.getAnimationType() === APP_ICON_HOVER_ANIMATION.MAGNIFY
            ? this._animator.isMagnifyActive()
            : this._cloneController.hasClones();
    }

    _pointerOnBar(pointerX, pointerY) {
        return this._pointerOnActor(this._viewport, pointerX, pointerY);
    }

    _pointerOnActor(actor, pointerX, pointerY) {
        const extents = actor.get_transformed_extents();
        return pointerX >= extents.get_x() &&
            pointerX < extents.get_x() + extents.get_width() &&
            pointerY >= extents.get_y() &&
            pointerY < extents.get_y() + extents.get_height();
    }

    _lockedPointer(pointerX, pointerY) {
        const lock = [this._menuLock, this._popupLock, this._previewLock].find(
            candidate => candidate?.contains(pointerX, pointerY));
        if (lock && this._viewport &&
            (lock === this._menuLock || !this._pointerOnBar(pointerX, pointerY))) {
            if (!this._lockPoint) {
                if (!this._holdsAnimation())
                    return null;

                const extents = lock.item.get_transformed_extents();
                const [lastX, lastY] = this._lastTrackedPoint ??
                    [pointerX, pointerY];
                this._lockPoint = [
                    Math.clamp(
                        lastX,
                        extents.get_x(),
                        extents.get_x() + extents.get_width() - 1
                    ),
                    Math.clamp(
                        lastY,
                        extents.get_y(),
                        extents.get_y() + extents.get_height() - 1
                    ),
                ];
            }
            return this._lockPoint;
        }

        if (this._lockPoint) {
            this._lockPoint = null;
            this._releasePopupLock(pointerX, pointerY);
        }
        return null;
    }

    _releasePopupLock(pointerX, pointerY) {
        const type = this._settingsController.getAnimationType();
        if (!type)
            return;

        if (!this._isPointerInMagnifyZone(pointerX, pointerY))
            this._animator.dropAnimations();
        else if (type === APP_ICON_HOVER_ANIMATION.MAGNIFY)
            this._requestMagnifyUpdate();
        else if (type === APP_ICON_HOVER_ANIMATION.SIMPLE) {
            for (const item of this._trackedItems) {
                if (item.hover)
                    this._animator.onItemHoverChanged(item);
            }
        } else
            this._animator.update(pointerX, pointerY);
    }

    _trackPointer(pointerX, pointerY) {
        if (this._animator.isDragging() || this._animator.isAnimationBlocked())
            return;

        const type = this._settingsController.getAnimationType();
        const profile = this._settingsController.getAnimationProfile(type);
        const timestamp = Date.now();
        if (this._lastMotionTimestamp &&
            timestamp - this._lastMotionTimestamp < profile.duration / 2)
            return;

        this._lastMotionTimestamp = timestamp;
        this._lastTrackedPoint = [pointerX, pointerY];
        this._animator.update(pointerX, pointerY);
    }

    getIconRect(item) {
        if (item === this._restPopupItem && !this._animator.isMagnifyActive())
            return null;

        const rect = this._cloneController.getVisualRect(item, false);
        return rect && {
            x: rect.x1,
            y: rect.y1,
            width: rect.x2 - rect.x1,
            height: rect.y2 - rect.y1,
        };
    }

    _trackItem(item) {
        this._queueMagnifyUpdate();
        if (!item._taskbarApp || this._trackedItems.has(item))
            return;

        this._trackedItems.add(item);
        this.syncIconResolution(item);
        item.connectObject(
            'notify::hover', () => this._onItemHoverChanged(item),
            'notify::mapped', () => this._updateCloneGeometry(item),
            'notify::allocation', () => this._updateCloneGeometry(item),
            'notify::translation-x', () => this._updateCloneGeometry(item),
            'notify::translation-y', () => this._updateCloneGeometry(item),
            'notify::scale-x', () => this._updateCloneGeometry(item),
            'notify::scale-y', () => this._updateCloneGeometry(item),
            this
        );
        item._taskbarIconContainer.connectObject(
            'notify::allocation', () => this._updateCloneGeometry(item),
            this
        );
        item._taskbarSlot.connectObject(
            'notify::allocation', () => this._updateCloneGeometry(item),
            this
        );
        item._taskbarVisual.connectObject(
            'notify::allocation', () => this._updateCloneGeometry(item),
            'notify::translation-x', () => this._updateCloneGeometry(item),
            'notify::translation-y', () => this._updateCloneGeometry(item),
            'notify::scale-x', () => this._updateCloneGeometry(item),
            'notify::scale-y', () => this._updateCloneGeometry(item),
            this
        );
    }

    removeItem(item) {
        this._queueMagnifyUpdate();
        this._animator.removeItem(item);
        this._cloneController.remove(item);
        this._cloneController.resetStretch(item);
        if (!this._trackedItems.delete(item))
            return;

        this._disconnectItem(item);
    }

    _disconnectItem(item) {
        item.disconnectObject(this);
        item._taskbarIconContainer.disconnectObject(this);
        item._taskbarSlot.disconnectObject(this);
        item._taskbarVisual.disconnectObject(this);
    }

    _queueMagnifyUpdate() {
        this._geometry.invalidate();
        if (!this._animator.isMagnifyActive())
            return;

        this._requestMagnifyUpdate();
    }

    _requestMagnifyUpdate() {
        this._magnifyUpdatePending = true;
        this._startMagnifyFrames();
    }

    _startMagnifyFrames() {
        if (this._magnifyTimeline && this._magnifyTimeline.is_playing())
            return;

        if (this._animator.isMagnifyActive())
            this._animator.resumeSmoothing();
        if (!this._magnifyTimeline) {
            this._magnifyTimeline = new Clutter.Timeline({
                actor: this._viewport,
                duration: MAGNIFY_TIMELINE_DURATION,
                repeat_count: -1,
            });
            this._magnifyTimeline.connectObject('new-frame', () => this._onMagnifyFrame(), this);
        }
        this._magnifyTimeline.start();
    }

    _stopMagnifyFrames() {
        this._magnifyTimeline.stop();
    }

    _onMagnifyFrame() {
        this._advanceMagnify();
        this._onMagnifyFrameDone();
    }

    _advanceMagnify() {
        const updatePending = this._magnifyUpdatePending;
        this._magnifyUpdatePending = false;
        if (this._cloneGeometryDirty) {
            this._cloneGeometryDirty = false;
            this._cloneController.updateGeometry();
        }
        if (!updatePending && !this._animator.isMagnifyActive() &&
            !this._cloneController.hasClones() &&
            !this._cloneController.hasUnsettledStretches()) {
            this._stopMagnifyFrames();
            return;
        }

        if (!updatePending && !this._animator.isMagnifyActive()) {
            this._animator.settleMagnify();
            return;
        }

        const [realX, realY] = global.get_pointer();
        const locked = this._lockedPointer(realX, realY);
        const [pointerX, pointerY] = locked ?? [realX, realY];
        if (!locked) {
            if (!this._isPointerInMagnifyZone(pointerX, pointerY)) {
                this._animator.dropAnimations();
                return;
            }
            this._lastTrackedPoint = [pointerX, pointerY];
        }
        this._animator.update(pointerX, pointerY);
        if (this._animator.isMagnifySettled() && !this._magnifyUpdatePending && !this._cloneGeometryDirty)
            this._stopMagnifyFrames();
    }

    _isPointerInMagnifyZone(pointerX, pointerY) {
        const padding = MAGNIFIED_ICON_HIT_PADDING;
        if (this._geometry.isPointerInMagnifyBounds(pointerX, pointerY, 0,
            this._animator.getPointerExtents()))
            return true;

        const highlightShown = taskbarItemHighlightTest(this._settings);
        if (this._cloneController.containsPoint(pointerX, pointerY, padding, highlightShown))
            return true;

        return this._isPointerInPreviewRegion(pointerX, pointerY);
    }

    // The icon, the preview body and the gap between them.
    _isPointerInPreviewRegion(pointerX, pointerY, includeEnds = false) {
        const padding = MAGNIFIED_ICON_HIT_PADDING;
        const preview = this._getOpenPreview();
        if (!preview)
            return false;

        const highlightShown = taskbarItemHighlightTest(this._settings);
        const bodyRect = extentsRect(preview.body.get_transformed_extents());
        const iconRect = this._cloneController.getIconRect(preview.item,
            highlightShown(preview.item)) ??
            extentsRect(preview.item.get_transformed_extents());
        const within = rect => pointerX >= rect.x1 && pointerX < rect.x2 &&
            pointerY >= rect.y1 && pointerY < rect.y2;
        if (includeEnds && (within(bodyRect) || within(iconRect)))
            return true;

        const corridor = {
            x1: Math.min(bodyRect.x1, iconRect.x1) - padding,
            y1: Math.min(bodyRect.y1, iconRect.y1) - padding,
            x2: Math.max(bodyRect.x2, iconRect.x2) + padding,
            y2: Math.max(bodyRect.y2, iconRect.y2) + padding,
        };
        switch (this._settingsController.getPanelPosition()) {
        case 'top':
            corridor.y1 = iconRect.y2;
            corridor.y2 = bodyRect.y1;
            break;
        case 'bottom':
            corridor.y1 = bodyRect.y2;
            corridor.y2 = iconRect.y1;
            break;
        case 'left':
            corridor.x1 = iconRect.x2;
            corridor.x2 = bodyRect.x1;
            break;
        default:
            corridor.x1 = bodyRect.x2;
            corridor.x2 = iconRect.x1;
            break;
        }
        return pointerX >= corridor.x1 && pointerX < corridor.x2 &&
            pointerY >= corridor.y1 && pointerY < corridor.y2;
    }

    _onAnimationSettingsChanged() {
        this._magnifyUpdatePending = false;
        this._lockPoint = null;
        this._geometry.invalidate();
        this._settingsController.invalidate();
        this._lastMotionTimestamp = 0;
        this._animator.resetAnimations();
    }

    _onAnimationTypeChanged() {
        this._onAnimationSettingsChanged();
        this._syncIconResolutions();
    }

    _onClickAnimationChanged() {
        this._settingsController.invalidate();
        this._syncIconResolutions();
    }

    _syncIconResolutions() {
        for (const item of this._trackedItems)
            this.syncIconResolution(item);
    }

    _onItemHoverChanged(item) {
        const [pointerX, pointerY] = global.get_pointer();
        if (this._lockedPointer(pointerX, pointerY))
            return;

        this._animator.onItemHoverChanged(item);
    }

    _onMotionEvent(event) {
        const [eventX, eventY] = event.get_coords();
        if (this._lockedPointer(eventX, eventY))
            return Clutter.EVENT_PROPAGATE;

        const type = this._settingsController.getAnimationType();
        if (!type || this._animator.isDragging()) {
            this._animator.resetAnimations();
            return Clutter.EVENT_PROPAGATE;
        }

        if (type === APP_ICON_HOVER_ANIMATION.SIMPLE)
            return Clutter.EVENT_PROPAGATE;

        if (this._animator.isAnimationBlocked())
            return Clutter.EVENT_PROPAGATE;

        if (type === APP_ICON_HOVER_ANIMATION.MAGNIFY) {
            this._requestMagnifyUpdate();
            return Clutter.EVENT_PROPAGATE;
        }

        this._trackPointer(eventX, eventY);
        return Clutter.EVENT_PROPAGATE;
    }

    _onPointerPositionInvalidated() {
        if (!this._animator.isMagnifyActive())
            return;

        const [pointerX, pointerY] = global.get_pointer();
        if (this._lockedPointer(pointerX, pointerY))
            return;

        if (pointerX === this._lastPointerX && pointerY === this._lastPointerY)
            return;

        this._lastPointerX = pointerX;
        this._lastPointerY = pointerY;
        if (this._animator.isAnimationBlocked())
            return;

        this._requestMagnifyUpdate();
    }

    _onLeaveEvent(actor) {
        const [stageX, stageY] = global.get_pointer();
        if (this._lockedPointer(stageX, stageY))
            return Clutter.EVENT_PROPAGATE;

        const [success, x, y] = actor.transform_stage_point(stageX, stageY);
        const bounds = actor.get_allocation_box();
        bounds.set_origin(0, 0);
        if (success && !bounds.contains(x, y)) {
            if (this._animator.isMagnifyActive())
                this._onPointerPositionInvalidated();
            else
                this._animator.dropAnimations();
        }

        return Clutter.EVENT_PROPAGATE;
    }

    _updateCloneGeometry(item = null) {
        this._geometry.invalidate();
        if (this._settingsController.getAnimationType() === APP_ICON_HOVER_ANIMATION.MAGNIFY) {
            this._cloneGeometryDirty = true;
            if (this._animator.isMagnifyActive() || this._cloneController.hasClones() ||
                this._cloneController.hasAttentionClones())
                this._startMagnifyFrames();
            return;
        }
        this._cloneController.updateGeometry(item);
        this._queueMagnifyUpdate();
    }
}
