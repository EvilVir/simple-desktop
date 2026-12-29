// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {APP_BUTTON_RADIUS_KEY, FOLDER_ITEM_RADIUS_KEY, radiusKeysOf} from '../shared/cornerRadius.js';
import {APP_BUTTON_PADDING_KEY, paddingKeysOf} from '../shared/stylePadding.js';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';

import {panelApplicationsEnabled} from '../shared/panelApplicationVisibility.js';
import {taskbarAppLabelsVisible} from '../shared/panelSizing.js';
import {
    APPLICATION_CLICK_ANIMATION,
    WINDOW_MINIMIZE_EFFECT,
} from '../shared/applicationAnimations.js';

import {TaskbarAppFolderModel} from './taskbarAppFolderModel.js';
import {
    TaskbarAppFolderPopupController,
} from './taskbarAppFolderPopupController.js';
import {TaskbarDragController} from './taskbarDragController.js';
import {TaskbarAppItemFactory} from './taskbarAppItemFactory.js';
import {TaskbarAppearanceController} from './taskbarAppearanceController.js';
import {TaskbarEntryModel} from './taskbarEntryModel.js';
import {
    combinedAppsForLength,
    iconSizeForTaskbarLength,
    sameCombinedApps,
    taskbarEntriesLength,
} from './taskbarLengthModel.js';
import {TaskbarOverlayController} from './taskbarOverlayController.js';
import {TaskbarWindowAttentionController} from './taskbarWindowAttention.js';
import {
    TaskbarItemInteractionController,
} from './taskbarItemInteractionController.js';
import {
    animatePinnedLaunch,
    animateTaskbarItemOutAndDestroy,
    placeTaskbarItemAtIndex,
} from './taskbarItemLifecycle.js';
import {
    taskbarFocusWindow,
    windowsForTaskbarItem,
} from './taskbarItemWindows.js';
import {
    TaskbarShowDesktopController,
} from './taskbarShowDesktopController.js';
import {
    TaskbarIconGeometryController,
    iconScreenGeometry,
} from './taskbarIconGeometryController.js';
import {
    TaskbarIconHoverAnimationController,
} from './taskbarIconHoverAnimationController.js';
import {
    LocationsController,
} from '../locations/locationsController.js';
import {
    animateTaskbarIconClick,
    taskbarIconClickDuration,
} from './taskbarClickAnimation.js';
import {
    MAX_RUNNING_INDICATORS,
    RUNNING_INDICATOR_RESERVE_SETTING_KEYS,
} from '../shared/runningIndicatorSettings.js';
import {
    APP_HIGHLIGHT_SETTINGS,
    HIGHLIGHT_LENGTH_SETTING_KEYS,
    HIGHLIGHT_SIZE_SETTING_KEYS,
    HIGHLIGHT_THEME,
    TASKBAR_HIGHLIGHT_SETTING_KEYS,
    highlightTheme,
} from '../shared/highlightSettings.js';
import {
    TaskbarPinnedSeparator,
    groupSeparatorExtent,
} from './taskbarSeparator.js';
import {panelIsVertical} from '../shared/panelPositionUtils.js';
import {dispatchItemButtonPress} from '../inputUtils.js';
import {connectChangesOnce} from '../shared/settingsUtils.js';
import {setStylePseudoClass} from '../shared/styleUtils.js';
import {withThemedSiblings} from '../shared/themedKeys.js';
import {HighlightScopeSettings} from '../shared/highlightScopeSettings.js';
import {HIGHLIGHT_STYLE_SCOPES} from '../shared/highlightStyleScopes.js';
import {TaskbarDragHoverActivator} from './taskbarDragHoverActivator.js';
import {TaskbarIconNormalization} from './taskbarIconNormalization.js';
import {connectElementStyles} from '../shared/elementStyle.js';
import {INDICATOR_OPACITY_KEYS, INDICATOR_SOURCE_KEYS} from '../shared/stylePlaces.js';
import {ICON_STYLE_PLACES, iconStylePlace} from './taskbarIconStyles.js';
import {REFLOW_ANIMATION_TIME} from './reflowAnimation.js';

const STARTUP_SETTLE_DELAY = 750;
const MINIMIZED_PREVIEW_RESTORE_EXIT_TIME = 360;
const APP_LABEL_WIDTH = 160;

export class TaskbarController {
    constructor({
        settings,
        appSystem,
        tracker,
        favorites,
        overlayModel,
        attentionModel,
        iconSize,
        panelHeight,
        getInterestingWindows,
        onAppClicked,
        onWindowClicked,
        openNewWindow,
        onShowDesktopClicked,
        onShowDesktopModeChanged,
        getPreviewController,
        onRedisplay = () => {},
        getPositionActor,
        getHoverAnimationMonitor,
        getPanelInteractionController,
        getHoverAnimationNeighbours,
        getHoverAnimationEdgeActor = () => null,
        getHoverAnimationStartButton,
        onHoverAnimationReserveChanged,
        onHoverAnimationExtentsChanged = () => {},
        isHoverAnimationBlocked,
        ignoreTaskbarLock = false,
        locationScope = 'taskbar',
        isSecondary,
    }) {
        this._settings = settings;
        this._appSystem = appSystem;
        this._tracker = tracker;
        this._favorites = favorites;
        this._iconSize = iconSize;
        this._panelHeight = panelHeight;
        this._getInterestingWindows = getInterestingWindows;
        this._onAppClicked = onAppClicked;
        this._onWindowClicked = onWindowClicked;
        this._openNewWindow = openNewWindow;
        this._onShowDesktopClicked = onShowDesktopClicked;
        this._onShowDesktopModeChanged = onShowDesktopModeChanged;
        this._onRedisplay = onRedisplay;
        this._getPositionActor = getPositionActor;
        this._getHoverAnimationMonitor = getHoverAnimationMonitor;
        this._getPanelInteractionController = getPanelInteractionController;
        this._getHoverAnimationNeighbours = getHoverAnimationNeighbours;
        this._getHoverAnimationEdgeActor = getHoverAnimationEdgeActor;
        this._getHoverAnimationStartButton = getHoverAnimationStartButton;
        this._onHoverAnimationReserveChanged = onHoverAnimationReserveChanged;
        this._onHoverAnimationExtentsChanged = onHoverAnimationExtentsChanged;
        this._isHoverAnimationBlocked = isHoverAnimationBlocked;
        this._getPreviews = getPreviewController;
        this._ignoreTaskbarLock = ignoreTaskbarLock;
        this._isSecondary = isSecondary;
        this._alignmentActor = null;
        this._appSignals = new Map();
        // The copies above previews whose primary press a click action used,
        // so their release does not activate the item.
        this._consumedCopyPresses = new WeakSet();
        this._appWindows = new Map();
        this._appButtons = new Map();
        this._auxiliaryItems = new Set();
        this._rebuilding = false;
        this._previousPinnedAppIds = new Set();
        this._preserveItemWidths = false;
        this._overflowIconButton = null;
        this._overflowIconItems = new Set();
        this._dragEnabled = null;
        this._suppressMembershipAnimation = false;
        this._activeWorkspace = null;
        this._activeWorkspaceSignalIds = [];
        this._shownInitially = false;
        this._availableWidth = 0;
        this._whenFullCombinedApps = new Set();
        this._startMenuOpen = false;
        this._appLabelWidth = APP_LABEL_WIDTH;
        this._startupSettling = Main.layoutManager._startingUp;
        this._startupSettleId = 0;
        this._createLayout(locationScope);
        this._createEntryModelsAndAppearance();
        this._createOverlays(overlayModel, attentionModel);
        this._createDragControllers();
        this._createItemInteractions();
        this._createItemFactory();
        this._createHoverAnimationController();
    }

    _createLayout(locationScope) {
        this._locationController = new LocationsController({
            settings: this._settings,
            scope: locationScope,
            tracker: this._tracker,
            getInterestingWindows: app => this._getInterestingWindows(app),
            onChanged: () => this._queueRedisplay(),
            onRemoving: (app, onRemoved) => this._removeMinimizedLocation(app, onRemoved),
        });

        this.actor = new St.BoxLayout({
            style_class: 'simple-taskbar-apps',
            orientation: panelIsVertical(this._settings)
                ? Clutter.Orientation.VERTICAL
                : Clutter.Orientation.HORIZONTAL,
            x_align: Clutter.ActorAlign.START,
            y_align: Clutter.ActorAlign.FILL,
            y_expand: true,
            visible: panelApplicationsEnabled(this._settings),
        });
        this.actor._delegate = this;
        this._iconGeometryController = new TaskbarIconGeometryController({
            settings: this._settings,
            taskbarActor: this.actor,
            appButtons: this._appButtons,
            windowsForItem: item => this._windowsForItem(item),
            getIconTarget: item => this._overflowIconItems.has(item)
                ? this._overflowIconButton
                : item._taskbarIcon,
            getMinimizeTarget: window => this._getMinimizePreviewTarget(window),
        });
        this._locationActor = new St.BoxLayout({
            style_class: 'simple-taskbar-locations',
            orientation: panelIsVertical(this._settings)
                ? Clutter.Orientation.VERTICAL
                : Clutter.Orientation.HORIZONTAL,
            x_align: Clutter.ActorAlign.START,
            y_align: Clutter.ActorAlign.FILL,
            y_expand: true,
            visible: !this._settings.get_boolean('default-gnome-panel'),
        });
        this._redisplayWorkId = Main.initializeDeferredWork(
            this.actor,
            () => this.redisplay()
        );
    }

    _createEntryModelsAndAppearance() {
        this._appFolderMemberItems = new Set();
        this._appFolderModel = new TaskbarAppFolderModel({
            settings: this._settings,
            favorites: this._favorites,
            defaultFolderName: _('Folder'),
            getInterestingWindows: app => this._getInterestingWindows(app),
            isLightTheme: () => highlightTheme(this.actor) !== HIGHLIGHT_THEME.DARK,
        });
        this._entryModel = new TaskbarEntryModel({
            settings: this._settings,
            tracker: this._tracker,
            favorites: this._favorites,
            getInterestingWindows: app => this._getInterestingWindows(app),
            getLocationEntries: () => this._locationController.getEntries(),
            isSecondary: this._isSecondary,
            appFolderModel: this._appFolderModel,
        });
        this._appearanceController = new TaskbarAppearanceController({
            settings: this._settings,
            taskbarActor: this.actor,
            getAppItems: () => this._appItems(),
            getAppLabelWidth: () => this._appLabelWidth,
            getInterestingWindows: app => this._getInterestingWindows(app),
            getIconSize: () => this._iconSize,
            getPanelHeight: () => this._panelHeight,
            showAppLabels: () => this._showAppLabels(),
            onHighlightGeometry: item => this._attentionController?.syncGeometry(item),
            onItemIconSizeChanged: item => {
                this._iconHoverAnimationController?.syncIconResolution(item);
                this._overlayController?.syncNotificationBadgeGeometry(item);
                this._overlayController?.syncProgressBarGeometry(item);
            },
            onItemSizeChanged: () => this.queueIconGeometryUpdate(),
        });
        this._pinnedSeparatorController = new TaskbarPinnedSeparator({
            settings: this._settings,
            taskbarActor: this.actor,
            getIconSize: () => this._iconSize,
            getParityOffset: () => this._appearanceController.crossAxisParityOffset(),
            getShowDesktopItem: () => this._showDesktopItem,
        });
    }

