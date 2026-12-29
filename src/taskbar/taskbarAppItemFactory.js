// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import St from 'gi://St';

import {HighlightBlur} from '../panel/highlightBlur.js';
import {highlightTheme} from '../shared/highlightSettings.js';
import {NOTIFICATION_BADGE_SETTINGS} from '../shared/iconOverlaySettings.js';
import {AttentionBorder, AttentionMark} from './attentionBorder.js';
import {NotificationBadge} from './notificationBadge.js';
import {RunningIndicator} from './runningIndicator.js';
import {NO_ATTENTION_BLUR} from './taskbarIconStyles.js';
import {TaskbarItemContainer} from './taskbarItemContainer.js';
import {taskbarLabelText} from './taskbarItemWindows.js';
import {dispatchItemButtonPress} from '../inputUtils.js';

function createFixedHost(width, height) {
    return new St.Widget({
        layout_manager: new Clutter.FixedLayout(),
        x_align: Clutter.ActorAlign.CENTER,
        y_align: Clutter.ActorAlign.FILL,
        y_expand: true,
        width,
        height,
        clip_to_allocation: false,
    });
}

export class TaskbarAppItemFactory {
    constructor({
        activateItem,
        hoverCloneItem,
        getButtonContentHeight,
        getButtonWidth,
        getHighlightHeight,
        getHighlightInset,
        getHighlightY,
        getIconSize,
        getLabelWidth,
        getPanelHeight,
        getPreserveItemWidths,
        getSlotWidth,
        handleHover,
        handleMiddleClick,
        handleModifierClick,
        handlePrimaryPress,
        handleSecondaryClick,
        makeDraggable,
        popupMenu,
        queueIconGeometryUpdate,
        settings,
        showAppLabels,
        syncHighlight,
        syncItemLabel,
        syncLauncherIconPosition,
        syncThemeColors,
        updateItemGeometry,
    }) {
        this._activateItem = activateItem;
        this._hoverCloneItem = hoverCloneItem;
        this._activationSources = new Set();
        this._getButtonContentHeight = getButtonContentHeight;
        this._getButtonWidth = getButtonWidth;
        this._getHighlightHeight = getHighlightHeight;
        this._getHighlightInset = getHighlightInset;
        this._getHighlightY = getHighlightY;
        this._getIconSize = getIconSize;
        this._getLabelWidth = getLabelWidth;
        this._getPanelHeight = getPanelHeight;
        this._getPreserveItemWidths = getPreserveItemWidths;
        this._getSlotWidth = getSlotWidth;
        this._handleHover = handleHover;
        this._handleMiddleClick = handleMiddleClick;
        this._handleModifierClick = handleModifierClick;
        this._handlePrimaryPress = handlePrimaryPress;
        this._handleSecondaryClick = handleSecondaryClick;
        this._makeDraggable = makeDraggable;
        this._popupMenu = popupMenu;
        this._queueIconGeometryUpdate = queueIconGeometryUpdate;
        this._settings = settings;
        this._showAppLabels = showAppLabels;
        this._syncHighlight = syncHighlight;
        this._syncItemLabel = syncItemLabel;
        this._syncLauncherIconPosition = syncLauncherIconPosition;
        this._syncThemeColors = syncThemeColors;
        this._updateItemGeometry = updateItemGeometry;
    }

