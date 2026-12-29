// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';

import * as Dash from 'resource:///org/gnome/shell/ui/dash.js';

import {REFLOW_ANIMATION_TIME} from './reflowAnimation.js';

export const TaskbarItemContainer = GObject.registerClass(
class TaskbarItemContainer extends Dash.DashItemContainer {
    constructor() {
        super();
        this._preserveNaturalWidth = false;
        this._snapChildAllocation = false;
        this._vertical = false;
        this._positionAnimationStart = null;
        this._taskbarWindow = null;
        this._declareTaskbarState();
        this.x_expand = false;
        this.y_expand = false;
    }

    // Every field the taskbar keeps on an application, folder or Show
    // desktop item, grouped by the module that writes it. They live and go
    // with the item; nothing else may add a _taskbar field to it
    // (tests/shell/taskbar.sh checks the items against this list).
    _declareTaskbarState() {
        // taskbarAppItemFactory.js: what the item shows and its actors.
        this._taskbarApp = undefined;
        this._taskbarIsLauncher = undefined;
        this._taskbarIsCombinedApp = undefined;
        this._taskbarButton = undefined;
        this._taskbarButtonContent = undefined;
        this._taskbarIcon = undefined;
        this._taskbarIconContainer = undefined;
        this._taskbarIconClickTarget = undefined;
        this._taskbarLabel = undefined;
        this._taskbarSlot = undefined;
        this._taskbarTopSpacer = undefined;
        this._taskbarBottomSpacer = undefined;
        this._taskbarVisual = undefined;
        this._taskbarNotificationBadge = undefined;
        this._taskbarNotificationBadgeLabel = undefined;
        this._taskbarNotificationBadgeBin = undefined;
        this._taskbarProgressBar = undefined;
        this._taskbarProgressBarTrack = undefined;
        this._taskbarProgressBarFill = undefined;
        this._taskbarHighlightHost = undefined;
        this._taskbarHighlightMirror = undefined;
        this._taskbarHighlight = undefined;
        this._taskbarHighlightLayers = undefined;
        this._taskbarHighlightBlur = undefined;
        this._taskbarHighlightTexture = undefined;
        this._taskbarHighlightBorder = undefined;
        this._taskbarAttentionMark = undefined;
        this._taskbarAttentionHost = undefined;
        this._taskbarAttentionMotion = undefined;
        this._taskbarAttentionBorder = undefined;
        this._taskbarIndicator = undefined;
        this._taskbarIndicatorHost = undefined;
        this._taskbarIndicatorMotion = undefined;
        // taskbarShowDesktopController.js: the Show desktop item.
        this._taskbarIsShowDesktop = undefined;
        // taskbarController.js: pinning, folder, running and focus state.
        this._taskbarIsPinnedPrimary = undefined;
        this._taskbarPinnedToRunningGap = undefined;
        this._taskbarTrailingSpacing = undefined;
        this._taskbarAppFolderId = undefined;
        this._taskbarHighlightSettings = undefined;
        this._taskbarFocused = undefined;
        this._taskbarRunning = undefined;
        this._taskbarWindowCount = undefined;
        this._taskbarIconStyleRunning = undefined;
        this._taskbarStateKey = undefined;
        // taskbarAppearanceController.js: the applied sizes and looks.
        this._taskbarMetricsKey = undefined;
        this._taskbarAppliedIconSize = undefined;
        this._taskbarHighlightRenderScale = undefined;
        this._taskbarHighlightTheme = undefined;
        this._taskbarStateEffects = undefined;
        this._taskbarStateTextCss = undefined;
        this._taskbarAttentionShown = undefined;
        this._taskbarAttentionStyled = undefined;
        this._taskbarAttentionTextCss = undefined;
        // taskbarWindowAttention.js
        this._taskbarAttentionHalo = undefined;
        this._taskbarSparkHost = undefined;
        // taskbarOverlayController.js
        this._taskbarProgress = undefined;
        // taskbarDragController.js
        this._taskbarDraggable = undefined;
        // taskbarAppFolderPopupController.js: a member of an open folder
        // popup, and the hooks the popup gives the taskbar for it.
        this._taskbarFolderLabel = undefined;
        this._taskbarFolderCellPressed = undefined;
        this._taskbarHighlightSuppressed = undefined;
        this._taskbarFolderOpen = undefined;
        this._taskbarHoverHighlightHidden = undefined;
        this._taskbarFocusHighlightHidden = undefined;
        this._taskbarAppFolderPopupActor = undefined;
        this._taskbarAppFolderBadgeOverlay = undefined;
        this._taskbarAppFolderAttachCopy = undefined;
        this._taskbarAppFolderIconRect = undefined;
        this._taskbarAppFolderTopSource = undefined;
        this._taskbarAppFolderTooltipRect = undefined;
        this._taskbarAppFolderReleaseHover = undefined;
        this._taskbarAppFolderCopyInput = undefined;
    }

    bindWindow(window, onTitleChanged) {
        this._taskbarWindow?.disconnectObject(this);
        this._taskbarWindow = window;
        window?.connectObject('notify::title', onTitleChanged, this);
    }

    destroy() {
        this._taskbarWindow?.disconnectObject(this);
        this._taskbarWindow = null;
        super.destroy();
    }

    preparePositionAnimation() {
        if (!this.has_allocation())
            return;

        const [x, y] = this.get_transformed_position();
        this._positionAnimationStart = {x, y};
    }

    setVertical(vertical) {
        if (vertical === this._vertical)
            return;
        this._vertical = vertical;
        this.queue_relayout();
    }

    setSnapChildAllocation(snap) {
        if (snap === this._snapChildAllocation)
            return;

        this._snapChildAllocation = snap;
        this.queue_relayout();
    }

    setPreserveNaturalWidth(preserve) {
        if (preserve === this._preserveNaturalWidth)
            return;

        this._preserveNaturalWidth = preserve;
        this.queue_relayout();
    }

    vfunc_get_preferred_width(forHeight) {
        const [minimumWidth, naturalWidth] =
            super.vfunc_get_preferred_width(forHeight);
        return [
            this._preserveNaturalWidth ? naturalWidth : minimumWidth,
            naturalWidth,
        ];
    }

    vfunc_get_preferred_height(forWidth) {
        const [minimumHeight, naturalHeight] =
            super.vfunc_get_preferred_height(forWidth);
        return [
            this._vertical && this._preserveNaturalWidth
                ? naturalHeight
                : minimumHeight,
            naturalHeight,
        ];
    }

    vfunc_allocate(box) {
        if (this.child === null)
            return;

        this.set_allocation(box);

        const availableWidth = box.x2 - box.x1;
        const availableHeight = box.y2 - box.y1;
        const [, , naturalWidth, naturalHeight] =
            this.child.get_preferred_size();
        const [childScaleX, childScaleY] = this.child.get_scale();
        const scaled = this.scale_x !== 1 || this.scale_y !== 1;
        const childWidth = scaled
            ? naturalWidth * childScaleX
            : Math.min(naturalWidth * childScaleX, availableWidth);
        const childHeight = scaled
            ? naturalHeight * childScaleY
            : Math.min(naturalHeight * childScaleY, availableHeight);
        const childBox = new Clutter.ActorBox();
        const childX = (availableWidth - childWidth) / 2;
        const childY = (availableHeight - childHeight) / 2;
        const snap = this._snapChildAllocation && !scaled;
        childBox.x1 = snap ? Math.floor(childX) : childX;
        childBox.y1 = snap ? Math.round(childY) : childY;
        childBox.x2 = childBox.x1 + childWidth;
        childBox.y2 = childBox.y1 + childHeight;
        this.child.allocate(childBox);

        if (!this._positionAnimationStart)
            return;

        const start = this._positionAnimationStart;
        this._positionAnimationStart = null;
        this.remove_transition('translation-x');
        this.remove_transition('translation-y');
        this.translation_x = 0;
        this.translation_y = 0;
        const [targetX, targetY] = this.get_transformed_position();
        const translationX = start.x - targetX;
        const translationY = start.y - targetY;
        if (translationX === 0 && translationY === 0)
            return;

        this.translation_x = translationX;
        this.translation_y = translationY;
        this.ease({
            translation_x: 0,
            translation_y: 0,
            duration: REFLOW_ANIMATION_TIME,
            mode: Clutter.AnimationMode.EASE_OUT_CUBIC,
        });
    }
});