    _createOverlays(overlayModel, attentionModel) {
        this._overlayController = new TaskbarOverlayController({
            settings: this._settings,
            overlayModel,
            attentionModel,
            appButtons: this._appButtons,
            getAppFolderMemberItems: () => this._appFolderMemberItems,
            getOrderedApplicationItems: () => this.getOrderedApplicationItems(),
            getBadgeOverlay: item => item._taskbarAppFolderId
                ? item._taskbarAppFolderBadgeOverlay
                : this._iconHoverAnimationController?.getCloneHost(),
            getPreviewBadgeSibling: item => this._getPreviews?.()?.getBadgeSibling(item) ?? null,
            getIconSize: () => this._iconSize,
            appearanceController: this._appearanceController,
        });
        this._attentionController = new TaskbarWindowAttentionController({
            settings: this._settings,
            attentionModel,
            getItems: () => this._appItems(),
            windowsForItem: item => this._windowsForItem(item),
            getIconSize: () => this._iconSize,
            appearanceController: this._appearanceController,
            getOpenFolder: () => this._appFolderPopupController?.openFolderItem ?? null,
            // A member of a folder popup is drawn above the popup box.
            onPlaying: (item, playing, jumping = false) => {
                if (this._appFolderMemberItems?.has(item))
                    this._appFolderPopupController?.setMemberAttention(item, playing, jumping);
                else
                    this._iconHoverAnimationController?.setAttentionPlaying(item, playing);
            },
        });
    }

    _createDragControllers() {
        this._dragHoverActivator = new TaskbarDragHoverActivator({
            taskbarActor: this.actor,
            getInterestingWindows: app => this._getInterestingWindows(app),
        });
        this._dragController = new TaskbarDragController({
            settings: this._settings,
            favorites: this._favorites,
            taskbarActor: this.actor,
            dropTarget: this,
            dragIsEnabled: item => this._dragIsEnabled(item),
            getIconSize: () => this._iconSize,
            getPanelHeight: () => this._panelHeight,
            hidePreviews: () => {
                this._getPreviews().hideTooltip(false);
                this._getPreviews().hide();
            },
            isPersistentPinned: app => this._isPersistentPinned(app),
            queueRedisplay: () => this._queueRedisplay(),
            setSessionOrder: order => this._entryModel.setSessionOrder(order),
            ignoreTaskbarLock: this._ignoreTaskbarLock,
            usePinnedAppLaunchers: () => this._usePinnedAppLaunchers(),
            hidePinned: () => this._entryModel.hidePinned(),
            appFolderModel: this._appFolderModel,
            closeItemMenu: button => this.appMenu(button)?.close(),
        });
        this._showDesktopController = new TaskbarShowDesktopController({
            settings: this._settings,
            taskbarActor: this.actor,
            isSecondary: this._isSecondary,
            cancelDrag: () => this._dragController.cancel(),
            dragIsEnabled: item => this._dragIsEnabled(item),
            finishDrag: item => this._dragController.finish(item),
            getPanelHeight: () => this._panelHeight,
            getPreserveItemWidths: () => this._preserveItemWidths,
            notifyModeChanged: () => this._onShowDesktopModeChanged(),
            queueRedisplay: () => this._queueRedisplay(),
            replaceButton: null,
            startDrag: item => this._dragController.begin(item),
        });
        this._dragController.setShowDesktopController(
            this._showDesktopController
        );
    }

    _createItemInteractions() {
        this._itemInteractionController =
            new TaskbarItemInteractionController({
                settings: this._settings,
                favorites: this._favorites,
                appFolderModel: this._appFolderModel,
                appFoldersEnabled: () => !this._entryModel.hidePinned(),
                animateClick: item => this._animateClick(item),
                animatePinnedLaunch: item => this._animatePinnedLaunch(item),
                closeApp: (app, timestamp) => this.closeApp(app, timestamp),
                closeAppFolderPopup: () => this.closeAppFolderPopup(),
                getInterestingWindows: app => this._getInterestingWindows(app),
                getPreviewController: () => this._getPreviews(),
                isDragging: () => this.isDragging,
                onAppClicked: (item, app, action) =>
                    this._onAppClicked(item, app, action),
                onWindowClicked: window => this._onWindowClicked(window),
                // A bar item keeps its hover animation while its menu is
                // open. The menu of a folder popup member keeps the folder
                // icon as it is, since the popup and the menu are placed
                // against it. Once it closes, a popup opened by hovering
                // closes too while the pointer is away.
                onMenuOpenStateChanged: (isOpen, item) => {
                    if (!item._taskbarAppFolderId) {
                        if (isOpen)
                            this._iconHoverAnimationController.setMenuLock(item);
                        else
                            this._iconHoverAnimationController.clearMenuLock();
                    } else if (!isOpen) {
                        this._appFolderPopupController?.syncHoverCloseAfterMenu();
                    }
                },
                openNewWindow: app => this._openNewWindow(app),
                openAppFolderPopupOnHover: (item, interactionItem) =>
                    this._appFolderPopupController.openOnHover(
                        item,
                        interactionItem
                    ),
                toggleAppFolderPopup: (item, interactionItem) =>
                    this.toggleAppFolderPopup(item, interactionItem),
                windowsForItem: item => this._windowsForItem(item),
                getEnlargedIconRect: item => this.getHoverAnimationEnlargedIconRect(item, true),
            });
        this._appFolderPopupController = new TaskbarAppFolderPopupController({
            settings: this._settings,
            taskbarController: this,
            getPreviewController: () => this._getPreviews(),
        });
    }

    _createItemFactory() {
        this._appItemFactory = new TaskbarAppItemFactory({
            activateItem: item => this.activateItem(item),
            hoverCloneItem: actor => this.hoverCloneItem(actor),
            getButtonContentHeight: () => this._buttonContentHeight(),
            getButtonWidth: (window, isCombined) => this._buttonWidth(
                window,
                this._showAppLabels(),
                this._appLabelWidth,
                isCombined
            ),
            getHighlightHeight: () => this._highlightHeight(),
            getHighlightInset: () => this._highlightInset(),
            getHighlightY: () => this._highlightY(),
            getIconSize: () => this._iconSize,
            getLabelWidth: (window, isCombined) =>
                this._labelWidthForButton(window, isCombined),
            getPanelHeight: () => this._panelHeight,
            getPreserveItemWidths: () => this._preserveItemWidths,
            getSlotWidth: (window, isLauncher, isCombined) =>
                this._itemSlotWidth(
                    window,
                    isLauncher,
                    false,
                    isCombined
                ),
            handleHover: (item, hovering) =>
                this.handleItemHover(item, hovering),
            handleMiddleClick: (item, shifted) =>
                this.handleItemMiddleClick(item, shifted),
            handleModifierClick: (item, actionKey) =>
                this.handleItemModifierClick(item, actionKey),
            handlePrimaryPress: (item, event) =>
                this._itemInteractionController.beginPrimaryPress(item, event),
            handleSecondaryClick: (item, button) =>
                this.handleItemSecondaryClick(item, button),
            makeDraggable: (item, button, icon, app) =>
                this._dragController.makeDraggable(item, button, icon, app),
            popupMenu: (item, button) => this.popupItemMenu(item, button),
            queueIconGeometryUpdate: () => this.queueIconGeometryUpdate(),
            settings: this._settings,
            showAppLabels: () => this._showAppLabels(),
            syncHighlight: item => this._syncHighlight(item),
            syncItemLabel: item => this._syncItemLabel(item),
            syncLauncherIconPosition: item =>
                this._syncLauncherIconPosition(item),
            syncThemeColors: item => {
                this._syncIndicatorColor(item);
                this._overlayController?.syncProgressBarGeometry(item);
                this._attentionController?.syncGeometry(item);
            },
            updateItemGeometry: item => {
                const previousWidth = item._taskbarButton.natural_width;
                this._updateHighlightGeometry(item);
                if (!this._showAppLabels())
                    return;

                if (this._shownInitially && !this._startupSettling && !this._suppressMembershipAnimation &&
                    !this._settings.get_boolean('windows-xp-theme-enabled') &&
                    item._taskbarButton.natural_width !== previousWidth)
                    this._prepareItemPositionAnimations();
                this._queueRedisplay();
            },
        });
    }

    _createHoverAnimationController() {
        // The factor a folder popup member's icon is drawn larger than the
        // bar's (taskbarAppFolderPopupController.js:_scaleMemberIcon).
        this._memberIconScales = new WeakMap();
        this._iconNormalization = new TaskbarIconNormalization({
            settings: this._settings,
            onScaleChanged: item => this._iconHoverAnimationController?.syncIconResolution(item),
        });
        this._iconHoverAnimationController =
            new TaskbarIconHoverAnimationController({
                settings: this._settings,
                taskbarActor: this.actor,
                getLocationActor: () => this._locationActor,
                getStartButton: () => this._getHoverAnimationStartButton(),
                dragController: this._dragController,
                getIconSize: () => this._iconSize,
                getItemIconSize: item => this._appearanceController.itemIconSize(item),
                getRasterScale: (item, iconSize) => (this._memberIconScales.get(item) ?? 1) *
                    this._iconNormalization.contentScale(item, iconSize),
                getPanelThickness: () => this._panelHeight,
                getVertical: () => panelIsVertical(this._settings),
                isDragging: () => this.isDragging,
                isBlocked: () => this._isHoverAnimationBlocked(),
                getMonitor: () => this._getHoverAnimationMonitor(),
                getPositionActor: () => this._getPositionActor(),
                getNeighbourActors: () =>
                    this._getHoverAnimationNeighbours(),
                getEdgeActor: () => this._getHoverAnimationEdgeActor(),
                raiseOverlays: () => this._getPreviews().raiseOverlays(),
                getOpenPreview: () => this._getPreviews().getOpenPreview(),
                onMagnifyFrame: () => {
                    this._getPreviews().followTooltip();
                    this._getPreviews().syncPreviewPosition();
                },
                onCloneAnimated: () => {
                    this._getPreviews().followTooltip();
                    this._getPreviews().followPreviewPosition();
                },
                onReserveChanged: () => {
                    this._getPreviews().syncTooltipPosition();
                    this._getPreviews().syncPreviewPosition();
                    this._getPreviews().syncPreviewReserve();
                    this._onHoverAnimationReserveChanged();
                },
                onExtentsChanged: (before, after) =>
                    this._onHoverAnimationExtentsChanged(before, after),
                onCloneButtonPress: (item, event) =>
                    this._handleCloneButtonPress(item, event),
                onCloneActivate: item => this.activateItem(item),
                onCloneScroll: (item, event) => this._handleCloneScroll(item, event),
            });
    }