    create(
        app,
        window = null,
        isLauncher = false,
        isCombined = false,
        isPinnedPrimary = false,
        highlightSettings = this._settings
    ) {
        const highlightWidth = this._getButtonWidth(window, isCombined);
        const slotWidth = this._getSlotWidth(window, isLauncher, isCombined);
        const highlightHeight = this._getHighlightHeight();
        const highlightInset = this._getHighlightInset();
        const highlightY = this._getHighlightY();
        const panelHeight = this._getPanelHeight();
        const item = new TaskbarItemContainer();
        item.setPreserveNaturalWidth(this._getPreserveItemWidths());
        item.setSnapChildAllocation(true);
        item.add_style_class_name('simple-taskbar-app-item');
        item.reactive = true;
        item.track_hover = true;
        item.y_align = Clutter.ActorAlign.FILL;
        item.connect('notify::allocation', () => {
            this._queueIconGeometryUpdate();
        });
        const slot = new St.Widget({
            layout_manager: new Clutter.BinLayout(),
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.FILL,
            y_expand: true,
            width: slotWidth,
            height: panelHeight,
            clip_to_allocation: false,
        });
        const visual = new St.Widget({
            layout_manager: new Clutter.BinLayout(),
            x_align: Clutter.ActorAlign.CENTER,
            x_expand: false,
            y_align: Clutter.ActorAlign.FILL,
            y_expand: true,
            width: highlightWidth,
            height: panelHeight,
            clip_to_allocation: false,
        });
        visual.set_pivot_point(0.5, 0.5);
        const {
            highlightHost, highlightLayer, highlightBorder, highlightTexture, attentionMark,
            attentionBorder, attentionHost, attentionMotion, highlightBlur,
        } = this._buildHighlightLayers(highlightWidth, highlightHeight, highlightInset, highlightY,
            panelHeight, highlightSettings);
        const layout = new St.Widget({
            layout_manager: new Clutter.BoxLayout({
                orientation: Clutter.Orientation.VERTICAL,
            }),
            x_align: Clutter.ActorAlign.FILL,
            x_expand: true,
            y_align: Clutter.ActorAlign.FILL,
            y_expand: true,
        });
        const topSpacer = new St.Widget();
        const bottomSpacer = new St.Widget();
        const content = new St.Widget({
            style_class: 'simple-taskbar-app-content',
            layout_manager: new Clutter.BinLayout(),
            x_align: Clutter.ActorAlign.FILL,
            y_align: Clutter.ActorAlign.FILL,
            x_expand: true,
            y_expand: true,
        });
        const icon = app.create_icon_texture(this._getIconSize());
        icon.x_align = Clutter.ActorAlign.CENTER;
        icon.y_align = Clutter.ActorAlign.CENTER;
        const iconContainer = new St.Widget({
            layout_manager: new Clutter.BinLayout(),
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
            width: this._getIconSize(),
            height: this._getIconSize(),
        });
        const iconClickTarget = new St.Widget({
            layout_manager: new Clutter.BinLayout(),
            x_align: Clutter.ActorAlign.FILL,
            y_align: Clutter.ActorAlign.FILL,
            x_expand: true,
            y_expand: true,
        });
        // The popup copy hides this face independently of the hover clone,
        // which may itself use the icon container as its source.
        const iconFace = new St.Bin({child: iconClickTarget, x_expand: true, y_expand: true});
        iconContainer.add_child(iconFace);
        iconClickTarget.add_child(icon);
        const notificationBadgeLabel = new St.Label({
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
        });
        const notificationBadge = new NotificationBadge({
            style_class: 'simple-taskbar-notification-badge',
            child: notificationBadgeLabel,
            visible: false,
        });
        const notificationBadgeBin = new St.Widget({
            layout_manager: new Clutter.BinLayout(),
        });
        notificationBadgeBin.add_child(notificationBadge);
        const notificationBadgeHost = new St.Widget({
            layout_manager: new Clutter.FixedLayout(),
            x_expand: true,
            y_expand: true,
        });
        notificationBadgeHost.add_child(notificationBadgeBin);
        iconClickTarget.add_child(notificationBadgeHost);
        new HighlightBlur({
            settings: this._settings,
            targets: [notificationBadge],
            keys: {
                enabled: NOTIFICATION_BADGE_SETTINGS.blurEnabled,
                radius: NOTIFICATION_BADGE_SETTINGS.blurRadius,
            },
            fillKeys: NOTIFICATION_BADGE_SETTINGS,
        }).enable();
        const progressBarFill = new St.Widget({
            style_class: 'simple-taskbar-progress-bar-fill',
            x_align: Clutter.ActorAlign.START,
            // BinLayout aligns only a child that expands, and centers the others.
            x_expand: true,
            y_align: Clutter.ActorAlign.FILL,
        });
        const progressBarTrack = new St.Widget({
            style_class: 'simple-taskbar-progress-bar-track',
            layout_manager: new Clutter.BinLayout(),
        });
        progressBarTrack.set_pivot_point(0, 0);
        progressBarTrack.add_child(progressBarFill);
        const progressBar = new St.Widget({
            layout_manager: new Clutter.FixedLayout(),
            x_expand: true,
            y_expand: true,
            visible: false,
        });
        progressBar.add_child(progressBarTrack);
        iconClickTarget.add_child(progressBar);
        // A badge at the bottom of the icon stays readable over the bar.
        iconClickTarget.set_child_above_sibling(notificationBadgeHost, progressBar);
        const buttonContent = new St.BoxLayout({
            style_class: 'simple-taskbar-app-button-content',
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
            height: this._getButtonContentHeight(),
        });
        buttonContent.add_child(iconContainer);
        const label = new St.Label({
            style_class: 'simple-taskbar-app-label',
            text: taskbarLabelText(window, app),
            width: this._getLabelWidth(window, isCombined),
            y_align: Clutter.ActorAlign.CENTER,
            visible: (Boolean(window) || isCombined) && this._showAppLabels(),
        });
        label.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        buttonContent.add_child(label);
        content.add_child(buttonContent);

        const button = new St.Button({
            style_class: 'simple-taskbar-app-button',
            reactive: true,
            can_focus: true,
            track_hover: true,
            x_align: Clutter.ActorAlign.FILL,
            x_expand: true,
            y_align: Clutter.ActorAlign.FILL,
            y_expand: true,
            width: highlightWidth,
            accessible_name: app.get_name(),
            child: layout,
        });
        const indicatorHost = createFixedHost(highlightWidth, panelHeight);
        const indicator = new RunningIndicator(
            'simple-taskbar-running-indicator',
            highlightLayer
        );
        // The running indicators move with the icon through this actor while
        // the attention animation plays.
        const indicatorMotion = new St.Widget({
            layout_manager: new Clutter.FixedLayout(),
            reactive: false,
            clip_to_allocation: false,
        });
        indicatorMotion.add_constraint(new Clutter.BindConstraint({
            source: indicatorHost,
            coordinate: Clutter.BindCoordinate.SIZE,
        }));
        // The mirror of the highlight layer moves here rather than with the mark, because
        // a hover animation carries the mark with the icon but leaves the highlight layer
        // in its slot.
        const highlightMirror = new Clutter.Clone({
            source: highlightHost,
            reactive: false,
            visible: false,
        });
        indicatorMotion.add_child(highlightMirror);
        indicatorMotion.add_child(indicator);
        indicatorHost.add_child(indicatorMotion);
        layout.add_child(topSpacer);
        layout.add_child(content);
        layout.add_child(bottomSpacer);
        visual.add_child(highlightHost);
        // Beside the highlight host, so that the highlight layer can be hidden while the
        // mark that replaces it moves with the icon.
        visual.add_child(attentionHost);
        visual.add_child(indicatorHost);
        slot.add_child(visual);
        slot.add_child(button);
        item.setChild(slot);

        Object.assign(item, {
            _taskbarApp: app,
            _taskbarIsLauncher: isLauncher,
            _taskbarIsCombinedApp: isCombined,
            _taskbarIsPinnedPrimary: isPinnedPrimary,
            _taskbarPinnedToRunningGap: false,
            _taskbarTrailingSpacing: false,
            _taskbarButton: button,
            _taskbarButtonContent: buttonContent,
            _taskbarIcon: icon,
            _taskbarIconContainer: iconContainer,
            _taskbarIconFace: iconFace,
            _taskbarIconClickTarget: iconClickTarget,
            _taskbarNotificationBadge: notificationBadge,
            _taskbarNotificationBadgeLabel: notificationBadgeLabel,
            _taskbarNotificationBadgeBin: notificationBadgeBin,
            _taskbarProgressBar: progressBar,
            _taskbarProgressBarTrack: progressBarTrack,
            _taskbarProgressBarFill: progressBarFill,
            _taskbarProgress: 0,
            _taskbarLabel: label,
            _taskbarSlot: slot,
            _taskbarTopSpacer: topSpacer,
            _taskbarBottomSpacer: bottomSpacer,
            _taskbarVisual: visual,
            _taskbarHighlightHost: highlightHost,
            _taskbarHighlightMirror: highlightMirror,
            _taskbarHighlightRenderScale: 1,
            _taskbarHighlightTheme: null,
            _taskbarHighlight: highlightLayer,
            _taskbarHighlightLayers: [highlightLayer],
            _taskbarHighlightBlur: highlightBlur,
            _taskbarHighlightTexture: highlightTexture,
            _taskbarHighlightBorder: highlightBorder,
            _taskbarAttentionMark: attentionMark,
            _taskbarAttentionHost: attentionHost,
            _taskbarAttentionMotion: attentionMotion,
            _taskbarAttentionBorder: attentionBorder,
            _taskbarIndicatorMotion: indicatorMotion,
            _taskbarIndicator: indicator,
            _taskbarIndicatorHost: indicatorHost,
            _taskbarFocused: false,
            _taskbarRunning: false,
            _taskbarWindowCount: 0,
        });
        this.bindWindow(item, window);
        this._syncLauncherIconPosition(item);

        this._connectItemSignals(item);
        this._makeDraggable(item, button, icon, app);
        this._connectButtonSignals(item, button);
        return item;
    }

