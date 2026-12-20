// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Graphene from 'gi://Graphene';
import Meta from 'gi://Meta';
import Pango from 'gi://Pango';
import Shell from 'gi://Shell';
import St from 'gi://St';

import * as DND from 'resource:///org/gnome/shell/ui/dnd.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {dispatchItemButtonPress} from '../inputUtils.js';
import {
    closePopupMenu,
    pinnedPopupSource,
    popupActorContains,
    restingStagePosition,
    taskbarItemMenusContain,
} from '../popupMenuUtils.js';
import {panelPosition} from '../shared/panelPositionUtils.js';
import {knownFolderLayout} from '../shared/pinnedItemFormat.js';
import {
    GLOBAL_POPUP_STYLE_KEYS,
    POPUP_STYLE_SCOPES,
    popupStyleOverrideKeys,
} from '../shared/popupStyleSettings.js';
import {withThemedSiblings} from '../shared/themedKeys.js';
import {
    registerHighlightClone,
    unregisterHighlightClone,
} from '../panel/highlightCloneRegistry.js';
import {holdShapeRedraws} from '../panel/nativeBlurClipEffect.js';
import {fadeBlursWith} from '../panel/nativeBlurSurface.js';
import {PopupBlurSurface} from '../panel/popupBlurSurface.js';
import {defaultPopupStyle, popupPadding, resolvePopupStyle} from '../panel/popupSurfaceStyle.js';
import {FOLDER_TITLE_RADIUS_KEY} from '../shared/cornerRadius.js';
import {connectElementStyles} from '../shared/elementStyle.js';
import {FOLDER_TITLE_PADDING_KEY} from '../shared/stylePadding.js';
import {syncTitleStyle} from '../windowSwitching/windowThumbnailStyle.js';
import {followIconClickTarget} from './taskbarClickAnimation.js';
import {TaskbarCloneHighlight} from './taskbarCloneHighlight.js';
import {
    connectPanelThemeChanged,
    disconnectPanelThemeChanged,
    panelUsesLightTheme,
} from '../themeUtils.js';
import {gridSpacing, POPUP_SPACING_KEYS, popupLengthStyle, spacingStyle} from '../shared/popupSpacing.js';
import {appendStyle} from '../shared/styleUtils.js';
import {animatePopupIn, animatePopupOut} from './popupAnimation.js';
import {
    APP_ICON_HOVER_ANIMATION,
    FOLDER_HOVER_ANIMATION_SETTINGS,
    FOLDER_HOVER_ANIMATION_TYPE_KEY,
    hoverAnimationProfile,
} from '../shared/applicationAnimations.js';
import {folderHoverTargets} from '../shared/folderHoverAnimation.js';
import {
    applySmoothedProperties,
    MAGNIFY_EPSILON,
    TaskbarHoverAnimationSmoothing,
} from './taskbarHoverAnimationUtils.js';

// The timeline only paces the frames; it repeats until Magnify settles.
const HOVER_FRAMES_DURATION = 1000;

const POPUP_SETTING_KEYS = Object.freeze([
    'icon-size',
    'app-folder-popup-layout',
    'app-folder-popup-gap',
    'app-folder-popup-columns',
    'app-folder-popup-icon-size',
    FOLDER_HOVER_ANIMATION_TYPE_KEY,
    ...Object.values(FOLDER_HOVER_ANIMATION_SETTINGS),
    'app-folder-popup-show-app-names',
    'app-folder-popup-show-folder-name',
    POPUP_SPACING_KEYS.folderPopup.padding,
    POPUP_SPACING_KEYS.folderPopup.spacing,
    POPUP_SPACING_KEYS.folderPopup.vertical,
]);
const STYLE_SETTING_KEYS = Object.freeze(withThemedSiblings([
    ...popupStyleOverrideKeys(POPUP_STYLE_SCOPES.folderPopup),
    ...GLOBAL_POPUP_STYLE_KEYS,
]));
const FOLDER_TITLE_PLACE = 'folderPopupTitle';
const POPUP_MARGIN = 8;
const GRID_MAX_COLUMNS = 4;
const GRID_CELL_MIN_WIDTH = 84;
const GRID_CELL_PADDING = 16;
const LIST_MIN_WIDTH = 220;
const SCROLL_MIN_HEIGHT = 48;
const HOVER_CLOSE_DELAY = 300;

// A magnified folder icon receives input through a clone of its slot.
function isOnItem(item, target) {
    return Boolean(target) && (item.contains(target) ||
        (target instanceof Clutter.Clone && Boolean(target.source) &&
            item.contains(target.source)));
}

function pointerIsOnItem(item) {
    const [x, y] = global.get_pointer();
    return isOnItem(item,
        global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, x, y));
}

export class TaskbarAppFolderPopupController {
    constructor({settings, taskbarController, getPreviewController}) {
        this._settings = settings;
        this._taskbarController = taskbarController;
        this._getPreviewController = getPreviewController;
        this._surface = null;
        this._closingSurfaces = new Set();
        this._destroyIdleId = 0;
        this._rebuildId = 0;
        this._positionLaterId = 0;
        this._grab = null;
        this._followLaterId = 0;
        this._followStill = 0;
        this._raisedLaterId = 0;
        this._reopening = false;
        this._hoverHold = null;
        // The copies above member previews whose primary press a click
        // action used, so their release does not activate the member.
        this._consumedCopyPresses = new WeakSet();
    }

    get isOpen() {
        return Boolean(this._surface);
    }

    // The folder whose popup is open.
    get openFolderItem() {
        return this._surface?.sourceItem ?? null;
    }

    get isHoverOpened() {
        return Boolean(this._surface?.hoverOpened);
    }

    toggle(item, interactionItem = item) {
        const surface = this._surface;
        if (surface?.sourceItem === item &&
            (surface.hoverOpened || surface.pinOnToggle)) {
            // The first click on a hover-opened popup keeps it open.
            surface.pinOnToggle = false;
            this._pin(surface);
        } else if (surface?.sourceItem === item)
            this.close();
        else
            this.open(item, interactionItem);
    }

    openOnHover(item, interactionItem = item) {
        if (this._surface?.sourceItem === item || this._hoverHold?.item === item)
            return;

        this.open(item, interactionItem, true);
        if (this._surface?.sourceItem === item)
            this._surface.hoverOpened = true;
    }

    open(item, interactionItem = item, fromHover = false) {
        const anchor = pinnedPopupSource(
            interactionItem?.get_stage() ? interactionItem : item
        );
        this._open(item, (fromHover &&
            this._taskbarController.getHoverAnimationIconRect(item)) || {
            x: anchor.x,
            y: anchor.y,
            width: anchor.width,
            height: anchor.height,
        }, true);
    }

    _open(item, anchorRect, animate) {
        if (this._taskbarController.isDragging)
            return;

        const folderApp = item._taskbarApp;
        if (!folderApp?._simpleTaskbarAppFolder ||
            folderApp.getMemberApps().length === 0)
            return;

        if (this._surface)
            this.close(false);

        const previews = this._getPreviewController();
        previews.hideTooltip(false);
        previews.hide();
        const surface = {
            sourceItem: item,
            folderApp,
            anchorRect,
            monitor: Main.layoutManager.findMonitorForActor(item) ??
                Main.layoutManager.primaryMonitor,
            wrapper: null,
            content: null,
            overlay: null,
            raised: new Map(),
            hoverLaterId: 0,
            hoverFrames: null,
            hoverSmoothing: null,
            hoverPending: false,
            hoverTargets: null,
            hoverHovered: null,
            heldMember: null,
            raisedPress: null,
            blur: null,
            scrollView: null,
            members: [],
            name: folderApp.get_name(),
            dragging: false,
            dragDraggable: null,
            dragItem: null,
            dragMonitor: null,
            dragCancelled: false,
            hoverOpened: false,
            pinOnToggle: false,
            hoverCloseId: 0,
            aborting: false,
            slotRects: null,
            committed: false,
            closed: false,
            lastSize: null,
            pinId: 0,
        };
        this._surface = surface;
        this._syncIconHighlight(surface);
        this._buildSurface(surface);
        this._positionSurface(surface);
        this._followAnchor(surface);
        this._syncIconTop(surface);
        if (animate)
            this._animateIn(surface);

        this._grab = Main.pushModal(global.stage, {
            actionMode: Shell.ActionMode.POPUP,
        });
        surface.wrapper.grab_key_focus();
        this._connectOpenSignals(surface);
        this._taskbarController.setHoverAnimationPopupLock(
            item,
            // The preview and the menu of a member open beyond the popup; the
            // folder icon keeps its animation while the pointer is in the
            // preview and while the menu is open.
            (x, y) => this.isPointerInPopupRegion(x, y) ||
                this._getPreviewController().isPointerInMemberPreview() ||
                this._memberMenuOpen(surface),
            surface.wrapper
        );
        this._taskbarController.syncAttention();
    }