    _handleCloneButtonPress(item, event) {
        return dispatchItemButtonPress(event, {
            modifierClick: actionKey => this.handleItemModifierClick(item, actionKey),
            middleClick: shifted => this.handleItemMiddleClick(item, shifted),
            secondaryClick: () => this.handleItemSecondaryClick(item),
            primaryPress: pressEvent =>
                this._itemInteractionController.beginPrimaryPress(item, pressEvent),
        });
    }

    _handleCloneScroll(item, event) {
        const interaction = this._getPanelInteractionController();
        if (!interaction)
            return Clutter.EVENT_PROPAGATE;

        return interaction.handleTargetedEvent(item, event);
    }

    // Input of a copy of the item's icon that a window preview draws above
    // itself, handled as the item's own.
    handleItemCopyEvent(item, clone, event) {
        switch (event.type()) {
        case Clutter.EventType.BUTTON_PRESS: {
            const result = this._handleCloneButtonPress(item, event);
            if (event.get_button() === Clutter.BUTTON_PRIMARY && result === Clutter.EVENT_STOP)
                this._consumedCopyPresses.add(clone);
            else if (event.get_button() === Clutter.BUTTON_PRIMARY)
                this._consumedCopyPresses.delete(clone);
            return result;
        }
        case Clutter.EventType.BUTTON_RELEASE:
            if (event.get_button() !== Clutter.BUTTON_PRIMARY || this.isDragging)
                return Clutter.EVENT_PROPAGATE;

            if (!this._consumedCopyPresses.has(clone))
                this.activateItem(item);
            this._consumedCopyPresses.delete(clone);
            return Clutter.EVENT_STOP;
        case Clutter.EventType.SCROLL:
            return this._handleCloneScroll(item, event);
        }
        return Clutter.EVENT_PROPAGATE;
    }

    // The item whose hover animation clone actor is, if it is one.
    hoverCloneItem(actor) {
        return this._iconHoverAnimationController?.hoverCloneItem(actor) ?? null;
    }

    getHoverAnimationCloneHost() {
        return this._iconHoverAnimationController?.getCloneHost() ?? null;
    }

    get _showDesktopItem() {
        return this._showDesktopController.item;
    }

    setAlignmentActor(actor) {
        this._alignmentActor = actor;
        this._dragController.setAlignmentActor(actor);
    }

    setShowDesktopButton(button, replaceButton) {
        this._showDesktopController.setButton(button, replaceButton);
    }

    activateShowDesktop() {
        this._onShowDesktopClicked();
    }

    getItems() {
        return [...this._appButtons.values(), ...this._auxiliaryItems];
    }

    getOrderedItems() {
        return [
            ...this.getOrderedApplicationItems(),
            ...this._locationActor.get_children(),
        ];
    }

    getOrderedApplicationItems() {
        const items = new Set(this._appButtons.values());
        if (this._showDesktopItem)
            items.add(this._showDesktopItem);
        return this.actor.get_children().filter(item => items.has(item));
    }

    getLocationActor() {
        return this._locationActor;
    }

    getLocationSpacing() {
        return Math.max(0, this._settings.get_int('locations-spacing')) *
            St.ThemeContext.get_for_stage(global.stage).scale_factor;
    }

    getLocationItems() {
        return this._locationActor.get_children();
    }

    setOverflowIconTarget(button, items) {
        this._overflowIconButton = button;
        this._overflowIconItems = new Set(items);
        this.queueIconGeometryUpdate();
    }

    setPreserveItemWidths(preserve) {
        if (preserve === this._preserveItemWidths)
            return;

        this._preserveItemWidths = preserve;
        for (const item of this._appButtons.values())
            item.setPreserveNaturalWidth(preserve);
        this._showDesktopController.setPreserveItemWidths(preserve);
    }

    registerAuxiliaryItem(item) {
        this._auxiliaryItems.add(item);
    }

    removeAuxiliaryItem(item) {
        this._auxiliaryItems.delete(item);
        this._getPreviews().removeItem(item);
        this._destroyAppMenu(item._taskbarButton);
    }

    addDragEndListener(listener) {
        this._dragController.addListener(listener);
    }

    removeDragEndListener(listener) {
        this._dragController.removeListener(listener);
    }

    addDragBeginListener(listener) {
        this._dragController.addBeginListener(listener);
    }

    removeDragBeginListener(listener) {
        this._dragController.removeBeginListener(listener);
    }

    isTaskbarItemDraggable(item) {
        return this._dragIsEnabled(item);
    }

    isTaskbarItemPinned(item) {
        return this._dragController.isPinnedItem(item);
    }

    getTaskbarDragGroup(item) {
        return this._dragController.getGroup(item);
    }

    beginExternalTaskbarDrag(item) {
        this._dragController.begin(item);
    }

    finishExternalTaskbarDrag(item, _draggable) {
        this._dragController.finish(item);
    }

    hasOpenMenu(includeFolderPopup = true) {
        return includeFolderPopup && this._appFolderPopupController.isOpen ||
            this.getItems().some(item =>
                this.appMenu(item._taskbarButton)?.isOpen
            );
    }

    get isDragging() {
        return this._dragController.isDragging;
    }

    hasTarget(target) {
        if (this.getItemAtTarget(target))
            return true;
        if (this._showDesktopItem &&
            (this._showDesktopItem === target ||
                this._showDesktopItem.contains(target))) {
            return true;
        }
        return false;
    }

    getAppFolderModel() {
        return this._appFolderModel;
    }

    toggleAppFolderPopup(item, interactionItem) {
        this._appFolderPopupController.toggle(item, interactionItem);
    }

    // The attention of a folder and of the members in its popup changes
    // as the popup opens and closes.
    syncAttention() {
        this._attentionController?.sync();
    }

    closeAppFolderPopup() {
        this._appFolderPopupController?.close();
    }

    makeItemCloneDraggable(item, clone) {
        return this._dragController.makeCloneDraggable(item, clone);
    }

    isItemCloneDragging(clone) {
        return this._dragController.isCloneDragging(clone);
    }

    releaseItemCloneDraggable(clone, releaseActive = false) {
        return this._dragController.releaseCloneDraggable(clone, releaseActive);
    }

    // Loads the icon of a folder popup member scale times as large, as the
    // popup draws it that much larger.
    scaleAppFolderMemberIcon(item, scale) {
        this._memberIconScales.set(item, scale);
        this._iconHoverAnimationController.syncIconResolution(item);
    }

    createAppFolderMemberItem(app, folderApp) {
        this._folderMemberHighlightSettings ??= new HighlightScopeSettings(
            this._settings, HIGHLIGHT_STYLE_SCOPES.folderPopup);
        const item = this._createAppButton(
            app, null, false, false, true, this._folderMemberHighlightSettings);
        item._taskbarHighlightSettings = this._folderMemberHighlightSettings;
        item._taskbarAppFolderId = folderApp.folderId;
        this._appFolderMemberItems.add(item);
        this.registerAuxiliaryItem(item);
        this._initializeItemAppearance(item);
        this._iconHoverAnimationController.syncIconResolution(item);
        this.syncAppFolderMemberItem(item);
        app.connectObject('windows-changed', () => {
            this._getPreviews().windowsChanged(app);
            this.syncAppFolderMemberItem(item);
        }, item);
        return item;
    }

    syncAppFolderMemberOverlays() {
        this._overlayController.sync();
    }

    syncAppFolderMemberHighlight(item) {
        this._syncHighlight(item);
    }

    folderMemberFontStyles(item) {
        return this._appearanceController.pointerFontStyles(item);
    }

    syncAppFolderMemberItem(item, animate = false) {
        this._syncButtonState(
            item,
            this._tracker.focus_app,
            taskbarFocusWindow(),
            animate
        );
    }

    destroyAppFolderMemberItem(item) {
        if (!this._appFolderMemberItems.delete(item))
            return;

        this._dragController.releaseDraggable(item);
        this.removeAuxiliaryItem(item);
        item._taskbarApp.disconnectObject(item);
        item.destroy();
    }

    getItemAtTarget(target) {
        for (const item of [
            ...this._appButtons.values(),
            ...this._auxiliaryItems,
        ]) {
            if (item._taskbarApp &&
                (item === target || item.contains(target))) {
                return item;
            }
        }
        return null;
    }

    enable() {
        this._appFolderModel.enable();
        this._appFolderModel.connectObject(
            'changed',
            () => this._queueRedisplay(),
            this
        );
        this._iconHoverAnimationController.enable();
        this._dragController.enable();
        this._dragHoverActivator.enable();
        this._connectApplicationSignals();
        this._connectMembershipSettings();
        this._connectAppearanceSettings();
        this._connectActiveWorkspaceSignals();
        this._showDesktopController.enable();
        this._syncApplicationVisibility();
    }

