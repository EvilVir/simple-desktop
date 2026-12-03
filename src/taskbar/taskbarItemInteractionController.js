// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {TaskbarAppFolderMenu} from './taskbarAppFolderMenu.js';
import {TaskbarAppMenu} from './taskbarAppMenu.js';
import {LocationMenu} from '../locations/locationMenu.js';
import {
    CLICK_ACTION,
    normalizeLegacyMiddleClickAction,
    HOVER_ACTION,
} from '../shared/interactionActions.js';

import {dynamicTaskbarEnabled} from '../shared/panelModeSettings.js';
import {panelArrowSide, syncMenuArrowSide} from '../panel/panelMenuPositioner.js';
import {openPopupMenu, pinnedPopupSource} from '../popupMenuUtils.js';

export class TaskbarItemInteractionController {
    constructor({
        settings,
        favorites,
        appFolderModel,
        appFoldersEnabled,
        animateClick,
        animatePinnedLaunch,
        closeApp,
        getInterestingWindows,
        getPreviewController,
        isDragging,
        onAppClicked,
        onWindowClicked,
        onMenuOpenStateChanged,
        openNewWindow,
        toggleAppFolderPopup,
        windowsForItem,
    }) {
        this._settings = settings;
        this._favorites = favorites;
        this._appFolderModel = appFolderModel;
        this._appFoldersEnabled = appFoldersEnabled;
        this._animateClick = animateClick;
        this._animatePinnedLaunch = animatePinnedLaunch;
        this._closeApp = closeApp;
        this._getInterestingWindows = getInterestingWindows;
        this._getPreviewController = getPreviewController;
        this._isDragging = isDragging;
        this._onAppClicked = onAppClicked;
        this._onWindowClicked = onWindowClicked;
        this._onMenuOpenStateChanged = onMenuOpenStateChanged;
        this._openNewWindow = openNewWindow;
        this._toggleAppFolderPopup = toggleAppFolderPopup;
        this._windowsForItem = windowsForItem;
    }

    activate(item, interactionItem = item) {
        const previews = this._getPreviewController();
        const app = item._taskbarApp;
        this._animateClick(item);
        previews.hideTooltip();
        if (app._simpleTaskbarAppFolder) {
            previews.hide();
            this._toggleAppFolderPopup(item, interactionItem);
            return false;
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

    modifierClick(item, actionKey) {
        const previews = this._getPreviewController();
        const app = item._taskbarApp;
        this._animateClick(item);
        const action = this._settings.get_string(actionKey);
        previews.hideTooltip();
        if (app._simpleTaskbarAppFolder) {
            previews.hide();
            this._toggleAppFolderPopup(item);
            return false;
        }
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

    middleClick(item, shifted = false) {
        const previews = this._getPreviewController();
        const app = item._taskbarApp;
        this._animateClick(item);
        previews.hideTooltip();
        previews.hide();
        if (app._simpleTaskbarAppFolder) {
            this._toggleAppFolderPopup(item);
            return false;
        }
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
        if (hovering) {
            styleItem.add_style_pseudo_class('hover');
            const hoverAction = previews.hoverAction;
            if (hoverAction === HOVER_ACTION.DO_NOTHING) {
                previews.hideTooltip();
                previews.hide();
                return;
            }
            if (hoverAction === HOVER_ACTION.SHOW_TOOLTIP ||
                item._taskbarApp._simpleTaskbarAppFolder) {
                previews.hide();
                previews.scheduleTooltip(item);
                return;
            }
            const windowCount = item._taskbarIsLauncher
                ? 0
                : this._windowsForItem(item).length;
            if (previews.currentItem && previews.currentItem !== item) {
                if (windowCount > 0)
                    previews.scheduleSwitch(item);
                else
                    previews.scheduleClose();
            } else {
                previews.schedule(item);
            }
            if (windowCount === 0)
                previews.scheduleTooltip(item);
            else
                previews.hideTooltip();
            return;
        }

        if (!retainForPreview || previews.hoverItem !== item)
            styleItem.remove_style_pseudo_class('hover');
        if (previews.tooltipItem === item) {
            if (previews.isPointerInMagnifyBounds())
                previews.scheduleTooltipClose();
            else
                previews.hideTooltip();
        }
        previews.scheduleClose();
    }

    popupMenu(item, button = item._taskbarButton) {
        const previews = this._getPreviewController();
        previews.hideTooltip();
        previews.hide();
        if (item._taskbarApp._simpleTaskbarAppFolder) {
            if (button._taskbarMenu)
                this.destroyButton(button);
            this._installMenu(button, new TaskbarAppFolderMenu(
                button,
                panelArrowSide(this._settings),
                {
                    model: this._appFolderModel,
                    folderId: item._taskbarApp.folderId,
                    getAnchor: () => this._menuSource(item, button),
                }
            ), item);
            this._openMenu(button._taskbarMenu, item, button);
            return;
        }
        if (item._taskbarApp._simpleTaskbarLocation) {
            if (button._taskbarMenu)
                this.destroyButton(button);
            this._createLocationMenu(button, item._taskbarApp, item);
            const locationMenu = button._taskbarMenu;
            this._openMenu(locationMenu, item, button);
            return;
        }
        if (!button._taskbarMenu)
            this._createMenu(button, item._taskbarApp, item);

        const menu = button._taskbarMenu;
        this._openMenu(menu, item, button);
    }

    _openMenu(menu, item, button) {
        syncMenuArrowSide(menu, this._settings);
        openPopupMenu(menu);
        menu._boxPointer.setPosition(this._menuSource(item, button), 0.5);
    }

    _menuSource(item, button) {
        const source = dynamicTaskbarEnabled(this._settings) && button === item._taskbarButton
            ? item
            : button;
        return pinnedPopupSource(source);
    }

    syncFileManagerPlaces(items) {
        const enabled = this._settings.get_boolean(
            'nautilus-places-enabled'
        );
        for (const item of items) {
            if (item._taskbarApp && (item._taskbarApp._simpleTaskbarLocation ||
                item._taskbarApp._simpleTaskbarAppFolder))
                continue;
            item._taskbarButton._taskbarMenu
                ?.setFileManagerPlacesEnabled(enabled);
        }
    }

    destroyButton(button) {
        this._getPreviewController().destroyButton(button);
        button._taskbarMenu?.destroy();
        button._taskbarMenu = null;
        button._taskbarMenuManager = null;
    }

    destroy() {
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
            this._onMenuOpenStateChanged(isOpen);
            if (isOpen) {
                item.add_style_pseudo_class('hover');
            } else if (!item.hover &&
                this._getPreviewController().hoverItem !== item) {
                item.remove_style_pseudo_class('hover');
            }
        });
        menu.actor.hide();
        Main.uiGroup.add_child(menu.actor);
        menuManager.addMenu(menu);

        button._taskbarMenu = menu;
        button._taskbarMenuManager = menuManager;
    }

    _shouldKeepPreviewOpen(item, action) {
        return this._getInterestingWindows(item._taskbarApp).length > 1 &&
            action === CLICK_ACTION.TOGGLE_SHOW_PREVIEW &&
            !Main.overview._shown;
    }
}
