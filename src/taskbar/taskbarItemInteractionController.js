// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {TaskbarAppFolderMenu} from './taskbarAppFolderMenu.js';
import {TaskbarAppMenu} from './taskbarAppMenu.js';
import {LocationMenu} from '../locations/locationMenu.js';
import {
    CLICK_ACTION,
    FOLDER_ACTION,
    FOLDER_FALLBACK,
    normalizeLegacyMiddleClickAction,
    HOVER_ACTION,
} from '../shared/interactionActions.js';

import {dynamicTaskbarEnabled} from '../shared/panelModeSettings.js';
import {knownFolderFallback} from '../shared/pinnedItemFormat.js';
import {panelArrowSide, syncMenuArrowSide} from '../panel/panelMenuPositioner.js';
import {openPopupMenu, pinnedPopupSource} from '../popupMenuUtils.js';
import {
    appOwnsWindow,
    killWindowProcesses,
} from './taskbarWindowManagement.js';

export class TaskbarItemInteractionController {
    constructor({
        settings,
        favorites,
        appFolderModel,
        appFoldersEnabled,
        animateClick,
        animatePinnedLaunch,
        closeApp,
        closeAppFolderPopup,
        getInterestingWindows,
        getPreviewController,
        isDragging,
        onAppClicked,
        onWindowClicked,
        onMenuOpenStateChanged,
        openNewWindow,
        openAppFolderPopupOnHover,
        toggleAppFolderPopup,
        windowsForItem,
        getEnlargedIconRect,
    }) {
        this._settings = settings;
        this._favorites = favorites;
        this._appFolderModel = appFolderModel;
        this._appFoldersEnabled = appFoldersEnabled;
        this._animateClick = animateClick;
        this._animatePinnedLaunch = animatePinnedLaunch;
        this._closeApp = closeApp;
        this._closeAppFolderPopup = closeAppFolderPopup;
        this._getInterestingWindows = getInterestingWindows;
        this._getPreviewController = getPreviewController;
        this._isDragging = isDragging;
        this._onAppClicked = onAppClicked;
        this._onWindowClicked = onWindowClicked;
        this._onMenuOpenStateChanged = onMenuOpenStateChanged;
        this._openNewWindow = openNewWindow;
        this._openAppFolderPopupOnHover = openAppFolderPopupOnHover;
        this._toggleAppFolderPopup = toggleAppFolderPopup;
        this._windowsForItem = windowsForItem;
        this._getEnlargedIconRect = getEnlargedIconRect;
        this._longPress = null;
        this._longPressFiredItem = null;
        this._longPressClearId = 0;
        this._folderHoverId = 0;
        this._folderHoverItem = null;
        // The app menu of each button and the manager that grabs for it.
        // A menu that Shell destroys after the controller still finds it.
        // destroy() releases the menus of buttons that went without
        // destroyButton (destroyed outside the taskbar), so the map is not
        // weak.
        this._appMenus = new Map();
    }

    // The app menu of a taskbar button, if it has one.
    appMenu(button) {
        return this._appMenus.get(button)?.menu ?? null;
    }

    activate(item, interactionItem = item) {
        const previews = this._getPreviewController();
        const app = item._taskbarApp;
        if (app._simpleTaskbarAppFolder && this._longPressFiredItem === item) {
            this._longPressFiredItem = null;
            return false;
        }
        this._animateClick(item);
        previews.hideTooltip();
        if (app._simpleTaskbarAppFolder) {
            return this._runFolderAction(
                item,
                this._settings.get_string('app-folder-left-click-action'),
                interactionItem
            );
        }
        if (app._simpleTaskbarMinimizedWindow) {
            previews.hide();
            app.activate();
            return false;
        }
        if (item._taskbarIsLauncher) {
            previews.hide();
            this._animatePinnedLaunch(item);
            this._openNewWindow(app);
            return false;
        }

        const targetWindow = item._taskbarWindow;
        if (!targetWindow && this._favorites.isFavorite(app.get_id()) &&
            this._getInterestingWindows(app).length === 0) {
            this._animatePinnedLaunch(item);
        }
        if (targetWindow) {
            previews.hide();
            this._onWindowClicked(targetWindow);
            return false;
        }

        const keepOpen = this._shouldKeepPreviewOpen(
            item,
            this._settings.get_string('application-click-action')
        );
        this._onAppClicked(interactionItem, app);
        return keepOpen;
    }