    destroy() {
        if (this._startupSettleId)
            GLib.Source.remove(this._startupSettleId);
        this._startupSettleId = 0;

        Main.layoutManager.disconnectObject(this);
        this._appSystem.disconnectObject(this);
        this._favorites.disconnectObject(this);
        global.display.disconnectObject(this);
        global.window_manager.disconnectObject(this);
        this._settings.disconnectObject(this);
        this.actor.disconnectObject(this);
        this._disconnectActiveWorkspaceSignals();

        for (const [app, ids] of this._appSignals)
            ids.forEach(id => app.disconnect(id));
        this._appSignals.clear();
        this._appWindows.clear();

        this._appFolderPopupController.destroy();
        this._appFolderPopupController = null;
        for (const item of [...this._appFolderMemberItems])
            this.destroyAppFolderMemberItem(item);
        this._appFolderMemberItems = null;
        this._appFolderModel.disconnectObject(this);

        this._attentionController.destroy();
        this._attentionController = null;
        this._overlayController.destroy();
        this._overlayController = null;
        this._iconGeometryController.destroy();
        this._iconGeometryController = null;

        this._showDesktopController.destroy();
        this._showDesktopController = null;
        this._pinnedSeparatorController.clear();

        for (const item of [...this._auxiliaryItems])
            this.removeAuxiliaryItem(item);
        this._auxiliaryItems.clear();

        for (const item of this._appButtons.values()) {
            this._getPreviews().removeItem(item);
            this._destroyAppMenu(item._taskbarButton);
            item.destroy();
        }
        this._appButtons.clear();
        for (const item of this._locationActor.get_children())
            item.destroy();
        this._locationController.destroy();
        this._locationController = null;
        this._iconHoverAnimationController.destroy();
        this._iconHoverAnimationController = null;
        this._iconNormalization.destroy();
        this._iconNormalization = null;
        this._memberIconScales = null;
        this._getPreviews().destroyDraggableCopies();
        this._dragController.destroy();
        this._dragController = null;
        this._dragHoverActivator.destroy();
        this._dragHoverActivator = null;
        this._appItemFactory.destroy();
        this._appItemFactory = null;
        this._itemInteractionController.destroy();
        this._itemInteractionController = null;
        this._pinnedSeparatorController.destroy();
        this._pinnedSeparatorController = null;
        this._appearanceController.destroy();
        this._appearanceController = null;
        this._entryModel.destroy();
        this._entryModel = null;
        this._appFolderModel.destroy();
        this._appFolderModel = null;
        this._locationActor.destroy();
        this._locationActor = null;
        this.actor.destroy();
        this.actor = null;
        this._redisplayWorkId = 0;

        this._getPreviews = null;
        this._alignmentActor = null;
        this._ignoreTaskbarLock = false;
        this._settings = null;
        this._folderMemberHighlightSettings = null;
        this._appSystem = null;
        this._tracker = null;
        this._favorites = null;
        this._getInterestingWindows = null;
        this._onAppClicked = null;
        this._onWindowClicked = null;
        this._openNewWindow = null;
        this._onShowDesktopClicked = null;
        this._onShowDesktopModeChanged = null;
        this._onRedisplay = null;
        this._getPositionActor = null;
        this._getHoverAnimationMonitor = null;
        this._getPanelInteractionController = null;
        this._getHoverAnimationNeighbours = null;
        this._getHoverAnimationEdgeActor = null;
        this._getHoverAnimationStartButton = null;
        this._onHoverAnimationReserveChanged = null;
        this._onHoverAnimationExtentsChanged = null;
        this._isHoverAnimationBlocked = null;
        this._auxiliaryItems = null;
        this._previousPinnedAppIds = null;
        this._preserveItemWidths = false;
        this._overflowIconButton = null;
        this._overflowIconItems = null;
        this._activeWorkspace = null;
        this._activeWorkspaceSignalIds = null;
        this._shownInitially = false;
        this._availableWidth = 0;
        this._whenFullCombinedApps = null;
        this._startMenuOpen = false;
        this._appLabelWidth = APP_LABEL_WIDTH;
        this._startupSettling = false;
    }

    _connectApplicationSignals() {
        if (this._startupSettling) {
            Main.layoutManager.connectObject('startup-complete', () => {
                this._scheduleStartupSettle();
            }, this);
        }
        this._appSystem.connectObject('app-state-changed', (_system, app) => {
            if (this._combineMode() === 'always' &&
                !this._usePinnedAppLaunchers() &&
                this._isPersistentPinned(app) &&
                this._hasItemsForApp(app.get_id())) {
                this.syncButtonStates();
                return;
            }
            this._queueRedisplay();
        }, this);
        this._favorites.connectObject('changed', () => {
            this._queueRedisplay();
        }, this);
        this._overlayController.enable();
        this._attentionController.enable();
        global.display.connectObject('notify::focus-window', () => {
            this._appFolderModel.refreshActivity();
            this.syncButtonStates();
        }, this);
        global.window_manager.connectObject('switch-workspace', () => {
            this._connectActiveWorkspaceSignals();
            this._refreshWorkspaceIsolation(
                false,
                this._settings.get_boolean('isolate-workspaces')
            );
        }, this);
        for (const signal of ['window-entered-monitor', 'window-left-monitor']) {
            global.display.connectObject(signal, () => {
                this._refreshWorkspaceIsolation();
            }, this);
        }
    }

    _connectMembershipSettings() {
        if (!this._settings.isDefaultPanelWindows) {
            for (const pinnedKey of [
                'hide-pinned-taskbar-apps',
                'hide-pinned-secondary-monitors',
                'hide-unpinned-taskbar-apps',
                'hide-unpinned-secondary-monitors',
            ]) {
                this._settings.connectObject(
                    `changed::${pinnedKey}`,
                    () => {
                        this._entryModel.resetSessionOrder();
                        this._queueRedisplay();
                        this._syncDragEnabled(true);
                    },
                    this
                );
            }
            const rebuildPinnedEntries = () => {
                this._resetForGroupingChange();
                this._queueRedisplay();
            };
            this._settings.connectObject(
                'changed::use-pinned-apps-as-launchers', rebuildPinnedEntries,
                'changed::keep-pinned-app-windows-together', rebuildPinnedEntries,
                this
            );
            this._settings.connectObject(
                'changed::show-pinned-app-separator',
                () => this._queueRedisplay(),
                this
            );
            this._settings.connectObject(
                'changed::show-location-separator',
                () => this._queueRedisplay(),
                this
            );
        }
        this._settings.connectObject(
            'changed::default-gnome-panel',
            () => this._syncApplicationVisibility(),
            'changed::default-panel-show-running-windows',
            () => this._syncApplicationVisibility(),
            this
        );
        this._settings.connectObject('changed::isolate-workspaces', () => {
            this._refreshWorkspaceIsolation(true, true);
        }, this);
        this._settings.connectObject('changed::isolate-monitors', () => {
            this._refreshWorkspaceIsolation(true, true);
        }, this);
        this._settings.connectObject('changed::multi-monitor-panels', () => {
            this._refreshWorkspaceIsolation(true);
        }, this);
        this._settings.connectObject(
            'changed::combine-app-buttons-mode',
            () => {
                this._getPreviews().hideTooltip(false);
                this._getPreviews().hide();
                this._syncCombineWhenFull();
                this._shownInitially = false;
                this._queueRedisplay();
                this._syncDragEnabled();
            },
            this
        );
        if (!this._settings.isDefaultPanelWindows) {
            this._settings.connectObject('changed::hide-app-labels', () => {
                const {combinationChanged} = this._syncCombineWhenFull();
                if (combinationChanged) {
                    this._resetForGroupingChange();
                    this._queueRedisplay();
                }
                for (const item of this._appItems()) {
                    this._syncItemLabel(item);
                    this._updateHighlightGeometry(item);
                }
                this.queueIconGeometryUpdate();
            }, this);
        }
        for (const key of [
            'group-apps-label-font-size',
            'group-apps-label-font-weight',
            'group-apps-label-font',
            'group-apps-label-text-align',
            'group-apps-label-theme-text-transparency',
            'group-apps-label-text-color-enabled',
            'group-apps-label-text-color-enabled-light',
            'group-apps-label-text-color',
            'group-apps-label-text-color-light',
            'panel-theme',
            'group-apps-label-max-width',
            'group-apps-use-fixed-width',
        ]) {
            this._settings.connectObject(
                `changed::${key}`,
                () => this._syncLabelSettings(),
                this
            );
        }
        this._settings.connectObject(
            'changed::nautilus-places-enabled',
            () => this._syncFileManagerPlaces(),
            this
        );
    }

    _connectAppearanceSettings() {
        this._settings.connectObject(
            'changed::panel-group-spacing', () => this._queueRedisplay(),
            'changed::locations-spacing', () => {
                this.applyAppearance();
                this._queueRedisplay();
            },
            this
        );
        for (const key of [
            'windows-10-theme-enabled',
            'running-indicator-style',
            'running-indicator-position',
            'running-indicator-size',
            'running-indicator-full-length',
            'running-indicator-offset',
            ...RUNNING_INDICATOR_RESERVE_SETTING_KEYS,
            ...HIGHLIGHT_SIZE_SETTING_KEYS,
            ...HIGHLIGHT_LENGTH_SETTING_KEYS,
            ...paddingKeysOf(APP_BUTTON_PADDING_KEY),
        ]) {
            this._settings.connectObject(
                `changed::${key}`,
                () => this.applyAppearance(),
                this
            );
        }
        this._settings.connectObject(
            'changed::animate-appicon-hover-animation-type',
            () => {
                for (const item of this._appItems()) {
                    this._overlayController.syncProgressBarGeometry(item);
                    this._updateHighlightGeometry(item);
                }
            },
            this
        );
        connectChangesOnce(this._settings, TASKBAR_HIGHLIGHT_SETTING_KEYS, () => {
            for (const item of this._appItems())
                this._syncHighlight(item);
        }, this);
        connectElementStyles(this._settings, ICON_STYLE_PLACES, () => {
            for (const item of this._appItems()) {
                this._syncHighlight(item);
                this._attentionController.syncGeometry(item);
            }
        }, this);
        for (const key of [
            APP_HIGHLIGHT_SETTINGS.borderRadius,
            ...radiusKeysOf(APP_BUTTON_RADIUS_KEY),
            ...radiusKeysOf(FOLDER_ITEM_RADIUS_KEY),
        ]) {
            this._settings.connectObject(`changed::${key}`, () => {
                for (const item of this._appItems())
                    this._updateIndicatorGeometry(item);
            }, this);
        }
        this._settings.connectObject(
            `changed::${APP_HIGHLIGHT_SETTINGS.focusEnabled}`,
            () => this.syncButtonStates(false, true),
            this
        );
        this._settings.connectObject(
            'changed::windows-xp-theme-enabled',
            () => this.applyAppearance(),
            this
        );
        for (const key of withThemedSiblings([
            'custom-indicator-colors-enabled',
            'match-icon-color',
            'focused-indicator-color',
            'unfocused-indicator-color',
            ...Object.values(INDICATOR_SOURCE_KEYS),
            ...Object.values(INDICATOR_OPACITY_KEYS),
        ])) {
            this._settings.connectObject(`changed::${key}`, () => {
                for (const item of this._appItems()) {
                    this._syncIndicatorColor(item);
                    this._overlayController.syncProgressBarGeometry(item);
                }
            }, this);
        }
        if (!this._ignoreTaskbarLock) {
            this._settings.connectObject('changed::taskbar-locked', () => {
                this._syncDragEnabled();
            }, this);
        }
        this.actor.connectObject(
            'notify::allocation', () => this.queueIconGeometryUpdate(),
            'style-changed', () => this._appFolderModel.syncTheme(),
            this
        );
        // The taskbar may have taken the style of its panel before.
        this._appFolderModel.syncTheme();
    }

    setAvailableWidth(width) {
        this._availableWidth = Math.max(0, Math.floor(width));
        if (this._syncCombineWhenFull().combinationChanged) {
            this._resetForGroupingChange();
            this._queueRedisplay();
        }
    }

    _prepareItemPositionAnimations() {
        if (!St.Settings.get().enable_animations || this.isDragging)
            return;

        for (const item of this.getOrderedItems())
            item.preparePositionAnimation();
    }