    _buildHighlightLayers(highlightWidth, highlightHeight, highlightInset, highlightY, panelHeight, highlightSettings) {
        const highlightContentWidth = highlightWidth - highlightInset * 2;
        const highlightContentHeight = highlightHeight - highlightInset * 2;
        const highlightHost = createFixedHost(highlightWidth, panelHeight);
        const highlightLayer = new St.Widget({
            style_class: 'simple-taskbar-app-glass',
            x: highlightInset,
            y: highlightY + highlightInset,
            width: highlightContentWidth,
            height: highlightContentHeight,
        });
        highlightLayer.set_pivot_point(0, 0);
        const highlightBorder = new St.Widget({
            style_class: 'simple-taskbar-app-glass-border',
            x: 0,
            y: highlightY,
            width: highlightWidth,
            height: highlightHeight,
        });
        highlightBorder.set_pivot_point(0, 0);
        const highlightTexture = new St.Widget({
            style_class: 'simple-taskbar-app-glass-texture',
            x: highlightInset,
            y: highlightY + highlightInset,
            width: highlightContentWidth,
            height: highlightContentHeight,
        });
        highlightTexture.set_pivot_point(0, 0);
        highlightTexture.set_style(
            `background-size: ${highlightContentWidth}px ${highlightContentHeight}px;`
        );
        highlightHost.add_child(highlightLayer);
        highlightHost.add_child(highlightTexture);
        highlightHost.add_child(highlightBorder);
        const attentionMark = new AttentionMark({
            style_class: 'simple-taskbar-attention-mark',
            visible: false,
            reactive: false,
        });
        attentionMark.set_pivot_point(0, 0);
        const attentionBorder = new AttentionBorder({
            style_class: 'simple-taskbar-attention-border',
            visible: false,
            reactive: false,
        });
        attentionBorder.set_pivot_point(0, 0);
        // A clone paints the opacity of its source itself, so the mark is
        // mirrored through this holder to keep its own opacity.
        const attentionHost = createFixedHost(highlightWidth, panelHeight);
        attentionHost.reactive = false;
        // The mark moves with the icon through this actor, which the attention
        // animation transforms about the center of the icon. It is styled as
        // a hovered item so that the mark can borrow the hover highlight.
        const attentionMotion = new St.Widget({
            style_class: 'simple-taskbar-app-item simple-taskbar-attention-scope',
            layout_manager: new Clutter.FixedLayout(),
            reactive: false,
            clip_to_allocation: false,
        });
        attentionMotion.add_constraint(new Clutter.BindConstraint({
            source: highlightHost,
            coordinate: Clutter.BindCoordinate.SIZE,
        }));
        attentionMotion.add_style_pseudo_class('hover');
        attentionMotion.add_child(attentionMark);
        attentionMotion.add_child(attentionBorder);
        attentionHost.add_child(attentionMotion);
        const highlightBlur = new HighlightBlur({
            settings: highlightSettings,
            targets: [highlightLayer, attentionMark],
        });
        highlightBlur.setTargetOverride(attentionMark, NO_ATTENTION_BLUR);
        highlightBlur.enable();
        return {
            highlightHost, highlightLayer, highlightBorder, highlightTexture, attentionMark,
            attentionBorder, attentionHost, attentionMotion, highlightBlur,
        };
    }