    modifierClick(item, actionKey, interactionItem = item) {
        const previews = this._getPreviewController();
        const app = item._taskbarApp;
        this._animateClick(item);
        const action = this._settings.get_string(actionKey);
        previews.hideTooltip();
        if (app._simpleTaskbarAppFolder)
            return this._runFolderClickAction(item, action, interactionItem);
        if (item._taskbarIsLauncher) {
            previews.hide();
            this._animatePinnedLaunch(item);
            this._openNewWindow(app);
            return false;
        }
        if (app._simpleTaskbarLocation) {
            previews.hide();
            this._openNewWindow(app);
            return false;
        }

        previews.hide();
        const keepOpen = this._shouldKeepPreviewOpen(item, action);
        this._onAppClicked(item, app, action);
        return keepOpen;
    }

    middleClick(item, shifted = false, interactionItem = item) {
        const previews = this._getPreviewController();
        const app = item._taskbarApp;
        this._animateClick(item);
        previews.hideTooltip();
        if (app._simpleTaskbarAppFolder) {
            return shifted
                ? this._runFolderClickAction(
                    item, this._settings.get_string('shift-middle-click-action'), interactionItem)
                : this._runFolderAction(
                    item, this._settings.get_string('app-folder-middle-click-action'), interactionItem);
        }
        previews.hide();
        if (app._simpleTaskbarLocation) {
            this._openNewWindow(app);
            return false;
        }
        const action = shifted
            ? this._settings.get_string('shift-middle-click-action')
            : normalizeLegacyMiddleClickAction(this._settings);
        if (action === CLICK_ACTION.LAUNCH &&
            this._favorites.isFavorite(app.get_id())) {
            this._animatePinnedLaunch(item);
        }
        const keepOpen = this._shouldKeepPreviewOpen(item, action);
        this._onAppClicked(item, app, action);
        return keepOpen;
    }

    hover(item, hovering, styleItem = item, retainForPreview = true) {
        if (this._isDragging())
            return;

        const previews = this._getPreviewController();
        const hoverActionRan = item._taskbarApp._simpleTaskbarAppFolder &&
            this._syncFolderHover(item, hovering);
        if (hovering) {
            previews.dropHoverItem(item);
            styleItem.add_style_pseudo_class('hover');
            if (hoverActionRan)
                return;
            const hoverAction = previews.hoverAction;
            if (hoverAction === HOVER_ACTION.DO_NOTHING) {
                previews.hideTooltip();
                // A preview opened by a click must survive the pointer re-entering its icon.
                if (previews.currentItem !== item)
                    previews.hide();
                return;
            }
            const otherPreviewOpen = previews.currentItem && previews.currentItem !== item;
            if (hoverAction === HOVER_ACTION.SHOW_TOOLTIP ||
                item._taskbarApp._simpleTaskbarAppFolder) {
                // A folder shows no previews; it closes the open one at
                // once, unless the pointer only crosses it on its way into
                // that preview.
                if (hoverAction === HOVER_ACTION.SHOW_PREVIEWS && otherPreviewOpen)
                    previews.scheduleSwitch(item, false, false);
                else
                    previews.hide();
                previews.scheduleTooltip(item);
                return;
            }
            const windowCount = item._taskbarIsLauncher
                ? 0
                : this._windowsForItem(item).length;
            if (otherPreviewOpen) {
                // An icon without windows closes the open preview as
                // promptly as a switch, unless the pointer only crosses it
                // on its way into the preview.
                previews.scheduleSwitch(item, windowCount > 0);
            } else {
                previews.schedule(item);
            }
            if (windowCount === 0)
                previews.scheduleTooltip(item);
            else
                previews.hideTooltip();
            return;
        }

        // St has already dropped the class on leave; the item keeps it while
        // its preview is open.
        if (!retainForPreview || previews.hoverItem !== item)
            styleItem.remove_style_pseudo_class('hover');
        else
            styleItem.add_style_pseudo_class('hover');
        if (previews.tooltipItem === item) {
            if (previews.isPointerInMagnifyBounds())
                previews.scheduleTooltipClose();
            else
                previews.hideTooltip();
        }
        previews.scheduleClose();
    }

    secondaryClick(item, button = item._taskbarButton, interactionItem = item) {
        if (!item._taskbarApp._simpleTaskbarAppFolder) {
            this.popupMenu(item, button);
            return;
        }

        this._runFolderAction(
            item,
            this._settings.get_string('app-folder-right-click-action'),
            interactionItem,
            button
        );
    }