    setIconSize(iconSize) {
        this._prepareItemPositionAnimations();
        this._iconSize = iconSize;
        for (const item of this._appItems()) {
            this._updateHighlightGeometry(item);
            this._iconHoverAnimationController.syncIconResolution(item);
            this._overlayController.syncNotificationBadgeGeometry(item);
            this._overlayController.syncProgressBarGeometry(item);
        }
        this._overlayController.sync();
        this._pinnedSeparatorController.syncGeometry();
        this.queueIconGeometryUpdate();
    }

    getIconSize() {
        return this._iconSize;
    }

    getPanelHeight() {
        return this._panelHeight;
    }

    crossAxisParityOffset() {
        return this._appearanceController.crossAxisParityOffset();
    }

    disableHoverAnimations() {
        this._iconHoverAnimationController.disable();
    }

    dropHoverAnimations() {
        this._iconHoverAnimationController.dropAnimations();
    }

    setHoverAnimationPopupLock(item, contains, popup) {
        this._iconHoverAnimationController.setPopupLock(item, contains, popup);
    }

    setHoverAnimationPreviewLock(item, contains) {
        const controller = this._iconHoverAnimationController;
        if (!controller)
            return;

        if (contains)
            controller.setPreviewLock(item, contains);
        else
            controller.clearPreviewLock();
    }

    releaseHoverAnimationForPopup(item) {
        this._iconHoverAnimationController.releaseForPopup(item);
    }

    clearHoverAnimationPopupLock() {
        this._iconHoverAnimationController.clearPopupLock();
    }

    syncHoverAnimationPopupLock() {
        this._iconHoverAnimationController.syncPopupLock();
    }

    getHoverAnimationIconRect(item) {
        return this._iconHoverAnimationController.getIconRect(item);
    }

    getHoverAnimationOutwardReserve() {
        return this._iconHoverAnimationController.getOutwardReserve();
    }

    getHoverAnimationEnlargedIconRect(item, includeHighlight = false) {
        return this._iconHoverAnimationController.getEnlargedIconRect(item, includeHighlight);
    }

    getHoverAnimationTooltipRect(item, includeHighlight) {
        return this._iconHoverAnimationController.getTooltipRect(item, includeHighlight);
    }

    // Whether a hover animation moves icons in this frame, on the bar or in
    // its folder popup.
    isHoverAnimating() {
        return Boolean(this._iconHoverAnimationController?.isAnimating() ||
            this._appFolderPopupController?.isHoverAnimating());
    }

    isPointerInMagnifyBounds() {
        return this._iconHoverAnimationController.isPointerInMagnifyBounds();
    }

    getHoverAnimationReserve() {
        return this._iconHoverAnimationController.getReserve();
    }

    finishItemShowAnimations() {
        for (const item of this.getOrderedItems()) {
            if (item.animatingOut ||
                item.scale_x === 1 && item.scale_y === 1) {
                continue;
            }

            item.remove_transition('scale-x');
            item.remove_transition('scale-y');
            item.remove_transition('opacity');
            item.scale_x = 1;
            item.scale_y = 1;
            item.opacity = 255;
        }
    }

    // The taskbar was put into another box of the panel. That took it off the
    // stage, which stops the animations its items appear and go away with
    // where they stand: an item could stay without a size, or half gone.
    endItemAnimations() {
        this.finishItemShowAnimations();
        for (const child of [...this.actor.get_children(), ...this._locationActor.get_children()]) {
            if (child.animatingOut)
                child.destroy();
        }
    }

    isRebuilding() {
        return this._rebuilding;
    }

    getItemLength(item, iconSize = this._iconSize) {
        if (item._taskbarIsShowDesktop) {
            return panelIsVertical(this._settings)
                ? item.get_preferred_height(this._panelHeight)[1]
                : item.get_preferred_width(this._panelHeight)[1];
        }

        return this._appearanceController.itemSlotWidthFor(item, iconSize);
    }

    getLengthForIconSize(iconSize, items = this.getOrderedItems()) {
        const length = items.reduce(
            (total, item) => total + this.getItemLength(item, iconSize),
            0
        );
        const locations = items.filter(item => item._taskbarApp?._simpleTaskbarLocation).length;
        return length + this.getPinnedSeparatorLength() + this.getLocationSeparatorLength() +
            Math.max(0, locations - 1) * this.getLocationSpacing();
    }

    getPinnedSeparatorLength() {
        return this._pinnedSeparatorController.length;
    }

    getLocationSeparatorLength() {
        return this.getOrderedApplicationItems().length > 0 &&
            this.getLocationItems().length > 0
            ? groupSeparatorExtent(this._settings, this._settings.get_boolean('show-location-separator'))
            : 0;
    }

    getPinnedSeparatorTarget(items) {
        return this._pinnedSeparatorController.target(items);
    }

    getIconSizeForLength(
        availableLength,
        maximumIconSize,
        minimumIconSize,
        scalingIconSize = null
    ) {
        const items = this.getOrderedItems();
        return iconSizeForTaskbarLength({
            availableLength,
            maximumIconSize,
            minimumIconSize,
            scalingIconSize,
            scalableItemCount: items.reduce((count, item) =>
                count + (item._taskbarIsShowDesktop ? 0 : 1), 0
            ),
            maximumLength: this.getLengthForIconSize(maximumIconSize, items),
            measureIconSlot: iconSize => this._appearanceController.itemSlotWidth(
                null, false, false, false, false, iconSize
            ),
            measureLength: iconSize => this.getLengthForIconSize(iconSize, items),
        });
    }

    setStartMenuOpen(open) {
        if (this._startMenuOpen === open)
            return;

        this._startMenuOpen = open;
        this.syncButtonStates();
    }

    setPanelHeight(panelHeight, styled = false) {
        this._panelHeight = panelHeight;
        this._appearanceController.fullCrossHighlight = styled;
        for (const item of this._appItems()) {
            item._taskbarButtonContent.set_height(
                this._buttonContentHeight()
            );
            this._updateHighlightGeometry(item);
        }
        this._pinnedSeparatorController.syncGeometry();
        this._syncTaskbarEdgeSpacing();
        this.queueIconGeometryUpdate();
    }

    applyAppearance() {
        const vertical = panelIsVertical(this._settings);
        this.actor.orientation = vertical
            ? Clutter.Orientation.VERTICAL
            : Clutter.Orientation.HORIZONTAL;
        this.actor.set_style('spacing: 0;');
        this.actor.x_align = vertical
            ? Clutter.ActorAlign.FILL
            : Clutter.ActorAlign.START;
        this.actor.x_expand = vertical;
        this.actor.y_align = vertical
            ? Clutter.ActorAlign.START
            : Clutter.ActorAlign.FILL;
        this.actor.y_expand = !vertical;
        this._locationActor.orientation = this.actor.orientation;
        this._locationActor.x_align = this.actor.x_align;
        this._locationActor.x_expand = this.actor.x_expand;
        this._locationActor.y_align = this.actor.y_align;
        this._locationActor.y_expand = this.actor.y_expand;
        this._locationActor.set_style(`spacing: ${Math.max(0, this._settings.get_int('locations-spacing'))}px;`);
        this._pinnedSeparatorController.syncGeometry();
        for (const item of this._appItems()) {
            this._syncIndicatorVisibility(item);
            this._syncItemLabel(item);
            this._updateHighlightGeometry(item);
            this._overlayController.syncNotificationBadgeGeometry(item);
            this._overlayController.syncProgressBarGeometry(item);
        }
        this.queueIconGeometryUpdate();
        this._syncTaskbarEdgeSpacing();
        this.actor.queue_relayout();
        this._locationActor.queue_relayout();
    }

    _syncTaskbarEdgeSpacing() {
        const activeChildren = this.actor.get_children().filter(child =>
            child !== this._pinnedSeparatorController.actor && !child.animatingOut
        );
        const showDesktopIndex = activeChildren.indexOf(
            this._showDesktopItem
        );
        const showDesktopNextItem = showDesktopIndex >= 0
            ? activeChildren[showDesktopIndex + 1]
            : null;
        const showDesktopRunningGap = showDesktopIndex >= 0 &&
            showDesktopNextItem !== undefined &&
            !showDesktopNextItem._taskbarIsLauncher;
        const showDesktopPreviousItem = showDesktopRunningGap
            ? activeChildren[showDesktopIndex - 1]
            : null;
        let trailingItem = null;
        if (this._locationActor.get_n_children() === 0) {
            for (const child of this.actor.get_children()) {
                if (child !== this._pinnedSeparatorController.actor && !child.animatingOut)
                    trailingItem = child;
            }
        }

        for (const item of this._appButtons.values()) {
            const pinnedToRunningGap = item._taskbarPinnedToRunningGap &&
                item !== showDesktopPreviousItem;
            const trailingSpacing = item === trailingItem &&
                item._taskbarIsLauncher;
            if (item._taskbarPinnedToRunningGap === pinnedToRunningGap &&
                item._taskbarTrailingSpacing === trailingSpacing) {
                continue;
            }

            item._taskbarPinnedToRunningGap = pinnedToRunningGap;
            item._taskbarTrailingSpacing = trailingSpacing;
            this._updateHighlightGeometry(item);
        }

        this._showDesktopController.updateGeometry(
            this._showDesktopItem === trailingItem,
            showDesktopRunningGap
        );
    }

    activateItem(item, interactionItem = item) {
        return this._closeAppFolderPopupAfter(
            item,
            this._itemInteractionController.activate(item, interactionItem)
        );
    }

    handleItemModifierClick(item, actionKey, interactionItem = item) {
        return this._closeAppFolderPopupAfter(
            item,
            this._itemInteractionController.modifierClick(item, actionKey, interactionItem)
        );
    }

    handleItemMiddleClick(item, shifted = false, interactionItem = item) {
        return this._closeAppFolderPopupAfter(
            item,
            this._itemInteractionController.middleClick(item, shifted, interactionItem)
        );
    }

    // A clicked member of a folder popup plays its click animation before
    // the popup closes.
    _closeAppFolderPopupAfter(item, keepOpen) {
        if (item._taskbarAppFolderId && !keepOpen) {
            const animation = this._settings.get_string('application-click-animation');
            this._appFolderPopupController.closeAfterClick(item,
                item._taskbarApp._simpleTaskbarLocation ? 0 : taskbarIconClickDuration(item, animation));
        }
        return keepOpen;
    }

    _appItems() {
        return [...this._appButtons.values(), ...this._appFolderMemberItems];
    }

    handleItemSecondaryClick(item, button = item._taskbarButton, interactionItem = item) {
        this._itemInteractionController.secondaryClick(item, button, interactionItem);
    }