    _connectItemSignals(item) {
        item.connect('notify::hover', () => {
            this._handleHover(item, item.hover);
            this._syncHighlight(item);
        });
        item.connect('notify::pseudo-class', () => {
            this._syncHighlight(item);
        });
        // A panel theme switch or a move into a folder popup changes the
        // values of the custom colors.
        item.connect('style-changed', () => {
            if (item._taskbarHighlightTheme !== highlightTheme(item)) {
                this._syncHighlight(item);
                this._syncThemeColors(item);
            }
        });
    }

    _connectButtonSignals(item, button) {
        button.connectObject('clicked', () => {
            this._activateItem(item);
        }, item);
        // The magnified clone of the icon can come up under the pointer
        // between the press on the button and the release. The release still
        // goes to the button, which takes it for one outside itself, so the
        // click is finished here, once the button let go of it.
        let primaryPressed = false;
        button.connectObject('button-press-event', (_actor, event) => {
            primaryPressed = event.get_button() === Clutter.BUTTON_PRIMARY;
            return Clutter.EVENT_PROPAGATE;
        }, item);
        button.connectObject('button-release-event', (_actor, event) => {
            const pressed = primaryPressed;
            primaryPressed = false;
            const target = global.stage.get_event_actor(event);
            if (pressed && event.get_button() === Clutter.BUTTON_PRIMARY &&
                target && this._hoverCloneItem?.(target) === item && !button.contains(target)) {
                this._queueActivation(item);
            }
            return Clutter.EVENT_PROPAGATE;
        }, item);
        button.connectObject('notify::pressed', () => {
            this._syncHighlight(item);
        }, item);
        for (const signal of ['key-focus-in', 'key-focus-out'])
            button.connectObject(signal, () => this._syncHighlight(item), item);
        button.connectObject('button-press-event', (_actor, event) =>
            dispatchItemButtonPress(event, {
                modifierClick: actionKey => this._handleModifierClick(item, actionKey),
                middleClick: shifted => this._handleMiddleClick(item, shifted),
                secondaryClick: () => this._handleSecondaryClick(item, button),
                primaryPress: event => this._handlePrimaryPress(item, event),
            }), item);
        // The folder menu toggles itself on Enter and Space before the button
        // can emit its click, so the key is handled here first.
        button.connectObject('captured-event', (_actor, event) => {
            if (event.type() !== Clutter.EventType.KEY_PRESS ||
                !item._taskbarApp._simpleTaskbarAppFolder)
                return Clutter.EVENT_PROPAGATE;

            const symbol = event.get_key_symbol();
            if (symbol !== Clutter.KEY_Return &&
                symbol !== Clutter.KEY_KP_Enter &&
                symbol !== Clutter.KEY_space)
                return Clutter.EVENT_PROPAGATE;

            this._activateItem(item);
            return Clutter.EVENT_STOP;
        }, item);
        button.connectObject('popup-menu', () => {
            this._popupMenu(item, button);
            return Clutter.EVENT_STOP;
        }, item);
    }