    beginPrimaryPress(item, event) {
        this._endLongPress();
        this._longPressFiredItem = null;
        // The click runs the folder's click action, so hovering must not open
        // the popup in the middle of the click, which then gets lost.
        if (this._folderHoverItem === item)
            this._clearFolderHover();
        if (!item._taskbarApp?._simpleTaskbarAppFolder ||
            this._isDragging() ||
            this._settings.get_string('app-folder-long-press-action') ===
                FOLDER_ACTION.NONE)
            return;

        const [x, y] = event.get_coords();
        const press = {item, x, y, timeoutId: 0, fired: false};
        press.timeoutId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            this._settings.get_int('app-folder-long-press-duration'),
            () => {
                press.timeoutId = 0;
                this._fireLongPress(press);
                return GLib.SOURCE_REMOVE;
            }
        );
        this._longPress = press;
        global.stage.connectObject('captured-event', (_stage, stageEvent) =>
            this._onLongPressEvent(press, stageEvent), this);
    }

    _onLongPressEvent(press, event) {
        const type = event.type();
        if (type === Clutter.EventType.BUTTON_RELEASE ||
            type === Clutter.EventType.TOUCH_END ||
            type === Clutter.EventType.TOUCH_CANCEL) {
            const fired = press.fired;
            this._endLongPress();
            if (fired)
                this._queueLongPressClear(press.item);
        } else if (!press.fired && type === Clutter.EventType.MOTION) {
            const [x, y] = event.get_coords();
            const threshold = St.Settings.get().drag_threshold;
            if (Math.hypot(x - press.x, y - press.y) > threshold)
                this._endLongPress();
        }
        return Clutter.EVENT_PROPAGATE;
    }

    _fireLongPress(press) {
        if (this._isDragging() || !press.item.get_stage()) {
            this._endLongPress();
            return;
        }

        press.fired = true;
        this._longPressFiredItem = press.item;
        this._runFolderAction(
            press.item,
            this._settings.get_string('app-folder-long-press-action')
        );
    }

    _endLongPress() {
        const press = this._longPress;
        if (!press)
            return;

        if (press.timeoutId)
            GLib.Source.remove(press.timeoutId);
        press.timeoutId = 0;
        global.stage.disconnectObject(this);
        this._longPress = null;
    }

    // The release of a long press still emits a click, which has to be
    // swallowed. It arrives before the idle callback, so a missing click
    // (a popup grabbed the pointer) cannot swallow a later one.
    _queueLongPressClear(item) {
        if (this._longPressClearId)
            GLib.Source.remove(this._longPressClearId);
        this._longPressClearId = GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
            this._longPressClearId = 0;
            if (this._longPressFiredItem === item)
                this._longPressFiredItem = null;
            return GLib.SOURCE_REMOVE;
        });
    }

    _clearFolderHover() {
        if (this._folderHoverId)
            GLib.Source.remove(this._folderHoverId);
        this._folderHoverId = 0;
        this._folderHoverItem = null;
        Main.overview.disconnectObject(this);
    }

    _syncFolderHover(item, hovering) {
        this._clearFolderHover();
        if (!hovering ||
            this._settings.get_string('app-folder-hover-action') ===
                FOLDER_ACTION.NONE)
            return false;

        const runHover = () => {
            if (!this._isDragging() && item.get_stage() &&
                !Main.overview.visible && !Main.overview.visibleTarget) {
                this._runFolderAction(
                    item,
                    this._settings.get_string('app-folder-hover-action'),
                    item,
                    item._taskbarButton,
                    true
                );
            }
        };
        const delay = this._settings.get_int('app-folder-hover-duration');
        if (delay <= 0) {
            runHover();
            return true;
        }

        this._folderHoverItem = item;
        Main.overview.connectObject(
            'showing', () => this._clearFolderHover(), this);
        this._folderHoverId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            delay,
            () => {
                this._folderHoverId = 0;
                this._clearFolderHover();
                runHover();
                return GLib.SOURCE_REMOVE;
            }
        );
        return false;
    }

    // A click action of an application, run on every running application
    // of a folder. A folder with none running opens its popup.
    _runFolderClickAction(item, action, interactionItem) {
        const previews = this._getPreviewController();
        const folder = item._taskbarApp;
        this._clearFolderHover();
        const running = folder.getMemberApps()
            .filter(app => this._getInterestingWindows(app).length > 0);
        if (running.length === 0) {
            previews.hide();
            this._toggleAppFolderPopup(item, interactionItem);
            return false;
        }

        switch (action) {
        case CLICK_ACTION.LAUNCH:
            previews.hide();
            this._closeAppFolderPopup();
            for (const app of running)
                this._openNewWindow(app);
            return false;
        case CLICK_ACTION.QUIT:
            previews.hide();
            for (const app of running)
                this._closeApp(app, global.get_current_time());
            return false;
        default: {
            // The windows of the folder are those of its applications.
            const keepOpen = this._shouldKeepPreviewOpen(item, action);
            this._onAppClicked(interactionItem, folder, action);
            return keepOpen;
        }
        }
    }

    _runFolderAction(
        item,
        action,
        interactionItem = item,
        button = item._taskbarButton,
        fromHover = false
    ) {
        const previews = this._getPreviewController();
        const app = item._taskbarApp;
        if (!fromHover)
            this._clearFolderHover();
        if (action === FOLDER_ACTION.WINDOW_ACTION &&
            this._getInterestingWindows(app).length === 0) {
            const fallback = knownFolderFallback(
                this._appFolderModel.getFolder(app.folderId)?.fallback
            ) || this._settings.get_string('app-folder-window-action-fallback');
            if (fallback === FOLDER_FALLBACK.LAUNCH_FIRST) {
                const first = app.getMemberApps()[0];
                previews.hideTooltip();
                previews.hide();
                if (first) {
                    // The folder rests like an icon that launched its app,
                    // and the grab of its popup must not hold on to the
                    // keyboard while the new window comes up.
                    this._closeAppFolderPopup();
                    this._animatePinnedLaunch(item);
                    this._openNewWindow(first);
                }
                return false;
            }
            if (fallback === FOLDER_FALLBACK.NONE)
                return false;
            action = FOLDER_ACTION.OPEN_POPUP;
        }

        previews.hideTooltip();
        switch (action) {
        case FOLDER_ACTION.OPEN_POPUP:
            previews.hide();
            if (fromHover)
                this._openAppFolderPopupOnHover(item, interactionItem);
            else
                this._toggleAppFolderPopup(item, interactionItem);
            return false;
        case FOLDER_ACTION.WINDOW_ACTION: {
            const keepOpen = this._shouldKeepPreviewOpen(
                item,
                this._settings.get_string('application-click-action')
            );
            this._onAppClicked(interactionItem, app);
            return keepOpen;
        }
        case FOLDER_ACTION.MENU:
            this.popupMenu(item, button);
            return false;
        case FOLDER_ACTION.KILL_PROCESSES:
            previews.hide();
            killWindowProcesses(
                this._getInterestingWindows(app),
                appOwnsWindow(app)
            );
            return false;
        }
        return false;
    }

    popupMenu(item, button = item._taskbarButton) {
        const previews = this._getPreviewController();
        previews.hideTooltip();
        previews.hide();
        if (item._taskbarApp._simpleTaskbarAppFolder) {
            if (this._appMenus.has(button))
                this._destroyMenu(button);
            this._installMenu(button, new TaskbarAppFolderMenu(
                button,
                panelArrowSide(this._settings),
                {
                    model: this._appFolderModel,
                    folderId: item._taskbarApp.folderId,
                    getAnchor: () => this._menuSource(item, button),
                    app: item._taskbarApp,
                    closeApp: (targetApp, timestamp) =>
                        this._closeApp(targetApp, timestamp),
                    getInterestingWindows: targetApp =>
                        this._getInterestingWindows(targetApp),
                    appMenuSettings: this._settings,
                }
            ), item);
            this._openMenu(this.appMenu(button), item, button);
            return;
        }
        if (item._taskbarApp._simpleTaskbarLocation) {
            if (this._appMenus.has(button))
                this._destroyMenu(button);
            this._createLocationMenu(button, item._taskbarApp, item);
            const locationMenu = this.appMenu(button);
            this._openMenu(locationMenu, item, button);
            return;
        }
        if (!this._appMenus.has(button))
            this._createMenu(button, item._taskbarApp, item);

        const menu = this.appMenu(button);
        this._openMenu(menu, item, button);
    }

    _openMenu(menu, item, button) {
        syncMenuArrowSide(menu, this._settings);
        openPopupMenu(menu);
        menu._boxPointer.setPosition(this._menuSource(item, button), 0.5);
    }

    // The icon keeps its hover animation while the menu is open, so the menu
    // opens beyond the enlarged icon as well as the button.
    _menuSource(item, button) {
        const source = dynamicTaskbarEnabled(this._settings) && button === item._taskbarButton
            ? item
            : button;
        return pinnedPopupSource(source, this._getEnlargedIconRect?.(item));
    }

    syncFileManagerPlaces(items) {
        const enabled = this._settings.get_boolean(
            'nautilus-places-enabled'
        );
        for (const item of items) {
            if (item._taskbarApp && (item._taskbarApp._simpleTaskbarLocation ||
                item._taskbarApp._simpleTaskbarAppFolder))
                continue;
            this.appMenu(item._taskbarButton)
                ?.setFileManagerPlacesEnabled(enabled);
        }
    }

    destroyButton(button) {
        if (this._folderHoverItem?._taskbarButton === button)
            this._clearFolderHover();
        if (this._longPress?.item._taskbarButton === button)
            this._endLongPress();
        if (this._longPressFiredItem?._taskbarButton === button)
            this._longPressFiredItem = null;
        this._getPreviewController().destroyButton(button);
        this._destroyMenu(button);
    }

    _destroyMenu(button) {
        const entry = this._appMenus.get(button);
        this._appMenus.delete(button);
        entry?.menu.destroy();
    }

    destroy() {
        for (const button of [...this._appMenus.keys()])
            this._destroyMenu(button);
        this._endLongPress();
        if (this._longPressClearId)
            GLib.Source.remove(this._longPressClearId);
        this._longPressClearId = 0;
        this._longPressFiredItem = null;
        this._clearFolderHover();
        this._openAppFolderPopupOnHover = null;
        this._onMenuOpenStateChanged = null;
        this._windowsForItem = null;
        this._toggleAppFolderPopup = null;
        this._appFoldersEnabled = null;
        this._appFolderModel = null;
        this._openNewWindow = null;
        this._onWindowClicked = null;
        this._onAppClicked = null;
        this._isDragging = null;
        this._getPreviewController = null;
        this._getInterestingWindows = null;
        this._closeApp = null;
        this._closeAppFolderPopup = null;
        this._animateClick = null;
        this._animatePinnedLaunch = null;
        this._favorites = null;
        this._settings = null;
    }

    _createMenu(button, app, item) {
        const menu = new TaskbarAppMenu(button, panelArrowSide(this._settings), {
            favoritesSection: true,
            isDock: this._settings.isDock,
            showSingleWindows: true,
            targetWindow: item._taskbarWindow,
            closeApp: (targetApp, timestamp) =>
                this._closeApp(targetApp, timestamp),
            getInterestingWindows: targetApp =>
                this._getInterestingWindows(targetApp),
            settings: this._settings,
            fileManagerPlacesApp: app,
            fileManagerPlacesEnabled: this._settings.get_boolean(
                'nautilus-places-enabled'
            ),
            appFolderModel: this._appFolderModel,
            appFoldersEnabled: () => this._appFoldersEnabled(),
            appMenuSettings: this._settings,
        });
        menu.setApp(app);
        this._installMenu(button, menu, item);
    }

    _createLocationMenu(button, app, item) {
        const menu = new LocationMenu(
            button,
            this._settings,
            app
        );
        this._installMenu(button, menu, item);
    }

    _installMenu(button, menu, item) {
        const menuManager = new PopupMenu.PopupMenuManager(button);

        menu.connect('open-state-changed', (_popup, isOpen) => {
            this._onMenuOpenStateChanged(isOpen, item);
            if (isOpen) {
                item.add_style_pseudo_class('hover');
            } else if (!item.hover &&
                this._getPreviewController().hoverItem !== item) {
                item.remove_style_pseudo_class('hover');
            }
        });
        // Shell destroys the menu with its actor when it shuts down, so the
        // button forgets it instead of destroying it a second time.
        menu.connect('destroy', () => {
            if (this._appMenus.get(button)?.menu === menu)
                this._appMenus.delete(button);
        });
        menu.actor.hide();
        Main.uiGroup.add_child(menu.actor);
        menuManager.addMenu(menu);

        this._appMenus.set(button, {menu, manager: menuManager});
    }

    _shouldKeepPreviewOpen(item, action) {
        return this._getInterestingWindows(item._taskbarApp).length > 1 &&
            action === CLICK_ACTION.TOGGLE_SHOW_PREVIEW &&
            !Main.overview._shown;
    }
}