    popupItemMenu(item, button = item._taskbarButton) {
        this._itemInteractionController.popupMenu(item, button);
    }

    // The app menu of a taskbar button, if it has one.
    appMenu(button) {
        return this._itemInteractionController?.appMenu(button) ?? null;
    }

    // The window preview of a taskbar button, if it has one.
    previewMenu(button) {
        return this._getPreviews?.()?.previewMenu(button) ?? null;
    }

    handleItemHover(item, hovering, styleItem = item, retainForPreview = true) {
        if (hovering && this._appFolderPopupController.isOpen &&
            !this._appFolderPopupController.isHoverOpened &&
            !item._taskbarAppFolderId) {
            if (item._taskbarApp._simpleTaskbarAppFolder)
                styleItem.add_style_pseudo_class('hover');
            return;
        }

        this._itemInteractionController.hover(
            item,
            hovering,
            styleItem,
            retainForPreview
        );
    }

    redisplay() {
        if (this.isDragging) {
            this._rebuilding = false;
            return;
        }

        if (!panelApplicationsEnabled(this._settings)) {
            this._clearAppButtons();
            this._rebuilding = false;
            return;
        }

        this._rebuilding = true;
        const {combinationChanged, labelWidthChanged} =
            this._syncCombineWhenFull();
        let rebuildQueued = false;
        if (combinationChanged)
            rebuildQueued = this._resetForGroupingChange();
        const entries = this._orderedEntries(this._startupSettling);
        const applicationEntries = entries.filter(entry =>
            !entry.app._simpleTaskbarLocation
        );
        const animateIndicators = this._shownInitially &&
            !this._startupSettling && !labelWidthChanged;
        const animateMembershipChanges = animateIndicators &&
            !this._suppressMembershipAnimation;
        this._suppressMembershipAnimation = false;
        const externalDropAppId =
            this._dragController.consumeExternalDropAppId();
        const pinnedAppIds = new Set(
            this._pinnedApps().map(app => app.get_id())
        );
        const newlyPinnedAppIds = new Set([...pinnedAppIds].filter(appId =>
            !this._previousPinnedAppIds.has(appId)
        ));
        const newlyUnpinnedAppIds = new Set(
            [...this._previousPinnedAppIds].filter(appId =>
                !pinnedAppIds.has(appId)
            )
        );
        const wantedKeys = new Set(entries.map(entry => entry.key));
        const wantedAppIds = new Set(
            entries.map(entry => entry.app.get_id())
        );
        this._handOverPinnedItems(entries, wantedKeys, animateMembershipChanges);

        this._removeUnwantedItems(wantedKeys, animateMembershipChanges, newlyUnpinnedAppIds);

        this._syncEntryItems(entries, applicationEntries, {
            animateMembershipChanges,
            newlyPinnedAppIds,
            externalDropAppId,
        });

        for (const app of [...this._appSignals.keys()]) {
            if (!wantedAppIds.has(app.get_id()))
                this._untrackApp(app);
        }

        this._previousPinnedAppIds = pinnedAppIds;
        this._showDesktopController.place();
        this._pinnedSeparatorController.sync(
            applicationEntries,
            animateMembershipChanges
        );
        this._syncTaskbarEdgeSpacing();
        this._shownInitially = true;
        this.syncButtonStates(animateIndicators);
        this._overlayController.sync();
        this.actor.queue_relayout();
        this.queueIconGeometryUpdate();
        this._rebuilding = rebuildQueued;
        this._onRedisplay();
    }

    _removeUnwantedItems(wantedKeys, animateMembershipChanges, newlyUnpinnedAppIds) {
        for (const [key, item] of this._appButtons) {
            if (!wantedKeys.has(key)) {
                this._getPreviews().removeItem(item);
                this._dragController.releaseDraggable(item);
                this._destroyAppMenu(item._taskbarButton);
                this._appButtons.delete(key);
                const appId = item._taskbarApp.get_id();
                const wasPinnedPlaceholder = this._isPinnedPlaceholder(
                    item._taskbarWindow,
                    item._taskbarIsLauncher,
                    item._taskbarIsPinnedPrimary
                );
                if (animateMembershipChanges &&
                    (!wasPinnedPlaceholder ||
                        newlyUnpinnedAppIds.has(appId))) {
                    const restoringPreview = item._taskbarApp._simpleTaskbarMinimizedWindow &&
                        !item._taskbarApp.window.minimized;
                    if (restoringPreview && item._taskbarApp.restoreSource !== 'preview') {
                        this._iconHoverAnimationController.removeItem(item);
                        item.child.opacity = 0;
                        animateTaskbarItemOutAndDestroy(item);
                    } else {
                        const duration = restoringPreview &&
                            this._settings.get_string('window-minimize-effect') === WINDOW_MINIMIZE_EFFECT.MAGIC_LAMP
                            ? MINIMIZED_PREVIEW_RESTORE_EXIT_TIME : null;
                        animateTaskbarItemOutAndDestroy(item,
                            duration);
                    }
                } else {
                    item.destroy();
                }
            }
        }
    }

    _syncEntryItems(entries, applicationEntries, {
        animateMembershipChanges,
        newlyPinnedAppIds,
        externalDropAppId,
    }) {
        const windowsByApp = new Map();
        let locationIndex = 0;
        let applicationIndex = 0;
        for (let index = 0; index < entries.length; index++) {
            const {
                key,
                app,
                window,
                isLauncher,
                isCombined,
                isPinnedPrimary,
            } = entries[index];
            const isLocation = app._simpleTaskbarLocation;
            const targetActor = isLocation ? this._locationActor : this.actor;
            const targetIndex = isLocation ? locationIndex++ : applicationIndex++;
            let item = this._appButtons.get(key);
            if (item && item._taskbarApp !== app) {
                this._getPreviews().removeItem(item);
                this._dragController.releaseDraggable(item);
                this._untrackApp(item._taskbarApp);
                this._destroyAppMenu(item._taskbarButton);
                this._appButtons.delete(key);
                item.destroy();
                item = null;
            }
            if (!item) {
                item = this._createAppButton(
                    app,
                    window,
                    isLauncher,
                    isCombined,
                    isPinnedPrimary
                );
                this._trackApp(app);
                this._appButtons.set(key, item);
                this._syncButtonState(
                    item,
                    this._tracker.focus_app,
                    taskbarFocusWindow(),
                    false,
                    false,
                    windowsByApp
                );
                placeTaskbarItemAtIndex(
                    targetActor,
                    item,
                    targetIndex,
                    isLocation ? null : this._showDesktopItem,
                    isLocation ? [] : [this._pinnedSeparatorController.actor]
                );
                this._initializeItemAppearance(item);
                const pinnedPlaceholder = this._isPinnedPlaceholder(
                    window,
                    isLauncher,
                    isPinnedPrimary
                );
                item.show(
                    animateMembershipChanges &&
                        (!pinnedPlaceholder ||
                            newlyPinnedAppIds.has(app.get_id())) &&
                        app.get_id() !== externalDropAppId
                );
            } else {
                placeTaskbarItemAtIndex(
                    targetActor,
                    item,
                    targetIndex,
                    isLocation ? null : this._showDesktopItem,
                    isLocation ? [] : [this._pinnedSeparatorController.actor]
                );
            }
            if (app._simpleTaskbarLocation)
                this._appItemFactory.sync(item);
            item._taskbarIsPinnedPrimary = isPinnedPrimary;

            const nextApplicationEntry = isLocation ? null : applicationEntries[targetIndex + 1];
            const nextIsRunning = Boolean(nextApplicationEntry &&
                !nextApplicationEntry.isLauncher);
            const nextPinnedToRunningGap = isLauncher && nextIsRunning;
            if (item._taskbarPinnedToRunningGap !== nextPinnedToRunningGap) {
                item._taskbarPinnedToRunningGap = nextPinnedToRunningGap;
                this._updateHighlightGeometry(item);
            }
        }
    }

    _syncApplicationVisibility() {
        const visible = panelApplicationsEnabled(this._settings);
        this.actor.visible = visible;
        this._locationActor.visible = !this._settings.get_boolean('default-gnome-panel');
        this._syncCombineWhenFull();
        this.applyAppearance();
        if (!visible) {
            this._getPreviews().hideTooltip(false);
            this._getPreviews().hide();
            this._clearAppButtons();
            return;
        }

        this._syncDragEnabled();
        this._queueRedisplay();
    }

    _clearAppButtons() {
        const items = [...this._appButtons.values()];
        this._appButtons.clear();
        this._pinnedSeparatorController.clear();
        for (const item of items) {
            this._getPreviews().removeItem(item);
            this._dragController.releaseDraggable(item);
            this._untrackApp(item._taskbarApp);
            this._destroyAppMenu(item._taskbarButton);
            item.remove_all_transitions();
            item.destroy();
        }
        for (const child of this.actor.get_children()) {
            if (child === this._showDesktopItem)
                continue;
            child.remove_all_transitions();
            child.destroy();
        }
        this._entryModel.resetSessionOrder();
        this._shownInitially = false;
    }

    _removeMinimizedLocation(app, onRemoved) {
        this._untrackApp(app);
        const items = this._locationActor.get_children().filter(item =>
            item._taskbarApp === app
        );
        let remaining = items.length;
        if (remaining === 0) {
            onRemoved();
            return;
        }

        this._appButtons.delete(app.get_id());
        for (const item of items) {
            this._getPreviews().removeItem(item);
            this._dragController.releaseDraggable(item);
            this._destroyAppMenu(item._taskbarButton);
            item.connect('destroy', () => {
                item._taskbarApp = null;
                if (--remaining === 0)
                    onRemoved();
            });
            if (item.animatingOut)
                continue;
            if (this._shownInitially)
                animateTaskbarItemOutAndDestroy(item);
            else
                item.destroy();
        }
    }

    syncButtonStates(animate = true, force = false) {
        const focusedApp = this._tracker.focus_app;
        const focusedWindow = taskbarFocusWindow();
        const windowsByApp = new Map();
        for (const item of this._appButtons.values())
            this._syncButtonState(item, focusedApp, focusedWindow, animate, force, windowsByApp);
        for (const item of this._appFolderMemberItems)
            this._syncButtonState(item, focusedApp, focusedWindow, animate, force, windowsByApp);
    }