    _queueActivation(item) {
        const id = GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
            this._activationSources.delete(id);
            if (item.get_stage())
                this._activateItem(item);
            return GLib.SOURCE_REMOVE;
        });
        this._activationSources.add(id);
    }

    bindWindow(item, window) {
        item.bindWindow(window, () => {
            this._syncItemLabel(item);
            this._updateItemGeometry(item);
        });
    }

    sync(item) {
        const app = item._taskbarApp;
        if (!app._simpleTaskbarMinimizedWindow)
            item._taskbarIcon.gicon = app.icon;
        item._taskbarLabel.text = app.get_name();
        item._taskbarButton.accessible_name = app.get_name();
    }

    destroy() {
        for (const id of this._activationSources)
            GLib.Source.remove(id);
        this._activationSources.clear();

        this._syncLauncherIconPosition = null;
        this._updateItemGeometry = null;
        this._syncThemeColors = null;
        this._syncItemLabel = null;
        this._showAppLabels = null;
        this._queueIconGeometryUpdate = null;
        this._settings = null;
        this._popupMenu = null;
        this._makeDraggable = null;
        this._syncHighlight = null;
        this._handleModifierClick = null;
        this._handlePrimaryPress = null;
        this._handleSecondaryClick = null;
        this._handleMiddleClick = null;
        this._handleHover = null;
        this._getSlotWidth = null;
        this._getPreserveItemWidths = null;
        this._getPanelHeight = null;
        this._getLabelWidth = null;
        this._getIconSize = null;
        this._getHighlightY = null;
        this._getHighlightInset = null;
        this._getHighlightHeight = null;
        this._getButtonWidth = null;
        this._getButtonContentHeight = null;
        this._activateItem = null;
        this._hoverCloneItem = null;
    }
}