    // Closes the popup once the click animation of its member has played:
    // the member is drawn above the popup box meanwhile, and the window the
    // click focuses does not close the popup before. The keyboard and the
    // pointer go to that window at once, and the members keep their look.
    closeAfterClick(item, duration) {
        const surface = this._surface;
        if (!surface || !duration || !surface.overlay ||
            !surface.members.some(member => member.item === item)) {
            this.close();
            return;
        }
        if (surface.clickCloseId)
            return;

        const raised = surface.raised.get(item);
        const entry = raised ?? this._raiseMember(surface, item);
        if (!raised)
            entry.hovered = false;
        entry.clicked = true;
        if (this._grab) {
            Main.popModal(this._grab);
            this._grab = null;
        }
        surface.wrapper.reactive = false;
        Shell.util_set_hidden_from_pick(surface.wrapper, true);
        surface.clickCloseId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, duration, () => {
            surface.clickCloseId = 0;
            if (this._surface === surface)
                this.close();
            return GLib.SOURCE_REMOVE;
        });
    }

    close(animate = true) {
        const surface = this._surface;
        if (!surface)
            return;

        this._surface = null;
        for (const id of ['clickCloseId', 'focusCloseId']) {
            if (surface[id])
                GLib.Source.remove(surface[id]);
            surface[id] = 0;
        }
        this._clearHoverClose(surface);
        this._disconnectOpenSignals(surface);
        this._setIconHighlightSuppressed(surface, false);
        this._releaseIconHighlightPin(surface);
        this._taskbarController.syncAttention();
        if (!this._reopening && pointerIsOnItem(surface.sourceItem))
            this._holdHoverOpen(surface.sourceItem);
        if (this._grab) {
            Main.popModal(this._grab);
            this._grab = null;
        }
        this._clearRebuild();
        this._clearFollow();
        this._clearRaisedSync();
        if (surface.hoverLaterId)
            global.compositor.get_laters().remove(surface.hoverLaterId);
        this._stopHoverFrames(surface);
        if (!this._reopening)
            this._taskbarController.clearHoverAnimationPopupLock();
        // A popup that closes after the pointer moved on must not take the
        // preview or tooltip of the icon now under the pointer with it.
        const previews = this._getPreviewController();
        if (!surface.hoverOpened || previews.currentItem === surface.sourceItem)
            previews.hide();
        if (!surface.hoverOpened || previews.tooltipItem === surface.sourceItem)
            previews.hideTooltip(false);
        for (const {item} of surface.members) {
            const menu = this._taskbarController.appMenu(item._taskbarButton);
            if (menu?.isOpen)
                closePopupMenu(menu, false);
        }
        surface.wrapper.reactive = false;
        Shell.util_set_hidden_from_pick(surface.wrapper, true);
        this._closingSurfaces.add(surface);
        this._animateOut(surface, animate, () => {
            if (surface.destroyed)
                return;

            surface.closed = true;
            this._queueDestroy();
        });
    }

    destroy() {
        this.close(false);
        this._releaseHoverOpen();
        if (this._destroyIdleId) {
            GLib.Source.remove(this._destroyIdleId);
            this._destroyIdleId = 0;
        }
        if (this._positionLaterId) {
            global.compositor.get_laters().remove(this._positionLaterId);
            this._positionLaterId = 0;
        }
        this._clearRebuild();
        this._clearFollow();
        this._clearRaisedSync();
        for (const surface of [...this._closingSurfaces])
            this._destroySurface(surface);
        this._closingSurfaces = null;
        this._getPreviewController = null;
        this._taskbarController = null;
        this._settings = null;
    }

    _connectOpenSignals(surface) {
        // Dragging the folder icon itself moves the folder, so its popup goes
        // away like it does for any other press elsewhere.
        surface.dragBeginListener = item => {
            if (item === surface.sourceItem)
                this.close(false);
        };
        this._taskbarController.addDragBeginListener(surface.dragBeginListener);
        global.stage.connectObject('captured-event', (_stage, event) =>
            this._onCapturedEvent(surface, event), this);
        Main.overview.connectObject('showing', () => this.close(), this);
        global.display.connectObject(
            'notify::focus-window',
            () => {
                // A clicked member focuses its window before it asks for
                // its click animation, which then keeps the popup.
                surface.focusCloseId ||= GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
                    surface.focusCloseId = 0;
                    if (this._surface === surface && !surface.clickCloseId)
                        this.close();
                    return GLib.SOURCE_REMOVE;
                });
            },
            this
        );
        this._taskbarController.getAppFolderModel().connectObject(
            'changed',
            () => this._onModelChanged(surface),
            this
        );
        surface.folderApp.connectObject(
            'changed',
            () => this._onFolderChanged(surface),
            this
        );
        surface.sourceItem.connectObject(
            'destroy',
            () => this.close(false),
            this
        );
        for (const key of POPUP_SETTING_KEYS) {
            this._settings.connectObject(
                `changed::${key}`,
                () => this._queueRebuild(),
                this
            );
        }
        connectPanelThemeChanged(this._settings, () => this._syncStyle(surface), this);
        this._settings.connectObject(
            'changed::app-folder-keep-icon-highlight',
            () => this._syncIconHighlight(surface),
            this
        );
        for (const key of STYLE_SETTING_KEYS) {
            this._settings.connectObject(
                `changed::${key}`,
                () => this._syncStyle(surface),
                this
            );
        }
        connectElementStyles(this._settings, [FOLDER_TITLE_PLACE], () => this._syncStyle(surface), this);
    }

    _disconnectOpenSignals(surface) {
        this._taskbarController.removeDragBeginListener(
            surface.dragBeginListener
        );
        surface.dragBeginListener = null;
        global.stage.disconnectObject(this);
        Main.overview.disconnectObject(this);
        global.display.disconnectObject(this);
        disconnectPanelThemeChanged(this);
        this._settings.disconnectObject(this);
        this._taskbarController.getAppFolderModel().disconnectObject(this);
        surface.folderApp.disconnectObject(this);
        surface.sourceItem.disconnectObject(this);
    }

    // The folder icon keeps its hover highlight for as long as the popup is
    // open, also with the pointer inside the popup. Other code removes the
    // pseudo class when the pointer leaves, so it is put back.
    _syncIconHighlight(surface) {
        const item = surface.sourceItem;
        const keep = this._settings.get_boolean('app-folder-keep-icon-highlight');
        this._setIconHighlightSuppressed(surface, !keep);
        if (!item || Boolean(surface.pinId) === keep)
            return;

        if (keep) {
            surface.pinId = item.connect('notify::pseudo-class', () => {
                if (!item.has_style_pseudo_class('hover'))
                    item.add_style_pseudo_class('hover');
            });
            item.add_style_pseudo_class('hover');
        } else {
            this._releaseIconHighlightPin(surface);
        }
    }

    _releaseIconHighlightPin(surface) {
        const item = surface.sourceItem;
        if (!surface.pinId)
            return;

        item.disconnect(surface.pinId);
        surface.pinId = 0;
        if (item.get_stage() && !item.hover &&
            this._getPreviewController().hoverItem !== item)
            item.remove_style_pseudo_class('hover');
    }

    _setIconHighlightSuppressed(surface, suppressed) {
        const item = surface.sourceItem;
        if (!item || Boolean(item._taskbarHighlightSuppressed) === suppressed)
            return;

        item._taskbarHighlightSuppressed = suppressed;
        if (item.get_stage())
            this._taskbarController.syncAppFolderMemberHighlight(item);
    }

    // A reorder made in the popup already shows the new order, so only other
    // changes need the popup to be rebuilt.
    _onFolderChanged(surface) {
        const ids = surface.folderApp.getMemberIds();
        if (surface.name === surface.folderApp.get_name() &&
            ids.length === surface.members.length &&
            surface.members.every(({item}, index) =>
                item._taskbarApp.get_id() === ids[index]))
            return;

        this._queueRebuild();
    }

    _onModelChanged(surface) {
        const folder = this._taskbarController.getAppFolderModel()
            .getFolder(surface.folderApp.folderId);
        if (!folder || folder.apps.length < 2)
            this.close();
    }

    _onCapturedEvent(surface, event) {
        const type = event.type();
        if (type === Clutter.EventType.KEY_PRESS &&
            event.get_key_symbol() === Clutter.KEY_Escape) {
            if (surface.dragItem || this._memberMenuOpen(surface))
                return Clutter.EVENT_PROPAGATE;

            this.close();
            return Clutter.EVENT_STOP;
        }

        const raisedResult = this._routeRaisedMemberInput(surface, event);
        if (raisedResult !== null)
            return raisedResult;

        if (type === Clutter.EventType.MOTION) {
            this._syncMemberPointer(surface);
            this._resumeFollow(surface);
            this._taskbarController.syncHoverAnimationPopupLock();
        }

        if (surface.hoverOpened &&
            (type === Clutter.EventType.MOTION ||
                type === Clutter.EventType.LEAVE)) {
            this._syncHoverClose(surface, event);
            return Clutter.EVENT_PROPAGATE;
        }

        if (type !== Clutter.EventType.BUTTON_PRESS &&
            type !== Clutter.EventType.TOUCH_BEGIN)
            return Clutter.EVENT_PROPAGATE;

        const target = global.stage.get_event_actor(event);
        surface.pinOnToggle = false;
        // The padding of the folder's slot is not clickable, so a press there
        // would only pin the popup without doing anything.
        if (target !== surface.sourceItem && this._targetIsInside(surface, target)) {
            // A right click only opens the menu of a member. A popup opened
            // by hovering stays while the menu is open and closes again once
            // the pointer is away after it closes.
            if (type === Clutter.EventType.BUTTON_PRESS &&
                event.get_button() === Clutter.BUTTON_SECONDARY)
                return Clutter.EVENT_PROPAGATE;

            // A press shows the user means to use the popup, so it stays.
            surface.pinOnToggle = surface.hoverOpened &&
                !(surface.wrapper === target ||
                    surface.wrapper.contains(target));
            this._pin(surface);
            return Clutter.EVENT_PROPAGATE;
        }

        this.close();
        return Clutter.EVENT_PROPAGATE;
    }

    // A popup that closes with the pointer on its folder icon, after a click
    // on the icon or Escape, opens on hover again only once the pointer has
    // left the icon. Grabs and the magnified clone of the icon also unset its
    // hover while the pointer stays on it.
    _holdHoverOpen(item) {
        this._releaseHoverOpen();
        this._hoverHold = {
            item,
            ids: [
                item.connect('notify::hover', () => {
                    if (!pointerIsOnItem(item))
                        this._releaseHoverOpen();
                }),
                item.connect('destroy', () => this._releaseHoverOpen()),
            ],
        };
    }

    _releaseHoverOpen() {
        const hold = this._hoverHold;
        if (!hold)
            return;

        this._hoverHold = null;
        for (const id of hold.ids)
            hold.item.disconnect(id);
    }

    // The first click on a hover-opened popup keeps it open.
    _pin(surface) {
        if (!surface.hoverOpened)
            return;

        surface.hoverOpened = false;
        this._clearHoverClose(surface);
    }

    _memberMenuOpen(surface) {
        return surface.members.some(({item}) => this._taskbarController.appMenu(item._taskbarButton)?.isOpen);
    }

    // After the menu of a member closes, a popup opened by hovering closes
    // shortly unless the pointer is back on the folder icon or the popup.
    syncHoverCloseAfterMenu() {
        const surface = this._surface;
        if (!surface?.hoverOpened || this._memberMenuOpen(surface))
            return;

        const [x, y] = global.get_pointer();
        if (this.isPointerInPopupRegion(x, y))
            this._clearHoverClose(surface);
        else
            this._scheduleHoverClose(surface);
    }

    // A popup opened by hovering closes shortly after the pointer has left
    // the folder icon, the gap to the popup and the popup, but not while the
    // menu of a member is open.
    _syncHoverClose(surface, event) {
        const [x, y] = event.get_coords();
        const inside = surface.dragItem || this._memberMenuOpen(surface) ||
            (event.type() === Clutter.EventType.MOTION &&
                (this.isPointerInPopupRegion(x, y) ||
                    this._targetIsInside(
                        surface,
                        global.stage.get_event_actor(event)
                    )));
        if (inside)
            this._clearHoverClose(surface);
        else
            this._scheduleHoverClose(surface);
    }

    _scheduleHoverClose(surface) {
        if (surface.hoverCloseId)
            return;

        surface.hoverCloseId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            HOVER_CLOSE_DELAY,
            () => {
                surface.hoverCloseId = 0;
                if (this._surface === surface)
                    this.close();
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    _clearHoverClose(surface) {
        if (surface.hoverCloseId)
            GLib.Source.remove(surface.hoverCloseId);
        surface.hoverCloseId = 0;
    }

    // Presses on the folder icon count as inside, so the click that follows
    // toggles the popup closed instead of closing and reopening it.
    _targetIsInside(surface, target) {
        if (!target)
            return false;

        // The volume bubble of a member preview opens outside its menu.
        if (popupActorContains(surface.wrapper, target) || isOnItem(surface.sourceItem, target) ||
            this._getPreviewController().volumePopoverContains(target))
            return true;

        for (const {item} of surface.members) {
            if (taskbarItemMenusContain(this._itemMenus(item._taskbarButton), target, true))
                return true;
        }
        return false;
    }

    _itemMenus(button) {
        return [this._taskbarController.appMenu(button), this._taskbarController.previewMenu(button)];
    }

    _buildSurface(surface) {
        const folderApp = surface.folderApp;
        // A folder can have its own layout, which overrides the setting.
        const layout = knownFolderLayout(this._taskbarController.getAppFolderModel()
            .getFolder(folderApp.folderId)?.layout) ||
            this._settings.get_string('app-folder-popup-layout');
        surface.layout = layout;
        surface.hoverType = this._settings.get_string(FOLDER_HOVER_ANIMATION_TYPE_KEY);
        surface.hoverProfile = hoverAnimationProfile(this._settings,
            FOLDER_HOVER_ANIMATION_SETTINGS, surface.hoverType);
        surface.iconScale =
            this._settings.get_int('app-folder-popup-icon-size') / 100;
        surface.showAppNames = this._settings.get_boolean(
            'app-folder-popup-show-app-names'
        );
        surface.wrapper = new St.Widget({
            style_class: 'simple-taskbar-app-folder-popup',
            layout_manager: new Clutter.BinLayout(),
            reactive: true,
            accessible_name: folderApp.get_name(),
        });
        surface.content = new St.BoxLayout({
            style_class: 'simple-taskbar-app-folder-popup-content ' +
                `simple-taskbar-app-folder-popup-${layout}`,
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
            y_expand: true,
        });
        if (!surface.showAppNames) {
            surface.content.add_style_class_name(
                'simple-taskbar-app-folder-popup-names-hidden'
            );
        }
        if (this._settings.get_boolean('app-folder-popup-show-folder-name')) {
            const header = new St.Label({
                style_class: 'simple-taskbar-app-folder-popup-header',
                text: folderApp.get_name(),
                x_align: layout === 'grid'
                    ? Clutter.ActorAlign.CENTER
                    : Clutter.ActorAlign.START,
            });
            header.clutter_text.ellipsize = Pango.EllipsizeMode.END;
            surface.content.add_child(header);
            surface.header = header;
        }
        const spacing = gridSpacing(this._settings, POPUP_SPACING_KEYS.folderPopup);
        const list = new St.BoxLayout({
            style_class: 'simple-taskbar-app-folder-popup-list',
            style: spacingStyle(layout === 'grid' ? spacing.vertical : spacing.horizontal),
            orientation: Clutter.Orientation.VERTICAL,
        });
        surface.scrollView = new St.ScrollView({
            style_class: 'simple-taskbar-app-folder-popup-scroll',
            hscrollbar_policy: St.PolicyType.NEVER,
            vscrollbar_policy: St.PolicyType.AUTOMATIC,
            overlay_scrollbars: true,
            enable_mouse_scrolling: true,
            child: list,
        });
        surface.content.add_child(surface.scrollView);
        surface.wrapper.add_child(surface.content);
        // A hovered application is drawn here, above the scroll view's clip
        // and above its neighbours.
        surface.overlay = new Clutter.Actor({
            layout_manager: new Clutter.FixedLayout(),
            x_expand: true,
            y_expand: true,
            reactive: false,
        });
        surface.wrapper.add_child(surface.overlay);
        surface.wrapper._delegate = {
            acceptDrop: source => this._acceptMemberDrop(surface, source),
        };
        fadeBlursWith(surface.wrapper);
        Main.uiGroup.add_child(surface.wrapper);
        this._syncStyle(surface);

        const apps = folderApp.getMemberApps();
        for (const app of apps) {
            const item = this._taskbarController.createAppFolderMemberItem(
                app,
                folderApp
            );
            item.show(false);
            this._scaleMemberIcon(surface, item);
            item._taskbarAppFolderPopupActor = () => surface.wrapper;
            item._taskbarAppFolderBadgeOverlay = surface.overlay;
            item._taskbarAppFolderAttachCopy = clone =>
                this._attachMemberCopy(surface, item, clone);
            item._taskbarAppFolderIconRect = () =>
                this._memberIconRect(surface, item);
            item._taskbarAppFolderTopSource = () => {
                const entry = surface.raised.get(item);
                // The raised clone already shows the icon in the overlay; a
                // separate top clone would duplicate it.
                if (entry)
                    return null;

                const source = item._taskbarIconContainer;
                return surface === this._surface && source?.get_stage() ? source : null;
            };
            item._taskbarAppFolderTooltipRect = () =>
                this._memberTooltipRect(surface, item);
            item._taskbarAppFolderReleaseHover = () => {
                const member = surface.members.find(entry => entry.item === item);
                if (member)
                    this._syncHoverAnimation(surface);
            };
            const cell = this._createCell(surface, item, app);
            surface.members.push({
                item,
                cell,
                dragSignals: this._connectMemberDrag(surface, item),
            });
        }
        this._taskbarController.syncAppFolderMemberOverlays();
        this._layoutCells(surface, list);
        const queueRaisedSync = () => this._queueRaisedSync(surface);
        for (const actor of [surface.content, surface.scrollView, list])
            actor.connect('notify::allocation', queueRaisedSync);
        for (const adjustment of [surface.scrollView.hadjustment, surface.scrollView.vadjustment])
            adjustment.connectObject('notify::value', queueRaisedSync, surface.wrapper);
        for (const {item, cell} of surface.members) {
            for (let actor = item._taskbarSlot; actor && actor !== cell; actor = actor.get_parent())
                actor.connect('notify::allocation', queueRaisedSync);
            cell.connect('notify::allocation', queueRaisedSync);
        }
        surface.wrapper.connectObject('notify::allocation', () => {
            queueRaisedSync();
            const box = surface.wrapper.allocation;
            const size = `${Math.round(box.get_width())}x` +
                `${Math.round(box.get_height())}`;
            if (surface.lastSize !== null && surface.lastSize !== size)
                this._queuePosition();
            surface.lastSize = size;
        }, this);
    }

    _createCell(surface, item, app) {
        const grid = surface.layout === 'grid';
        const cell = new St.BoxLayout({
            style_class: grid
                ? 'simple-taskbar-app-folder-popup-cell'
                : 'simple-taskbar-app-folder-popup-row',
            orientation: grid
                ? Clutter.Orientation.VERTICAL
                : Clutter.Orientation.HORIZONTAL,
            reactive: true,
            track_hover: true,
            x_expand: !grid,
        });
        const content = this._memberContent(surface, item);
        content.x_align = Clutter.ActorAlign.CENTER;
        content.y_align = Clutter.ActorAlign.CENTER;
        cell.add_child(content);
        if (surface.showAppNames) {
            const label = new St.Label({
                style_class: 'simple-taskbar-app-folder-popup-label',
                style: (item._taskbarAttentionTextCss ?? item._taskbarStateTextCss) || null,
                text: app.get_name(),
                x_align: grid
                    ? Clutter.ActorAlign.CENTER
                    : Clutter.ActorAlign.START,
                y_align: Clutter.ActorAlign.CENTER,
                x_expand: true,
            });
            label.clutter_text.ellipsize = Pango.EllipsizeMode.END;
            cell.add_child(label);
            item._taskbarFolderLabel = label;
        }

        let pressed = false;
        cell.connect('button-press-event', (_actor, event) => {
            if (item.contains(global.stage.get_event_actor(event)))
                return Clutter.EVENT_PROPAGATE;

            const result = dispatchItemButtonPress(event, {
                modifierClick: actionKey =>
                    this._taskbarController.handleItemModifierClick(
                        item,
                        actionKey
                    ),
                middleClick: shifted =>
                    this._taskbarController.handleItemMiddleClick(
                        item,
                        shifted
                    ),
                secondaryClick: () =>
                    this._taskbarController.popupItemMenu(item),
            });
            pressed = result === Clutter.EVENT_PROPAGATE &&
                event.get_button() === Clutter.BUTTON_PRIMARY;
            if (pressed) {
                item._taskbarFolderCellPressed = true;
                this._taskbarController.syncAppFolderMemberHighlight(item);
            }
            return pressed ? Clutter.EVENT_STOP : result;
        });
        cell.connect('button-release-event', (_actor, event) => {
            if (!pressed || event.get_button() !== Clutter.BUTTON_PRIMARY)
                return Clutter.EVENT_PROPAGATE;

            pressed = false;
            item._taskbarFolderCellPressed = false;
            this._taskbarController.syncAppFolderMemberHighlight(item);
            if (cell.hover)
                this._taskbarController.activateItem(item);
            return Clutter.EVENT_STOP;
        });
        // The whole cell counts as the item's hover area, so moving onto the
        // label keeps its tooltip or preview. A list row is highlighted as a
        // whole, so its icon does not get a highlight of its own.
        item.track_hover = false;
        item._taskbarHoverHighlightHidden = !grid;
        item._taskbarFocusHighlightHidden = false;
        this._taskbarController.syncAppFolderMemberHighlight(item);
        cell.connect('notify::hover', () => {
            item._taskbarFolderCellPressed = pressed && cell.hover;
            this._syncMemberPointer(surface, item);
        });
        return cell;
    }

    _layoutCells(surface, list) {
        const cells = surface.members.map(({cell}) => cell);
        surface.list = list;
        if (surface.layout !== 'grid') {
            for (const cell of cells)
                list.add_child(cell);
            this._sizeMemberHolders(surface);
            if (surface.showAppNames)
                surface.scrollView.set_style(`min-width: ${LIST_MIN_WIDTH}px;`);
            return;
        }

        const customColumns = this._settings.get_int('app-folder-popup-columns');
        this._arrangeGrid(surface, customColumns > 0
            ? Math.min(customColumns, cells.length)
            : Math.min(GRID_MAX_COLUMNS, Math.ceil(Math.sqrt(cells.length))));
        this._sizeMemberHolders(surface);
        if (!surface.showAppNames)
            return;

        const itemWidth = Math.max(
            0,
            ...surface.members.map(({cell}) =>
                cell.get_first_child().get_preferred_width(-1)[1])
        );
        const cellWidth = Math.max(
            GRID_CELL_MIN_WIDTH,
            Math.ceil(itemWidth + GRID_CELL_PADDING)
        );
        for (const cell of cells)
            cell.width = cellWidth;
    }

    _arrangeGrid(surface, columns) {
        const list = surface.list;
        for (const row of list.get_children()) {
            for (const cell of row.get_children())
                row.remove_child(cell);
            row.destroy();
        }
        surface.columns = columns;
        const style = spacingStyle(gridSpacing(this._settings, POPUP_SPACING_KEYS.folderPopup).horizontal);
        let row = null;
        surface.members.forEach(({cell}, index) => {
            if (index % columns === 0) {
                row = new St.BoxLayout({
                    style_class: 'simple-taskbar-app-folder-popup-grid-row',
                    style,
                });
                row.connect('notify::allocation', () => this._queueRaisedSync(surface));
                list.add_child(row);
            }
            row.add_child(cell);
        });
    }

    _syncStyle(surface) {
        const light = panelUsesLightTheme(this._settings);
        const scope = POPUP_STYLE_SCOPES.folderPopup;
        let resolved = resolvePopupStyle(this._settings, scope, light, {actor: surface.content});
        if (!resolved.style)
            resolved = defaultPopupStyle(this._settings, scope, light, {actor: surface.content});
        this._syncTheme(surface, light, (resolved.style ?? '') + resolved.shape);
        this._syncBlur(surface, resolved.blur);
        if (surface.header) {
            syncTitleStyle(this._settings, surface.header, FOLDER_TITLE_PLACE,
                {radiusKey: FOLDER_TITLE_RADIUS_KEY, paddingKey: FOLDER_TITLE_PADDING_KEY});
        }
    }

    _syncTheme(surface, light, css) {
        surface.wrapper.remove_style_class_name(
            light
                ? 'simple-taskbar-app-folder-popup-dark'
                : 'simple-taskbar-app-folder-popup-light'
        );
        surface.wrapper.add_style_class_name(
            light
                ? 'simple-taskbar-app-folder-popup-light'
                : 'simple-taskbar-app-folder-popup-dark'
        );
        // Without a custom border colour the stylesheet keeps the theme border.
        // The padding of a style part, already in the CSS, wins.
        const padding = popupPadding(this._settings, POPUP_STYLE_SCOPES.folderPopup)
            ? ''
            : popupLengthStyle(this._settings, POPUP_SPACING_KEYS.folderPopup.padding, 'padding');
        surface.content.set_style(padding ? appendStyle(css, padding) : css);
    }

    _syncBlur(surface, blur) {
        if (!blur) {
            this._destroyBlur(surface);
            return;
        }

        if (!surface.blur) {
            surface.blur = new PopupBlurSurface({
                target: surface.content,
                getMonitorIndex: () => surface.monitor.index,
            });
            surface.blur.enable();
        }
        surface.blur.update(blur);
    }

    _destroyBlur(surface) {
        surface.blur?.destroy();
        surface.blur = null;
    }

    _positionSurface(surface) {
        const wrapper = surface.wrapper;
        const rect = surface.anchorRect;
        const workArea = Main.layoutManager.getWorkAreaForMonitor(
            surface.monitor.index
        );
        const position = panelPosition(this._settings);
        const gap = this._settings.get_int('app-folder-popup-gap');
        // The side next to the panel has no margin, so a small distance from
        // the icon is not pushed out by the clamp, and a negative one lets
        // the popup reach over the panel.
        const margin = side => side === position ? Math.min(0, gap) : POPUP_MARGIN;
        const left = workArea.x + margin('left');
        const top = workArea.y + margin('top');
        const right = workArea.x + workArea.width - margin('right');
        const bottom = workArea.y + workArea.height - margin('bottom');
        let maxWidth = right - left;
        let maxHeight = bottom - top;
        if (position === 'bottom')
            maxHeight = Math.min(maxHeight, rect.y - gap - top);
        else if (position === 'top')
            maxHeight = Math.min(maxHeight, bottom - (rect.y + rect.height + gap));
        else if (position === 'left')
            maxWidth = Math.min(maxWidth, right - (rect.x + rect.width + gap));
        else
            maxWidth = Math.min(maxWidth, rect.x - gap - left);

        const scrollView = surface.scrollView;
        scrollView.height = -1;
        wrapper.width = -1;
        if (surface.layout === 'grid') {
            const chrome = [wrapper, surface.content, surface.scrollView]
                .map(actor => actor.get_theme_node())
                .reduce((total, node) => total +
                    node.get_horizontal_padding() +
                    node.get_border_width(St.Side.LEFT) +
                    node.get_border_width(St.Side.RIGHT), 0);
            while (surface.columns > 1 &&
                surface.list.get_preferred_width(-1)[1] + chrome > maxWidth)
                this._arrangeGrid(surface, surface.columns - 1);
        }
        const [, naturalHeight] = wrapper.get_preferred_height(-1);
        if (naturalHeight > maxHeight) {
            const [, scrollHeight] = scrollView.get_preferred_height(-1);
            scrollView.height = Math.max(
                SCROLL_MIN_HEIGHT,
                scrollHeight - (naturalHeight - maxHeight)
            );
        }
        const [, naturalWidth] = wrapper.get_preferred_width(-1);
        const width = Math.min(naturalWidth, Math.max(1, maxWidth));
        if (width < naturalWidth)
            wrapper.width = width;
        const [, height] = wrapper.get_preferred_height(width);

        const centerX = rect.x + rect.width / 2;
        const centerY = rect.y + rect.height / 2;
        let x;
        let y;
        if (position === 'bottom' || position === 'top') {
            x = centerX - width / 2;
            y = position === 'bottom'
                ? rect.y - gap - height
                : rect.y + rect.height + gap;
        } else {
            y = centerY - height / 2;
            x = position === 'left'
                ? rect.x + rect.width + gap
                : rect.x - gap - width;
        }
        x = Math.round(Math.clamp(x, left, Math.max(left, right - width)));
        y = Math.round(Math.clamp(y, top, Math.max(top, bottom - height)));
        wrapper.set_position(x, y);

        const pivotX = position === 'left'
            ? 0
            : position === 'right'
                ? 1
                : Math.clamp((centerX - x) / Math.max(1, width), 0, 1);
        const pivotY = position === 'top'
            ? 0
            : position === 'bottom'
                ? 1
                : Math.clamp((centerY - y) / Math.max(1, height), 0, 1);
        wrapper.set_pivot_point(pivotX, pivotY);
    }

    // The folder icon may still be animating when the popup opens, so the
    // popup keeps following its visual rect until that has been still for a
    // while. A popup opened by hover follows the icon back to its resting
    // place and keeps following while the pointer moves.
    _followAnchor(surface) {
        this._clearFollow();
        this._followStill = 0;
        this._followLaterId = global.compositor.get_laters().add(
            Meta.LaterType.BEFORE_REDRAW,
            () => {
                if (surface !== this._surface || !surface.sourceItem.get_stage()) {
                    this._followLaterId = 0;
                    return GLib.SOURCE_REMOVE;
                }

                surface.syncIconTop?.();
                const rect = this._taskbarController.getHoverAnimationIconRect(
                    surface.sourceItem
                ) ?? this._restingRect(surface);
                const anchor = surface.anchorRect;
                if (rect && ['x', 'y', 'width', 'height'].some(property =>
                    Math.abs(rect[property] - anchor[property]) >= 0.5)) {
                    surface.anchorRect = rect;
                    this._positionSurface(surface);
                    this._followStill = 0;
                } else if (++this._followStill > 30) {
                    this._followLaterId = 0;
                    return GLib.SOURCE_REMOVE;
                }
                return GLib.SOURCE_CONTINUE;
            }
        );
    }

    // The popup can overlap the folder icon, with a negative distance or a
    // hover animation that enlarges the icon. The icon is drawn again above
    // the popup like above a window preview, while its highlight stays below.
    _syncIconTop(surface) {
        const item = surface.sourceItem;
        const source = item._taskbarIconContainer ?? item._taskbarIcon;
        if (!source)
            return;

        const top = new Clutter.Clone({source, reactive: false});
        surface.iconTop = top;
        Main.uiGroup.add_child(top);
        const sync = () => {
            if (!source.mapped || !surface.wrapper?.get_stage()) {
                top.hide();
                return;
            }
            // The enlarged icon alone, as above a window preview: the hover
            // animation's visual rect also spans the item's slot.
            let rect = this._taskbarController.getHoverAnimationEnlargedIconRect(item);
            if (!rect) {
                const bounds = source.get_transformed_extents();
                rect = {
                    x1: bounds.get_x(),
                    y1: bounds.get_y(),
                    x2: bounds.get_x() + bounds.get_width(),
                    y2: bounds.get_y() + bounds.get_height(),
                };
            }
            top.set_position(rect.x1, rect.y1);
            top.set_size(rect.x2 - rect.x1, rect.y2 - rect.y1);
            const children = Main.uiGroup.get_children();
            if (children.indexOf(top) < children.indexOf(surface.wrapper))
                Main.uiGroup.set_child_above_sibling(top, surface.wrapper);
            top.show();
        };
        // It moves with the icon whenever the popup follows the icon, and on
        // every drawn frame, since the icon animates and the popup can be
        // restacked after the popup stops following.
        surface.syncIconTop = sync;
        sync();
        surface.iconTopUpdateId = global.stage.connect('before-update', () => sync());
    }

    _destroyIconTop(surface) {
        if (surface.iconTopUpdateId)
            global.stage.disconnect(surface.iconTopUpdateId);
        surface.iconTopUpdateId = 0;
        surface.syncIconTop = null;
        surface.iconTop?.destroy();
        surface.iconTop = null;
    }

    _resumeFollow(surface) {
        if (this._followLaterId)
            this._followStill = 0;
        else
            this._followAnchor(surface);
    }

    _restingRect(surface) {
        const item = surface.sourceItem;
        const [x, y] = restingStagePosition(item);
        const [width, height] = item.get_transformed_size();
        return {
            x: Math.round(x),
            y: Math.round(y),
            width: Math.round(width),
            height: Math.round(height),
        };
    }

    _clearFollow() {
        if (!this._followLaterId)
            return;

        global.compositor.get_laters().remove(this._followLaterId);
        this._followLaterId = 0;
    }

    _queuePosition() {
        if (this._positionLaterId)
            return;

        this._positionLaterId = global.compositor.get_laters().add(
            Meta.LaterType.BEFORE_REDRAW,
            () => {
                this._positionLaterId = 0;
                if (this._surface)
                    this._positionSurface(this._surface);
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    _memberIconRect(surface, item) {
        const icon = item._taskbarIconContainer;
        if (surface !== this._surface || !icon?.get_stage())
            return null;

        const entry = surface.raised.get(item);
        if (!entry) {
            const bounds = icon.get_transformed_extents();
            return {
                x1: bounds.get_x(),
                y1: bounds.get_y(),
                x2: bounds.get_x() + bounds.get_width(),
                y2: bounds.get_y() + bounds.get_height(),
            };
        }

        // The raised clone shows the slot, so the icon is mapped through it.
        const [width, height] = icon.get_size();
        const corners = [[0, 0], [width, height]].map(([x, y]) =>
            entry.clone.apply_transform_to_point(
                icon.apply_relative_transform_to_point(
                    entry.slot, new Graphene.Point3D({x, y, z: 0}))));
        return {
            x1: Math.min(corners[0].x, corners[1].x),
            y1: Math.min(corners[0].y, corners[1].y),
            x2: Math.max(corners[0].x, corners[1].x),
            y2: Math.max(corners[0].y, corners[1].y),
        };
    }

    // The rect the hovered member has once its hover animation is done, so
    // its tooltip sits right next to the enlarged icon.
    _memberTooltipRect(surface, item) {
        const slot = item._taskbarSlot ?? item;
        if (surface !== this._surface || !slot.get_stage())
            return null;

        const [slotX, slotY] = slot.get_transformed_position();
        const [slotWidth, slotHeight] = slot.get_transformed_size();
        const target = this._hoverTargets(surface).get(item) ??
            {scale: 1, translationX: 0, translationY: 0};
        const width = slotWidth * target.scale;
        const height = slotHeight * target.scale;
        return {
            x: slotX + (slotWidth - width) / 2 + target.translationX,
            y: slotY + (slotHeight - height) / 2 + target.translationY,
            width,
            height,
        };
    }

    _animationOptions() {
        return {
            style: this._settings.get_string('app-folder-popup-animation'),
            duration: this._settings.get_int('app-folder-popup-animation-duration'),
            position: panelPosition(this._settings),
        };
    }

    _animateIn(surface) {
        animatePopupIn(surface.wrapper, this._animationOptions());
    }

    _animateOut(surface, animate, onDone) {
        const wrapper = surface.wrapper;
        animatePopupOut(wrapper, animate ? this._animationOptions() : {}, () => {
            wrapper.hide();
            onDone();
        });
    }

    // A member at another size than the bar's icons is scaled as a whole, so
    // its highlight and padding grow with it. The holder reserves the scaled
    // size in the layout once the item is on the stage.
    _memberContent(surface, item) {
        const scale = surface.iconScale;
        if (scale === 1)
            return item;

        item.set_pivot_point(0, 0);
        const holder = new Clutter.Actor({
            layout_manager: new Clutter.FixedLayout(),
        });
        holder.add_child(item);
        return holder;
    }

    _sizeMemberHolders(surface) {
        if (surface.iconScale === 1)
            return;

        const scale = surface.iconScale;
        for (const {item} of surface.members) {
            // The container's preferred width follows its own scale.
            item.set_scale(1, 1);
            const [, width] = item.get_preferred_width(-1);
            const [, height] = item.get_preferred_height(width);
            item.set_size(width, height);
            item.set_scale(scale, scale);
            const holderWidth = Math.ceil(width * scale);
            const holderHeight = Math.ceil(height * scale);
            item.set_position(
                (holderWidth - width * scale) / 2,
                (holderHeight - height * scale) / 2
            );
            item.get_parent().set_size(holderWidth, holderHeight);
        }
    }

    // At 100% the member keeps the raster the bar item asked for, so both draw
    // the same artwork; larger scales enlarge that raster.
    _scaleMemberIcon(surface, item) {
        const scale = surface.iconScale;
        if (scale <= 1 || item._taskbarApp._simpleTaskbarMinimizedWindow)
            return;

        const size = this._taskbarController.getIconSize();
        item._taskbarIcon.icon_size = Math.ceil(item._taskbarIcon.icon_size * scale);
        item._taskbarIcon.set_size(size, size);
    }

    // The enlarged look of a hovered member, where it reaches past its cell or
    // the popup, is part of its hover area, and a neighbour below it does not
    // take the hover. The clone that draws it takes no input itself.
    _raisedMemberAt(surface, x, y) {
        const contains = entry => {
            const extents = entry.clone.get_transformed_extents();
            return x >= extents.get_x() && x < extents.get_x() + extents.get_width() &&
                y >= extents.get_y() && y < extents.get_y() + extents.get_height();
        };
        const held = surface.raised.get(surface.heldMember);
        if (held?.hovered && contains(held))
            return surface.heldMember;

        for (const [item, entry] of surface.raised) {
            if (entry.hovered && contains(entry))
                return item;
        }
        return null;
    }

    // The enlarged member takes the clicks and scrolls on its enlarged look
    // beyond its cell, which would otherwise reach a neighbour, the panel or
    // nothing and close the popup. Its own cell handles the rest as usual.
    _routeRaisedMemberInput(surface, event) {
        const type = event.type();
        if (type === Clutter.EventType.BUTTON_RELEASE) {
            const press = surface.raisedPress;
            if (!press || event.get_button() !== press.button)
                return null;

            surface.raisedPress = null;
            return this._handleCopyInput(surface, press.item, press.clone, event);
        }
        if (type !== Clutter.EventType.BUTTON_PRESS && type !== Clutter.EventType.SCROLL)
            return null;

        const item = surface.heldMember;
        const member = item && surface.members.find(entry => entry.item === item);
        const entry = item && surface.raised.get(item);
        const target = global.stage.get_event_actor(event);
        if (!member || !entry || member.cell === target || member.cell.contains(target))
            return null;

        if (type === Clutter.EventType.SCROLL)
            return this._handleCopyInput(surface, item, entry.clone, event);

        // A press shows the user means to use the popup, so it stays.
        if (event.get_button() !== Clutter.BUTTON_SECONDARY)
            this._pin(surface);
        surface.raisedPress = {item, clone: entry.clone, button: event.get_button()};
        this._handleCopyInput(surface, item, entry.clone, event);
        return Clutter.EVENT_STOP;
    }

    _memberPointerOn(surface, cell, item) {
        return surface.heldMember ? surface.heldMember === item : cell.hover;
    }

    // Changes the hover of the members once the pointer moves or a cell
    // reports it, with `changed` synced even when its hover stays.
    _syncMemberPointer(surface, changed = null) {
        if (surface.clickCloseId)
            return;
        const [x, y] = global.get_pointer();
        surface.heldMember = surface === this._surface && surface.raised.size
            ? this._raisedMemberAt(surface, x, y) : null;
        // The member the pointer leaves lets go first: its leave cancels a
        // preview still waiting to open, which would be the one of the
        // member the pointer has just reached.
        const changes = surface.members
            .map(({cell, item}) => ({item, hovered: this._memberPointerOn(surface, cell, item)}))
            .filter(({item, hovered}) => item.hover !== hovered || item === changed)
            .sort((a, b) => a.hovered - b.hovered);
        for (const {item, hovered} of changes)
            item.hover = hovered;
        if (surface.hoverType === APP_ICON_HOVER_ANIMATION.MAGNIFY ||
            surface.hoverType === APP_ICON_HOVER_ANIMATION.RIPPLE)
            this._queueHoverAnimation(surface);
        else
            this._syncHoverAnimation(surface);
    }

    // A pointer event can also change the hover of two cells. Apply the last
    // target once before painting instead of restarting the whole grid for each.
    _queueHoverAnimation(surface) {
        if (this._followsFrames(surface)) {
            this._startHoverFrames(surface);
            return;
        }
        if (surface.hoverLaterId || surface !== this._surface)
            return;

        surface.hoverLaterId = global.compositor.get_laters().add(
            Meta.LaterType.BEFORE_REDRAW,
            () => {
                surface.hoverLaterId = 0;
                if (!surface.clickCloseId)
                    this._syncHoverAnimation(surface);
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    // The member under the pointer, or the one whose preview the pointer is
    // in: it stays enlarged, so the preview does not move when the pointer
    // travels from the member into it.
    _hoveredMember(surface) {
        if (surface !== this._surface)
            return null;
        const previewItem = this._getPreviewController().hoverItem;
        return surface.members.find(({cell, item}) =>
            this._memberPointerOn(surface, cell, item))?.item ??
            surface.members.find(({item}) => item === previewItem)?.item ?? null;
    }

    // The pointer while it is on the popup, in stage coordinates.
    _popupPointer(surface) {
        if (surface !== this._surface || !surface.wrapper?.get_stage())
            return null;
        const [x, y] = global.get_pointer();
        const [left, top] = surface.wrapper.get_transformed_position();
        const [width, height] = surface.wrapper.get_transformed_size();
        return x >= left && x < left + width && y >= top && y < top + height ? {x, y} : null;
    }

    _hoverTargets(surface) {
        const members = [];
        const extents = actor => {
            const [x, y] = actor.get_transformed_position();
            const [width, height] = actor.get_transformed_size();
            return {x, y, width, height};
        };
        const view = surface.scrollView?.get_stage() ? extents(surface.scrollView) : null;
        for (const {cell, item} of surface.members) {
            const slot = item._taskbarSlot;
            if (!slot?.get_stage())
                continue;
            const {x, y, width, height} = extents(slot);
            // Magnify pushes the icon freely above the popup, and its name
            // only as far as the popup shows it.
            const box = extents(cell);
            const room = view && {
                left: Math.max(0, box.x - view.x),
                right: Math.max(0, view.x + view.width - box.x - box.width),
                top: Math.max(0, box.y - view.y),
                bottom: Math.max(0, view.y + view.height - box.y - box.height),
            };
            members.push({item, x: x + width / 2, y: y + height / 2, size: Math.min(width, height), room});
        }
        return folderHoverTargets(surface.hoverType, surface.hoverProfile, members, {
            pointer: this._popupPointer(surface),
            hovered: this._hoveredMember(surface),
            position: panelPosition(this._settings),
        });
    }

    _syncHoverAnimation(surface) {
        if (!surface.hoverType || surface.hoverType === 'none')
            return;
        if (this._followsFrames(surface)) {
            this._startHoverFrames(surface);
            return;
        }

        const hovered = this._hoveredMember(surface);
        for (const [item, target] of this._hoverTargets(surface))
            this._animateMember(surface, item, target, item === hovered);
    }

    // Magnify follows the pointer from the frame clock, as on the taskbar:
    // every frame moves each member part of the way to its target. Restarting
    // an ease on each motion event made the speed jump from frame to frame.
    _followsFrames(surface) {
        return surface.hoverType === APP_ICON_HOVER_ANIMATION.MAGNIFY &&
            surface.hoverProfile.duration > 0 && St.Settings.get().enable_animations;
    }

    _startHoverFrames(surface) {
        if (surface !== this._surface || surface.clickCloseId || !surface.wrapper)
            return;

        surface.hoverPending = true;
        if (surface.hoverFrames?.is_playing())
            return;

        if (!surface.hoverFrames) {
            surface.hoverFrames = new Clutter.Timeline({
                actor: surface.wrapper,
                duration: HOVER_FRAMES_DURATION,
                repeat_count: -1,
            });
            surface.hoverFrames.connect('new-frame', () => this._onHoverFrame(surface));
            surface.hoverSmoothing = new TaskbarHoverAnimationSmoothing();
        }
        // The first frame moves by the time since now, not by nothing.
        surface.hoverSmoothing.beginPass(surface.hoverProfile.duration);
        surface.hoverFrames.start();
    }

    _stopHoverFrames(surface) {
        if (!surface.hoverFrames?.is_playing())
            return;

        surface.hoverFrames.stop();
        surface.hoverSmoothing.reset();
    }

    _destroyHoverFrames(surface) {
        this._stopHoverFrames(surface);
        surface.hoverFrames?.run_dispose();
        surface.hoverFrames = null;
        surface.hoverSmoothing = null;
        surface.hoverTargets = null;
        surface.hoverHovered = null;
    }

    _onHoverFrame(surface) {
        if (surface !== this._surface || !surface.wrapper || !this._followsFrames(surface)) {
            this._stopHoverFrames(surface);
            return;
        }

        surface.hoverPending = false;
        surface.hoverSmoothing.beginPass(surface.hoverProfile.duration);
        const factor = surface.hoverSmoothing.getFactor();
        // A clicked member holds the popup with the looks frozen: the members
        // only finish moving to the targets they had.
        if (!surface.clickCloseId) {
            surface.hoverHovered = this._hoveredMember(surface);
            surface.hoverTargets = this._hoverTargets(surface);
        }
        const hovered = surface.hoverHovered;
        let settled = true;
        for (const [item, target] of surface.hoverTargets ?? []) {
            if (!this._stepMember(surface, item, target, item === hovered, factor))
                settled = false;
        }
        if (settled && !surface.hoverPending)
            this._stopHoverFrames(surface);
    }

    // Moves a member part of the way to its target; true once it is there.
    _stepMember(surface, item, target, hovered, factor) {
        const entry = this._memberEntry(surface, item, target, hovered);
        if (!entry)
            return true;

        let settled = applySmoothedProperties(entry.clone, this._memberLook(target),
            factor, MAGNIFY_EPSILON);
        const label = item._taskbarFolderLabel;
        if (label && !applySmoothedProperties(label, this._memberPush(target),
            factor, MAGNIFY_EPSILON))
            settled = false;
        if (settled)
            this._lowerMember(surface, item, entry);
        return settled;
    }

    // The raised entry of a member the target moves, or that still is raised.
    _memberEntry(surface, item, target, hovered) {
        const moved = Boolean(target.level > 0 || target.translationX || target.translationY);
        let entry = surface.raised.get(item);
        if (!entry && !moved)
            return null;
        if (!entry) {
            entry = this._raiseMember(surface, item);
            entry.hovered = false;
        }

        // A member that is still shrinking from an earlier hover is drawn after
        // the ones raised before it, which would cover the one hovered again.
        // Its group holds the highlight blur below it, so both move up.
        if (hovered && !entry.hovered)
            surface.overlay.set_child_above_sibling(entry.group, null);
        entry.hovered = hovered;
        entry.moved = moved;
        return entry;
    }

    _memberLook(target) {
        return {
            scale_x: target.scale,
            scale_y: target.scale,
            translation_x: target.translationX,
            translation_y: target.translationY,
            rotation_angle_z: target.rotation,
        };
    }

    // The name stays below its icon as magnify pushes it aside.
    _memberPush(target) {
        return {translation_x: target.pushX, translation_y: target.pushY};
    }

    _animateMember(surface, item, target, hovered) {
        const entry = this._memberEntry(surface, item, target, hovered);
        if (!entry)
            return;

        const actor = entry.clone;
        const look = this._memberLook(target);
        if (entry.look && Object.keys(look).every(name =>
            Math.abs(entry.look[name] - look[name]) < 0.01))
            return;

        entry.look = look;
        const label = item._taskbarFolderLabel;
        const push = this._memberPush(target);
        for (const property of Object.keys(look))
            actor.remove_transition(property.replaceAll('_', '-'));
        label?.remove_all_transitions();
        const duration = surface.hoverProfile.duration;
        if (!St.Settings.get().enable_animations || !actor.get_stage() || !duration) {
            Object.assign(actor, look);
            if (label)
                Object.assign(label, push);
            this._lowerMember(surface, item, entry);
            return;
        }

        const mode = Clutter.AnimationMode.EASE_OUT_QUAD;
        label?.ease({...push, duration, mode});
        actor.ease({
            ...look,
            duration,
            mode,
            onComplete: () => this._lowerMember(surface, item, entry),
        });
    }

    // The slot is replaced by a clone in the overlay while it animates: the
    // clone is neither clipped by the scroll view nor covered by the cells
    // drawn after it. The slot stays in place, invisible but still hit.
    _raiseMember(surface, item) {
        let entry = surface.raised.get(item);
        if (entry)
            return entry;

        const slot = item._taskbarSlot;
        const [width, height] = slot.get_size();
        const clone = new Clutter.Clone({
            source: slot,
            width,
            height,
            reactive: false,
        });
        clone.set_pivot_point(0.5, 0.5);
        const container = new Clutter.Actor({
            layout_manager: new Clutter.FixedLayout(),
            width,
            height,
            reactive: false,
        });
        container.set_pivot_point(0.5, 0.5);
        container.add_child(clone);
        // The highlight blur is drawn below the container, in the same group,
        // so raising the group above its neighbours keeps it there without
        // creating the blur again.
        const group = new Clutter.Actor({reactive: false});
        group.add_child(container);
        surface.overlay.add_child(group);
        entry = {
            slot,
            clone,
            container,
            group,
            hovered: true,
            opacity: slot.opacity,
        };
        slot.opacity = 0;
        surface.raised.set(item, entry);
        followIconClickTarget(item, clone);
        this._syncRaisedEntry(surface, entry);
        // The hover zoom would scale the borders of the highlight and badge
        // with the member, so they are drawn beside the clone.
        entry.highlight = new TaskbarCloneHighlight({
            clone,
            container,
            source: slot,
            layers: item._taskbarHighlightLayers ?? [],
            badge: item._taskbarNotificationBadge ?? null,
        });
        registerHighlightClone(slot, {clone, cloneContainer: container});
        holdShapeRedraws();
        return entry;
    }

    // The attention animation of a member is clipped by the popup box, so the
    // member is drawn in the overlay while it plays, like a hovered one.
    setMemberAttention(item, playing, jumping = false) {
        const surface = this._surface;
        if (!surface?.overlay || !surface.members.some(member => member.item === item))
            return;

        let entry = surface.raised.get(item);
        if (!entry && playing) {
            entry = this._raiseMember(surface, item);
            entry.hovered = false;
        }
        if (!entry)
            return;

        entry.attention = playing;
        entry.jumping = jumping;
        this._lowerMember(surface, item, entry);
        this._getPreviewController().syncPreviewPosition();
    }

    _lowerMember(surface, item, entry) {
        if (entry.hovered || entry.moved || entry.attention || entry.clicked ||
            surface.raised.get(item) !== entry)
            return;

        surface.raised.delete(item);
        unregisterHighlightClone(entry.slot);
        holdShapeRedraws();
        entry.highlight.destroy();
        entry.slot.opacity = entry.opacity;
        entry.group.destroy();
    }

    _syncRaised(surface) {
        for (const entry of surface.raised.values())
            this._syncRaisedEntry(surface, entry);
    }

    _syncRaisedEntry(surface, {slot, container}) {
        const wrapper = surface.wrapper;
        const [x, y] = slot.get_transformed_position();
        const [width, height] = slot.get_transformed_size();
        const [, left, top] = wrapper.transform_stage_point(x, y);
        const [, right, bottom] =
            wrapper.transform_stage_point(x + width, y + height);
        container.set_position(
            (left + right - container.width) / 2,
            (top + bottom - container.height) / 2
        );
        container.set_scale(
            (right - left) / container.width,
            (bottom - top) / container.height
        );
        // A clone added after the frame's layout pass is painted before it
        // is allocated, at the overlay's origin. Allocating it here puts
        // it on its slot in its very first frame.
        if (!container.get_allocation_box().get_width()) {
            const box = new Clutter.ActorBox();
            box.set_origin(container.x, container.y);
            box.set_size(container.width, container.height);
            container.allocate(box);
        }
    }

    _queueRaisedSync(surface) {
        if (this._raisedLaterId || surface !== this._surface || !surface.raised.size)
            return;

        this._raisedLaterId = global.compositor.get_laters().add(
            Meta.LaterType.BEFORE_REDRAW,
            () => {
                this._raisedLaterId = 0;
                this._syncRaised(surface);
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    _clearRaisedSync() {
        if (!this._raisedLaterId)
            return;

        global.compositor.get_laters().remove(this._raisedLaterId);
        this._raisedLaterId = 0;
    }

    // The popup, with the gap to the folder icon and the icon itself, is the
    // area in which the pointer still counts as being on the folder.
    isPointerInPopupRegion(x, y) {
        const surface = this._surface;
        if (!surface?.wrapper)
            return false;

        const icon = surface.anchorRect;
        const popup = {
            x: surface.wrapper.x,
            y: surface.wrapper.y,
            width: surface.wrapper.width,
            height: surface.wrapper.height,
        };
        const within = (left, top, right, bottom) =>
            x >= left && x < right && y >= top && y < bottom;
        if (within(icon.x, icon.y, icon.x + icon.width, icon.y + icon.height) ||
            within(popup.x, popup.y, popup.x + popup.width, popup.y + popup.height) ||
            this._raisedMemberAt(surface, x, y))
            return true;

        const left = Math.min(icon.x, popup.x);
        const right = Math.max(icon.x + icon.width, popup.x + popup.width);
        const top = Math.min(icon.y, popup.y);
        const bottom = Math.max(icon.y + icon.height, popup.y + popup.height);
        switch (panelPosition(this._settings)) {
            case 'bottom':
                return within(left, popup.y + popup.height, right, icon.y);
            case 'top':
                return within(left, icon.y + icon.height, right, popup.y);
            case 'left':
                return within(icon.x + icon.width, top, popup.x, bottom);
            default:
                return within(popup.x + popup.width, top, icon.x, bottom);
        }
    }

    _connectMemberDrag(surface, item, draggable = item._taskbarDraggable) {
        if (!draggable)
            return null;

        return {
            draggable,
            ids: [
                draggable.connect('drag-begin', () => {
                    surface.dragging = true;
                    surface.dragDraggable = draggable;
                    this._beginMemberDrag(surface, item);
                }),
                draggable.connect('drag-cancelled', () =>
                    this._cancelMemberDrag(surface)),
                draggable.connect('drag-end', () => {
                    surface.dragDraggable = null;
                    this._endMemberDrag(surface);
                    if (!surface.aborting)
                        this._queueDestroy();
                }),
            ],
        };
    }

    // The copy of a member drawn above its preview starts the same drag as
    // the member itself.
    _handleCopyInput(surface, item, clone, event) {
        switch (event.type()) {
        case Clutter.EventType.BUTTON_PRESS: {
            const result = dispatchItemButtonPress(event, {
                modifierClick: actionKey =>
                    this._taskbarController.handleItemModifierClick(item, actionKey),
                middleClick: shifted =>
                    this._taskbarController.handleItemMiddleClick(item, shifted),
                secondaryClick: () => this._taskbarController.popupItemMenu(item),
            });
            if (event.get_button() === Clutter.BUTTON_PRIMARY && result === Clutter.EVENT_STOP)
                this._consumedCopyPresses.add(clone);
            else if (event.get_button() === Clutter.BUTTON_PRIMARY)
                this._consumedCopyPresses.delete(clone);
            return result;
        }
        case Clutter.EventType.BUTTON_RELEASE:
            if (event.get_button() === Clutter.BUTTON_PRIMARY &&
                !this._consumedCopyPresses.has(clone) && !surface.dragging)
                this._taskbarController.activateItem(item);
            this._consumedCopyPresses.delete(clone);
            return Clutter.EVENT_STOP;
        case Clutter.EventType.SCROLL:
            surface.scrollView.event(event, false);
            return Clutter.EVENT_STOP;
        }
        return Clutter.EVENT_PROPAGATE;
    }

    _attachMemberCopy(surface, item, clone) {
        item._taskbarAppFolderCopyInput = event =>
            this._handleCopyInput(surface, item, clone, event);
        const draggable = this._taskbarController.makeItemCloneDraggable(item, clone);
        if (!draggable)
            return;

        const signals = this._connectMemberDrag(surface, item, draggable);
        const ended = draggable.connect('drag-end', () => {
            this._taskbarController.releaseItemCloneDraggable(clone, true);
            this._getPreviewController?.()?.copyDragEnded(clone);
        });
        clone.connect('destroy', () => {
            if (!this._taskbarController)
                return;
            for (const id of [...signals.ids, ended])
                draggable.disconnect(id);
            this._taskbarController.releaseItemCloneDraggable(clone, true);
        });
    }

    _beginMemberDrag(surface, item) {
        surface.dragItem = item;
        surface.dragCancelled = false;
        surface.committed = false;
        surface.dragOrder = surface.members.map(member => member);
        // The slots are fixed per index, so hit tests never depend on the
        // layout having caught up with a preview.
        const [listX, listY] = surface.list.get_transformed_position();
        surface.slotRects = surface.members.map(({cell}) => {
            const [x, y] = cell.get_transformed_position();
            const [width, height] = cell.get_transformed_size();
            return {x: x - listX, y: y - listY, width, height};
        });
        const source = item._taskbarButton._delegate;
        if (source) {
            source._taskbarDragCancelled = false;
            // The taskbar's own drag monitor runs first and may handle the
            // motion over the panel, so it forwards it to the popup.
            source._taskbarPopupMotion = event =>
                this._onMemberDragMotion(surface, event);
            source._taskbarPopupExit = () => this._leaveMemberPopup(surface);
        }
        surface.dragMonitor = {
            dragMotion: event => this._onMemberDragMotion(surface, event),
        };
        DND.addDragMonitor(surface.dragMonitor);
    }

    // The drag is over for good as soon as it is cancelled, however long
    // Shell takes to animate the drag actor back.
    _cancelMemberDrag(surface) {
        surface.dragCancelled = true;
        const source = surface.dragItem?._taskbarButton?._delegate;
        if (source)
            source._taskbarDragCancelled = true;
        this._restoreOrder(surface);
    }

    _endMemberDrag(surface) {
        const source = surface.dragItem?._taskbarButton?._delegate;
        if (source) {
            source._taskbarPopupMotion = null;
            source._taskbarPopupExit = null;
        }
        if (surface.dragMonitor) {
            DND.removeDragMonitor(surface.dragMonitor);
            surface.dragMonitor = null;
        }
        if (!surface.committed)
            this._restoreOrder(surface);
        surface.dragging = false;
        surface.dragItem = null;
        surface.dragOrder = null;
        surface.slotRects = null;
    }

    // Dragging inside the popup reorders its cells live. Leaving the popup
    // closes it, so the drag carries on towards the bar as it always did.
    _onMemberDragMotion(surface, event) {
        if (surface.destroyed || surface.dragCancelled ||
            this._surface !== surface ||
            event.source?._taskbarItem !== surface.dragItem)
            return DND.DragMotionResult.CONTINUE;

        const [x, y] = surface.wrapper.get_transformed_position();
        const [width, height] = surface.wrapper.get_transformed_size();
        if (event.x < x || event.x >= x + width ||
            event.y < y || event.y >= y + height) {
            this._leaveMemberPopup(surface);
            return DND.DragMotionResult.CONTINUE;
        }

        this._previewMemberMove(surface, event.x, event.y);
        return DND.DragMotionResult.MOVE_DROP;
    }

    _leaveMemberPopup(surface) {
        if (this._surface !== surface)
            return;

        this._restoreOrder(surface);
        this.close();
    }

    // A cell clipped by the scroll view is not hit, whatever its bounds say.
    _slotAt(surface, stageX, stageY) {
        const [viewX, viewY] = surface.scrollView.get_transformed_position();
        const [viewWidth, viewHeight] = surface.scrollView.get_transformed_size();
        if (stageX < viewX || stageX >= viewX + viewWidth ||
            stageY < viewY || stageY >= viewY + viewHeight)
            return -1;

        const [listX, listY] = surface.list.get_transformed_position();
        return surface.slotRects.findIndex(rect =>
            stageX >= listX + rect.x && stageX < listX + rect.x + rect.width &&
            stageY >= listY + rect.y && stageY < listY + rect.y + rect.height);
    }

    _previewMemberMove(surface, stageX, stageY) {
        if (!surface.slotRects)
            return;

        const dragged = surface.members.find(({item}) =>
            item === surface.dragItem);
        const targetIndex = this._slotAt(surface, stageX, stageY);
        if (!dragged || targetIndex < 0 ||
            surface.members.indexOf(dragged) === targetIndex)
            return;

        surface.members.splice(surface.members.indexOf(dragged), 1);
        surface.members.splice(targetIndex, 0, dragged);
        this._applyMemberOrder(surface);
    }

    _restoreOrder(surface) {
        if (!surface.dragOrder || surface.destroyed ||
            surface.members.every((member, index) =>
                member === surface.dragOrder[index]))
            return;

        surface.members = surface.dragOrder.map(member => member);
        this._applyMemberOrder(surface);
    }

    _applyMemberOrder(surface) {
        if (surface.layout === 'grid') {
            this._arrangeGrid(surface, surface.columns);
        } else {
            surface.members.forEach(({cell}, index) =>
                surface.list.set_child_at_index(cell, index));
        }
    }

    _acceptMemberDrop(surface, source) {
        if (surface !== this._surface || surface.dragCancelled ||
            source?._taskbarItem !== surface.dragItem)
            return false;

        // The last preview can predate the release, so the final slot comes
        // from where the pointer is now.
        const [pointerX, pointerY] = global.get_pointer();
        this._previewMemberMove(surface, pointerX, pointerY);
        const accepted = this._taskbarController.getAppFolderModel()
            .reorderMembers(
                surface.folderApp.folderId,
                surface.members.map(({item}) => item._taskbarApp.get_id())
            );
        surface.committed = accepted ||
            surface.members.every((member, index) =>
                member === surface.dragOrder[index]);
        return surface.committed;
    }

    _abortMemberDrag(surface) {
        const draggable = surface.dragDraggable ?? surface.dragItem?._taskbarDraggable;
        surface.aborting = true;
        surface.dragCancelled = true;
        // Destroying the drag actor makes Shell cancel the drag at once,
        // releasing its grab, and emit drag-end.
        draggable?._dragActor?.destroy();
        if (surface.dragging)
            this._endMemberDrag(surface);
    }

    _queueRebuild() {
        if (this._rebuildId)
            return;

        this._rebuildId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._rebuildId = 0;
            this._rebuild();
            return GLib.SOURCE_REMOVE;
        });
    }

    _clearRebuild() {
        if (!this._rebuildId)
            return;

        GLib.Source.remove(this._rebuildId);
        this._rebuildId = 0;
    }

    _rebuild() {
        const surface = this._surface;
        if (!surface)
            return;

        if (surface.folderApp.getMemberApps().length < 2) {
            this.close();
            return;
        }

        const {sourceItem, anchorRect, hoverOpened} = surface;
        this._reopening = true;
        this.close(false);
        this._open(sourceItem, anchorRect, false);
        this._reopening = false;
        if (this._surface && hoverOpened)
            this._surface.hoverOpened = true;
        if (!this._surface)
            this._taskbarController.clearHoverAnimationPopupLock();
    }

    _queueDestroy() {
        if (this._destroyIdleId || !this._closingSurfaces)
            return;

        this._destroyIdleId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._destroyIdleId = 0;
            for (const surface of [...this._closingSurfaces]) {
                if (surface.closed && !surface.dragging)
                    this._destroySurface(surface);
            }
            return GLib.SOURCE_REMOVE;
        });
    }

    _destroySurface(surface) {
        this._closingSurfaces?.delete(surface);
        if (surface.destroyed)
            return;

        // Only a forced teardown gets here with a drag still running. Shell
        // keeps its grab and drag actor until the drag ends, so end it now.
        if (surface.dragging)
            this._abortMemberDrag(surface);

        surface.destroyed = true;
        this._destroyHoverFrames(surface);
        this._destroyIconTop(surface);
        for (const entry of surface.raised.values()) {
            unregisterHighlightClone(entry.slot);
            entry.highlight.destroy();
        }
        surface.raised.clear();
        if (surface.dragMonitor) {
            DND.removeDragMonitor(surface.dragMonitor);
            surface.dragMonitor = null;
        }
        surface.wrapper.disconnectObject(this);
        surface.wrapper.remove_all_transitions();
        for (const {item, dragSignals} of surface.members) {
            if (dragSignals) {
                for (const id of dragSignals.ids)
                    dragSignals.draggable.disconnect(id);
            }
            item._taskbarAppFolderPopupActor = null;
            item._taskbarAppFolderIconRect = null;
            item._taskbarAppFolderAttachCopy = null;
            item._taskbarAppFolderCopyInput = null;
            item._taskbarAppFolderTopSource = null;
            item._taskbarAppFolderReleaseHover = null;
            item._taskbarAppFolderTooltipRect = null;
            this._taskbarController.destroyAppFolderMemberItem(item);
        }
        surface.members = [];
        surface.dragOrder = null;
        surface.dragItem = null;
        this._destroyBlur(surface);
        surface.wrapper._delegate = null;
        surface.wrapper.destroy();
        surface.wrapper = null;
        surface.content = null;
        surface.overlay = null;
        surface.scrollView = null;
        surface.list = null;
        surface.sourceItem = null;
        surface.folderApp = null;
    }
}