    _syncButtonState(item, focusedApp, focusedWindow, animate, force = false, windowsByApp = new Map()) {
        const app = item._taskbarApp;
        const window = item._taskbarWindow;
        const button = item._taskbarButton;
        const isLauncher = item._taskbarIsLauncher;
        const isLocation = app._simpleTaskbarLocation;
        const isAppFolder = Boolean(app._simpleTaskbarAppFolder);
        const countsWindows = (!isLauncher || isAppFolder) && !isLocation;
        if (countsWindows && !windowsByApp.has(app)) {
            const windows = this._getInterestingWindows(app);
            windowsByApp.set(app, {windows, members: new Set(windows)});
        }
        const scoped = windowsByApp.get(app);
        const itemWindows = !countsWindows ? [] : window
            ? (scoped.members.has(window) ? [window] : [])
            : scoped.windows;
        const windowCount = itemWindows.length;
        const running = countsWindows && (window
            ? windowCount > 0
            : app.state === Shell.AppState.RUNNING && windowCount > 0);
        const hasFocus = countsWindows && (window
            ? window === focusedWindow
            : (app === focusedApp || isAppFolder) &&
                scoped.members.has(focusedWindow));
        const focused = hasFocus && !this._startMenuOpen;
        const focusHighlight = focused &&
            (this._settings.get_boolean('windows-xp-theme-enabled') ||
                this._settings.get_boolean(
                    APP_HIGHLIGHT_SETTINGS.focusEnabled
                ));
        item.set_style_class_name(
            `dash-item-container simple-taskbar-app-item` +
            `${isLauncher ? ' simple-taskbar-app-launcher' : ''}` +
            `${running ? ' running' : ''}` +
            `${countsWindows && !window && windowCount > 1
                ? ' multiple-windows'
                : ''}` +
            `${focusHighlight ? ' focused' : ''}` +
            // The indicator of the focused application takes its colour
            // whether or not the focused button is highlighted.
            `${focused ? ' simple-taskbar-app-focused' : ''}`
        );
        item._taskbarFocused = focused;
        item._taskbarRunning = running;
        const iconStyleRunning = running || (!isLocation &&
            app.state === Shell.AppState.RUNNING && app.get_windows().length > 0);
        item._taskbarIconStyleRunning = iconStyleRunning;
        this._attentionController.syncItem(item, isLocation ? null : itemWindows);
        item._taskbarWindowCount = Math.min(
            windowCount,
            MAX_RUNNING_INDICATORS
        );
        setStylePseudoClass(button, 'selected', focused);
        const appFolderKey = isAppFolder
            ? `${app.get_name()}|${app.getMemberIds().join(',')}|${app.iconApp()?.get_id() ?? ''}|` +
                `${this._appearanceController.indicatorColors(item)?.join(',') ?? ''}`
            : '';
        const stateKey = `${focused}|${running}|${iconStyleRunning}|${windowCount}|${focusHighlight}|${window ? window.get_title() : ''}|${appFolderKey}`;
        if (!force && item._taskbarStateKey === stateKey)
            return;

        item._taskbarStateKey = stateKey;
        this._syncHighlight(item);
        this._updateIndicatorGeometry(item, animate);
        if (item._taskbarProgressBar.visible)
            this._overlayController.syncProgressBarGeometry(item);
        button.accessible_name = window
            ? `${window.get_title() || app.get_name()}, ${_('running')}`
            : running
                ? `${app.get_name()}, ${_('running')}`
                : app.get_name();
        this._syncItemLabel(item);
    }

    queueIconGeometryUpdate() {
        this._iconGeometryController.queueIconGeometryUpdate();
    }

    updateWindowIconGeometries() {
        this._iconGeometryController.updateWindowIconGeometries();
    }

    updateAppIconGeometry(app) {
        this._iconGeometryController.updateAppIconGeometry(app);
    }

    _getMinimizePreviewTarget(window) {
        const entries = this._locationController.getEntries();
        const index = entries.findIndex(entry =>
            entry.app._simpleTaskbarMinimizedWindow && entry.app.window === window
        );
        if (index < 0)
            return null;

        const item = this._appButtons.get(entries[index].key);
        const allocated = item ? iconScreenGeometry(item._taskbarIcon) : null;
        if (allocated)
            return {geometry: allocated, position: this._settings.get_string('panel-position')};

        const [x, y] = this._locationActor.get_transformed_position();
        const vertical = panelIsVertical(this._settings);
        const slot = this._appearanceController.itemSlotWidth(
            null, false, false, false, false, this._iconSize, null, true);
        const step = slot + this.getLocationSpacing();
        const cross = this._appearanceController.visualPanelHeight();
        const mainInset = (slot - this._iconSize) / 2;
        const crossInset = (cross - this._iconSize) / 2;
        return {
            geometry: {
                x: Math.round(x + (vertical ? crossInset : index * step + mainInset)),
                y: Math.round(y + (vertical ? index * step + mainInset : crossInset)),
                width: this._iconSize,
                height: this._iconSize,
            },
            position: this._settings.get_string('panel-position'),
        };
    }

    reorderTaskbarItem(sourceItem, targetItem, insertBefore) {
        return this._dragController.reorderItem(
            sourceItem,
            targetItem,
            insertBefore
        );
    }

    handleDragOver(source, _actor, x, _y, _time) {
        return this._dragController.handleDragOver(
            source,
            panelIsVertical(this._settings) ? _y : x
        );
    }

    acceptDrop(source, _actor, x, y, _time) {
        return this._dragController.acceptDrop(
            source,
            panelIsVertical(this._settings) ? y : x
        );
    }

    acceptTaskbarItemDrop(item, source = null) {
        return this._dragController.acceptItemDrop(item, source);
    }

    _queueRedisplay() {
        if (this._startupSettling && !Main.layoutManager._startingUp) {
            this._scheduleStartupSettle();
            return;
        }

        if (this._redisplayWorkId)
            Main.queueDeferredWork(this._redisplayWorkId);
    }

    _scheduleStartupSettle() {
        if (!this._startupSettling)
            return;

        if (this._startupSettleId)
            GLib.Source.remove(this._startupSettleId);
        this._startupSettleId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            STARTUP_SETTLE_DELAY,
            () => {
                this._startupSettleId = 0;
                this._startupSettling = false;
                // Initial discovery should not animate as a new launch.
                this._shownInitially = false;
                this._queueRedisplay();
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    _connectActiveWorkspaceSignals() {
        this._disconnectActiveWorkspaceSignals();
        const workspace = global.workspace_manager.get_active_workspace();
        if (!workspace)
            return;

        this._activeWorkspace = workspace;
        for (const signal of ['window-added', 'window-removed']) {
            this._activeWorkspaceSignalIds.push(
                workspace.connect(signal, () => {
                    this._refreshWorkspaceIsolation();
                })
            );
        }
    }

    _disconnectActiveWorkspaceSignals() {
        for (const id of this._activeWorkspaceSignalIds)
            this._activeWorkspace.disconnect(id);
        this._activeWorkspaceSignalIds = [];
        this._activeWorkspace = null;
    }

    _refreshWorkspaceIsolation(force = false, suppressAnimations = false) {
        if (!force &&
            !this._settings.get_boolean('isolate-workspaces') &&
            !this._settings.get_boolean('isolate-monitors')) {
            return;
        }

        this._getPreviews().hideTooltip(false);
        this._getPreviews().hide();
        if (suppressAnimations)
            this._shownInitially = false;
        this._appFolderModel.refreshActivity();
        for (const item of this.getItems()) {
            if (item._taskbarApp && (item._taskbarApp._simpleTaskbarLocation ||
                item._taskbarApp._simpleTaskbarAppFolder))
                continue;
            this.appMenu(item._taskbarButton)?.syncWindowScope();
        }
        this._queueRedisplay();
    }

    closeApp(app, timestamp) {
        if (!this._settings.get_boolean('isolate-workspaces') &&
            !this._settings.get_boolean('isolate-monitors')) {
            app.request_quit();
            return;
        }

        for (const window of this._getInterestingWindows(app)) {
            if (window.get_compositor_private() !== null)
                window.delete(timestamp);
        }
    }

    _windowsForItem(item) {
        return windowsForTaskbarItem(
            item,
            app => this._getInterestingWindows(app)
        );
    }

    _handOverPinnedItems(entries, wantedKeys, animateMembershipChanges) {
        const showLabels = this._showAppLabels();
        if (showLabels && this._settings.get_boolean('windows-xp-theme-enabled'))
            return;

        const animateLabels = showLabels && animateMembershipChanges;
        let positionsPrepared = false;
        for (const entry of entries) {
            if (!entry.isPinnedPrimary || entry.isLauncher ||
                entry.isCombined || this._appButtons.has(entry.key))
                continue;

            for (const [key, item] of this._appButtons) {
                if (wantedKeys.has(key) ||
                    item._taskbarApp !== entry.app ||
                    !item._taskbarIsPinnedPrimary ||
                    item._taskbarIsLauncher ||
                    item._taskbarIsCombinedApp ||
                    Boolean(item._taskbarWindow) === Boolean(entry.window))
                    continue;

                if (animateLabels && !positionsPrepared) {
                    this._prepareItemPositionAnimations();
                    positionsPrepared = true;
                }
                this._getPreviews().removeItem(item);
                this._destroyAppMenu(item._taskbarButton);
                this._appButtons.delete(key);
                this._appButtons.set(entry.key, item);
                this._appItemFactory.bindWindow(item, entry.window);
                this._syncItemLabel(item);
                if (animateLabels && entry.window)
                    this._fadeInLabel(item);
                this._updateHighlightGeometry(item);
                break;
            }
        }
    }

    _fadeInLabel(item) {
        if (!St.Settings.get().enable_animations)
            return;

        const label = item._taskbarLabel;
        label.remove_transition('opacity');
        label.opacity = 0;
        label.ease({
            opacity: 255,
            duration: REFLOW_ANIMATION_TIME,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
        });
    }

    _isPinnedPlaceholder(window, isLauncher, isPinnedPrimary) {
        return !window && (isLauncher || isPinnedPrimary);
    }

    _isPersistentPinned(app) {
        return this._entryModel.isPersistentPinned(app);
    }

    _usePinnedAppLaunchers() {
        return this._entryModel.usePinnedAppLaunchers();
    }

    _pinnedApps() {
        return this._entryModel.pinnedApps();
    }

    _orderedApps(pinnedOnly = false) {
        return this._entryModel.orderedApps(
            pinnedOnly,
            this._combineMode()
        );
    }

    _orderedEntries(pinnedOnly = false) {
        return this._entryModel.orderedEntries(
            pinnedOnly,
            this._combineMode(),
            this._whenFullCombinedApps
        );
    }

    _combineMode() {
        return this._settings.get_string('combine-app-buttons-mode');
    }

    _syncCombineWhenFull() {
        const labelWidth = this._appearanceController.labelMaxWidth();
        const labelWidthChanged = labelWidth !== this._appLabelWidth;
        this._appLabelWidth = labelWidth;
        let combinedAppIds = new Set();
        if (this._combineMode() === 'when-full' &&
            this._availableWidth > 0) {
            const layout = this._calculateWhenFullLayout();
            combinedAppIds = layout.combinedAppIds;
        }

        const combinationChanged = !sameCombinedApps(
            combinedAppIds,
            this._whenFullCombinedApps
        );
        if (!combinationChanged && !labelWidthChanged)
            return {combinationChanged: false, labelWidthChanged: false};

        this._whenFullCombinedApps = combinedAppIds;
        if (labelWidthChanged)
            this._applyCurrentButtonWidths();
        return {combinationChanged, labelWidthChanged};
    }

    _calculateWhenFullLayout() {
        const pinnedApps = this._pinnedApps();
        const apps = this._orderedApps(this._startupSettling);
        const launcherCount = this._usePinnedAppLaunchers()
            ? pinnedApps.length
            : 0;
        const locationEntries = this._settings.isDefaultPanelWindows
            ? [] : this._locationController.getEntries();
        const showLabels = this._showAppLabels();
        const showDesktopLength = this._showDesktopItem
            ? this.getItemLength(this._showDesktopItem)
            : 0;
        const combinedAppIds = combinedAppsForLength({
            appIds: apps.map(app => app.get_id()),
            availableLength: this._availableWidth - showDesktopLength,
            getWindowCount: index => apps[index]._simpleTaskbarAppFolder
                ? 0
                : this._getInterestingWindows(apps[index]).length,
            measureCombinedApps: appIds => this._entriesWidth([
                ...this._entryModel.uncombinedEntries(apps, launcherCount, appIds),
                ...locationEntries,
            ], showLabels),
        });
        return {combinedAppIds};
    }

    _entriesWidth(entries, showLabels) {
        const runningPlace = this._settings.isDefaultPanelWindows ? 'topPanelIconRestRunning' : 'iconRestRunning';
        const referenceLabel = showLabels && [...this._appButtons.values()].find(item =>
            item._taskbarLabel.mapped && !item._taskbarAttentionShown &&
            iconStylePlace(item, this._settings).place === runningPlace)?._taskbarLabel;
        return taskbarEntriesLength(entries, {
            showLabels,
            pinnedSeparatorExtent: groupSeparatorExtent(this._settings,
                this._settings.get_boolean('show-pinned-app-separator')),
            locationSeparatorExtent: groupSeparatorExtent(this._settings,
                this._settings.get_boolean('show-location-separator')),
            locationSpacing: this.getLocationSpacing(),
            measureEntry: (entry, entryShowLabels, pinnedToRunningGap) => {
                const item = this._appButtons.get(entry.key);
                const transitionGap = this._appearanceController.transitionGap(pinnedToRunningGap);
                const iconSpacing = this._appearanceController.iconSpacing(entry.isLauncher, entry.app._simpleTaskbarLocation);
                const running = !entry.app._simpleTaskbarLocation &&
                    (Boolean(entry.window) || (!entry.isLauncher && entry.app.state === Shell.AppState.RUNNING));
                const placeOverride = item ? undefined
                    : running ? runningPlace : 'iconRestIdle';
                const mainExtent = this._appearanceController.itemMainExtent(
                    entry.window,
                    entryShowLabels,
                    item || !entryShowLabels || !(entry.window || entry.isCombined)
                        ? this._appLabelWidth
                        : this._appearanceController.estimatedLabelWidth(entry.window, entry.app, referenceLabel),
                    entry.isCombined,
                    this._iconSize,
                    item ? item._taskbarLabel : null,
                    item,
                    placeOverride
                );
                return {mainExtent, iconSpacing, transitionGap};
            },
        });
    }

    _showAppLabels() {
        return taskbarAppLabelsVisible(this._settings);
    }

    _hasItemsForApp(appId) {
        return [...this._appButtons.values()].some(item =>
            item._taskbarApp.get_id() === appId
        );
    }

    _createAppButton(
        app,
        window = null,
        isLauncher = false,
        isCombined = false,
        isPinnedPrimary = false,
        highlightSettings = undefined
    ) {
        const item = this._appItemFactory.create(
            app,
            window,
            isLauncher,
            isCombined,
            isPinnedPrimary,
            highlightSettings
        );
        // At shutdown the Shell destroys the actors of the bar from C while
        // the extension stays enabled, and the windows that close then change
        // the focus. A destroyed item leaves the items that are synced.
        item.connect('destroy', () => this._forgetDestroyedItem(item));
        return item;
    }

    _forgetDestroyedItem(item) {
        this._appFolderMemberItems?.delete(item);
        for (const [key, value] of this._appButtons ?? []) {
            if (value === item)
                this._appButtons.delete(key);
        }
    }

    _initializeItemAppearance(item) {
        this._syncItemLabel(item);
        this._syncIndicatorVisibility(item);
        this._updateHighlightGeometry(item);
        this._overlayController.syncNotificationBadgeGeometry(item);
        this._overlayController.syncProgressBarGeometry(item);
    }

    _dragIsEnabled(item = null) {
        if (!this._ignoreTaskbarLock &&
            this._settings.get_boolean('taskbar-locked'))
            return false;

        if (item && item._taskbarIsShowDesktop)
            return this._settings.get_boolean('windows-xp-theme-enabled');

        if (!item)
            return true;

        return !item._taskbarApp._simpleTaskbarLocation;
    }

    _resetForGroupingChange() {
        this._shownInitially = false;
        this._getPreviews().hideTooltip(false);
        this._getPreviews().hide();
        return this._syncDragEnabled();
    }

    _syncDragEnabled(force = false) {
        const configuration = [
            this._ignoreTaskbarLock
                ? false
                : this._settings.get_boolean('taskbar-locked'),
            this._settings.get_boolean('windows-xp-theme-enabled'),
            this._combineMode(),
            this._usePinnedAppLaunchers(),
            this._entryModel.hidePinned(),
        ].join(':');
        if (!force && configuration === this._dragEnabled)
            return false;

        this._dragEnabled = configuration;
        const sessionOrder = this._entryModel.sessionOrder;
        const shownInitially = this._shownInitially;
        this._rebuilding = true;
        this._clearAppButtons();
        this._entryModel.setSessionOrder(sessionOrder);
        this._shownInitially = shownInitially;
        this._suppressMembershipAnimation = true;
        this._showDesktopController.syncDraggable();
        this._queueRedisplay();
        return true;
    }

    _syncFileManagerPlaces() {
        this._itemInteractionController.syncFileManagerPlaces(
            this.getItems()
        );
    }

    _destroyAppMenu(button) {
        this._itemInteractionController.destroyButton(button);
    }

    _trackApp(app) {
        if (this._appSignals.has(app))
            return;

        const signal = app._simpleTaskbarLocation
            ? 'changed'
            : 'windows-changed';
        if (!app._simpleTaskbarLocation)
            this._appWindows.set(app, this._getInterestingWindows(app));
        const id = app.connect(signal, () => {
            this._getPreviews().windowsChanged(app);
            if (!app._simpleTaskbarLocation && !this._appWindowsChanged(app))
                return;
            if (this._combineMode() === 'always' &&
                !this._usePinnedAppLaunchers() &&
                this._isPersistentPinned(app)) {
                this.syncButtonStates();
                this.queueIconGeometryUpdate();
                return;
            }
            this._queueRedisplay();
        });
        // The colors a folder takes from its icon follow the member it shows.
        const iconId = app._simpleTaskbarAppFolder
            ? app.connect('icon-app-changed', () => this.syncButtonStates(false))
            : 0;
        this._appSignals.set(app, [id, iconId].filter(Boolean));
    }

    _untrackApp(app) {
        const ids = this._appSignals.get(app);
        if (!ids)
            return;

        ids.forEach(id => app.disconnect(id));
        this._appSignals.delete(app);
        this._appWindows.delete(app);
    }

    _appWindowsChanged(app) {
        const windows = this._getInterestingWindows(app);
        const previous = this._appWindows.get(app);
        this._appWindows.set(app, windows);
        return previous.length !== windows.length ||
            windows.some(window => !previous.includes(window));
    }

    _updateHighlightGeometry(item) {
        this._appearanceController.updateHighlightGeometry(item);
    }

    _highlightHeight() {
        return this._appearanceController.highlightHeight();
    }

    _highlightY() {
        return this._appearanceController.highlightY();
    }

    _highlightInset() {
        return this._appearanceController.highlightInset();
    }

    _updateIndicatorGeometry(item, animate = false) {
        this._appearanceController.updateIndicatorGeometry(item, animate);
    }

    _syncIndicatorColor(item) {
        this._appearanceController.syncIndicatorColor(item);
    }

    _syncHighlight(item) {
        this._appearanceController.syncHighlight(item);
    }

    _animateClick(item) {
        const animation = this._settings.get_string(
            'application-click-animation'
        );
        if (animation === APPLICATION_CLICK_ANIMATION.NONE ||
            animation === APPLICATION_CLICK_ANIMATION.GNOME_ZOOM_OUT ||
            item._taskbarApp._simpleTaskbarLocation) {
            return;
        }

        animateTaskbarIconClick(item, animation);
    }

    _animatePinnedLaunch(item) {
        if (this._settings.get_string(
            'application-click-animation'
        ) === APPLICATION_CLICK_ANIMATION.GNOME_ZOOM_OUT) {
            animatePinnedLaunch(item);
        }
    }

    _syncIndicatorVisibility(item) {
        this._appearanceController.syncIndicatorVisibility(item);
    }

    _buttonWidth(
        window,
        showLabels = this._showAppLabels(),
        labelWidth = this._appLabelWidth,
        isCombined = false
    ) {
        return this._appearanceController.buttonWidth(
            window,
            showLabels,
            labelWidth,
            isCombined
        );
    }

    _labelWidthForButton(window, isCombined = false) {
        return this._appearanceController.labelWidthForButton(
            window,
            isCombined
        );
    }

    _buttonContentHeight() {
        return this._appearanceController.buttonContentHeight();
    }

    _syncLauncherIconPosition(item) {
        this._appearanceController.syncLauncherIconPosition(item);
    }

    _itemSlotWidth(
        window,
        isLauncher = false,
        pinnedToRunningGap = false,
        isCombined = false,
        trailing = false
    ) {
        return this._appearanceController.itemSlotWidth(
            window,
            isLauncher,
            pinnedToRunningGap,
            isCombined,
            trailing
        );
    }

    _applyCurrentButtonWidths() {
        this._appearanceController.applyCurrentButtonWidths();
    }

    _syncItemLabel(item) {
        this._appearanceController.syncItemLabel(item);
    }

    _syncLabelSettings() {
        for (const item of this._appItems())
            this._syncItemLabel(item);

        const {combinationChanged, labelWidthChanged} =
            this._syncCombineWhenFull();
        if (!labelWidthChanged)
            this._applyCurrentButtonWidths();
        if (combinationChanged)
            this._resetForGroupingChange();
        this._queueRedisplay();
        this.queueIconGeometryUpdate();
    }
}
