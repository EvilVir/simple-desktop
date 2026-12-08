// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {AppMenu} from 'resource:///org/gnome/shell/ui/appMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';

import {normalizePopupMenuSeparators} from '../popupMenuUtils.js';
import {NOTIFICATION_BADGE_HIDDEN_APPS_KEY} from '../shared/iconOverlaySettings.js';
import {
    FileManagerPlacesSection,
    supportsFileManagerPlaces,
} from '../integration/fileManagerPlacesSection.js';
import {PopupSeparatorNormalizer} from './popupSeparatorNormalizer.js';
import {
    WindowManagementMenuItem,
    killProcessIds,
    killProcesses,
    setItemChecked,
} from './taskbarWindowManagement.js';

export class TaskbarAppMenu extends AppMenu {
    constructor(sourceActor, side, params = {}) {
        super(sourceActor, side, params);

        this._isDock = params.isDock;
        this._targetWindow = params.targetWindow ?? null;
        this._closeApp = params.closeApp;
        this._getInterestingWindows = params.getInterestingWindows;
        const quitIndex = this._getMenuItems().indexOf(this._quitItem);
        this._quitItem.destroy();
        this._quitItem = this.addAction(
            _('Quit'),
            event => this._closeApp(this._app, event.get_time())
        );
        this.moveMenuItem(this._quitItem, quitIndex);
        this._closeWindowItem = this.addAction(
            _('Close window'),
            event => {
                const window = this._targetWindow;
                if (!window || window.get_compositor_private() === null)
                    return;
                window.delete(event.get_time());
            }
        );
        this.moveMenuItem(this._closeWindowItem, quitIndex);

        this._badgeSettings = params.settings ?? null;
        this._badgeItem = null;
        this._taskbarItem = null;
        this._folderHeader = null;
        this._folderItems = [];
        this._removeFromAppFolderItem = null;
        this._appFolderModel = params.appFolderModel ?? null;
        this._appFoldersEnabled = params.appFoldersEnabled ?? null;
        if (this._badgeSettings || this._appFolderModel)
            this._addTaskbarSubmenu();
        if (this._appFolderModel)
            this._addAppFolderItems();
        if (this._badgeSettings) {
            this._taskbarItem.menu.addMenuItem(
                new PopupMenu.PopupSeparatorMenuItem()
            );
            this._badgeItem = new PopupMenu.PopupMenuItem(
                _('Show Notification Badge')
            );
            this._badgeItem.connect('activate', () =>
                this._setBadgeVisible(!this._isBadgeVisible()));
            this._taskbarItem.menu.addMenuItem(this._badgeItem);
            this._badgeSettings.connectObject(
                'changed::show-notification-badges', () => this._syncBadgeItem(),
                'changed::notification-badge-hidden-apps', () => this._syncBadgeItem(),
                this
            );
        }

        this._placesSection = supportsFileManagerPlaces(
            params.fileManagerPlacesApp
        )
            ? new FileManagerPlacesSection(params.fileManagerPlacesEnabled)
            : null;
        if (this._placesSection)
            this.addMenuItem(this._placesSection.section, 0);
        this._syncWindowCloseItems();

        this._appMenuSettings = params.appMenuSettings ?? null;
        this._windowManagement = null;
        this._killProcessItem = null;
        this._separators = new PopupSeparatorNormalizer(this);
        if (this._appMenuSettings) {
            this._addWindowManagementItems();
            this._addKillProcessItem();
            this._updateDetailsVisibility();
            this._appMenuSettings.connectObject(
                'changed::app-menu-window-management-enabled',
                () => this._refreshWhileOpen(),
                'changed::app-menu-kill-process-enabled',
                () => this._refreshWhileOpen(),
                'changed::app-menu-app-details-enabled',
                () => this._refreshWhileOpen(),
                this
            );
            global.workspace_manager.connectObject(
                'workspace-added', () => this._refreshWhileOpen(),
                'workspace-removed', () => this._refreshWhileOpen(),
                'notify::n-workspaces', () => this._refreshWhileOpen(),
                this
            );
        }
    }

    open(animate) {
        this._syncAppFolderItems();
        this._syncTaskbarItem();
        if (this._appMenuSettings) {
            this._updateDetailsVisibility();
            this._syncAppMenuItems();
        }
        super.open(animate);
        if (this._appMenuSettings)
            this._normalizeSeparators();
    }

    _refreshWhileOpen() {
        if (!this.isOpen)
            return;

        this._updateDetailsVisibility();
        this._syncAppMenuItems();
    }

    _normalizeSeparators() {
        this._separators.normalize();
    }

    _addWindowManagementItems() {
        const index = this._getMenuItems().indexOf(this._closeWindowItem);
        this._windowManagement = new WindowManagementMenuItem({
            getWindows: () => this._windowManagementTargets(),
            onChanged: () => this._refreshWhileOpen(),
        });
        this.addMenuItem(this._windowManagement.item, index);
        this.addMenuItem(new PopupMenu.PopupSeparatorMenuItem(), index + 1);
    }

    _addKillProcessItem() {
        this._killProcessItem = this.addAction(
            _('Kill process'),
            () => this._killProcesses()
        );
        this.moveMenuItem(
            this._killProcessItem,
            this._getMenuItems().indexOf(this._quitItem)
        );
    }

    _windowManagementTargets() {
        const targetWindow = this._targetWindow;
        if (targetWindow) {
            return targetWindow.get_compositor_private() !== null
                ? [targetWindow]
                : [];
        }

        return this._app ? this._getInterestingWindows(this._app) : [];
    }

    _syncAppMenuItems() {
        if (!this._appMenuSettings)
            return;

        this._syncWindowManagementItems();
        this._syncKillProcessItem();
        this._normalizeSeparators();
    }

    _syncWindowManagementItems() {
        this._windowManagement.sync(this._appMenuSettings.get_boolean(
            'app-menu-window-management-enabled'
        ));
    }

    _killProcessIds() {
        return killProcessIds(
            this._windowManagementTargets(),
            app => app === this._app
        );
    }

    _syncKillProcessItem() {
        this._killProcessItem.visible = this._appMenuSettings.get_boolean(
            'app-menu-kill-process-enabled'
        ) && this._killProcessIds().length > 0;
    }

    _killProcesses() {
        if (!this._appMenuSettings?.get_boolean(
            'app-menu-kill-process-enabled'))
            return;

        // GJS has no pidfd or kill(2) binding, so a PID cannot be pinned to
        // its process. The PIDs are re-derived from live windows right before
        // spawning to keep the reuse window as small as possible.
        const pids = this._killProcessIds();
        if (pids.length === 0)
            return;

        killProcesses(pids);
    }

    _updateDetailsVisibility() {
        super._updateDetailsVisibility();
        if (!this._appMenuSettings)
            return;

        if (!this._appMenuSettings.get_boolean('app-menu-app-details-enabled'))
            this._detailsItem.visible = false;
        this._normalizeSeparators();
    }

    // GNOME's PopupSubMenu does not nest well, so the folder choices are a
    // flat group under a heading inside the Taskbar submenu.
    _addTaskbarSubmenu() {
        const index = this._getMenuItems().indexOf(this._toggleFavoriteItem);
        this._toggleFavoriteItem.destroy();
        this._taskbarItem = new PopupMenu.PopupSubMenuMenuItem(
            this._isDock ? _('Dock') : _('Taskbar')
        );
        this.addMenuItem(this._taskbarItem, index);
        this._toggleFavoriteItem = this._taskbarItem.menu.addAction('', () => {
            const appId = this._app.get_id();
            if (this._appFavorites.isFavorite(appId))
                this._appFavorites.removeFavorite(appId);
            else
                this._appFavorites.addFavorite(appId);
        });
        this._updateFavoriteItem();
    }

    _syncTaskbarItem() {
        if (!this._taskbarItem)
            return;

        const subMenu = this._taskbarItem.menu;
        normalizePopupMenuSeparators(subMenu);
        const hasContent = subMenu._getMenuItems().some(item =>
            !(item instanceof PopupMenu.PopupSeparatorMenuItem) &&
            item.visible);
        this._taskbarItem.visible = hasContent;
        if (!hasContent)
            subMenu.close();
    }

    _addAppFolderItems() {
        const subMenu = this._taskbarItem.menu;
        this._folderHeader = new PopupMenu.PopupSeparatorMenuItem(
            _('Add to Folder')
        );
        subMenu.addMenuItem(this._folderHeader);
        this._removeFromAppFolderItem = new PopupMenu.PopupMenuItem(
            _('Remove from Folder')
        );
        this._removeFromAppFolderItem.connect('activate', () => {
            if (this._app)
                this._appFolderModel.removeApp(this._app.get_id());
        });
        subMenu.addMenuItem(this._removeFromAppFolderItem);
    }

    _syncAppFolderItems() {
        if (!this._appFolderModel)
            return;

        const appId = this._app?.get_id();
        const enabled = Boolean(appId) &&
            this._appFoldersEnabled() &&
            !this._app.is_window_backed() &&
            this._appFavorites.isFavorite(appId);
        const currentFolder = enabled
            ? this._appFolderModel.getFolderForApp(appId)
            : null;
        const folders = enabled && this._appFolderModel.canReorderFavorites()
            ? this._appFolderModel.getFolders().filter(folder =>
                folder !== currentFolder
            )
            : [];
        const subMenu = this._taskbarItem.menu;
        for (const item of this._folderItems)
            item.destroy();
        const index = subMenu._getMenuItems().indexOf(this._folderHeader) + 1;
        this._folderItems = folders.map((folder, i) => {
            const item = new PopupMenu.PopupMenuItem(folder.name);
            item.connect('activate', () =>
                this._appFolderModel.addApp(folder.id, appId));
            subMenu.addMenuItem(item, index + i);
            return item;
        });
        this._folderHeader.visible = folders.length > 0;
        this._removeFromAppFolderItem.visible = Boolean(currentFolder);
        this._syncTaskbarItem();
    }

    setApp(app) {
        super.setApp(app);
        if (this._placesSection)
            this._placesSection.setApp(app);
        this._syncBadgeItem();
    }

    _syncBadgeItem() {
        if (!this._badgeItem)
            return;

        const appId = this._app?.get_id();
        this._badgeItem.visible = Boolean(appId) &&
            this._badgeSettings.get_boolean('show-notification-badges');
        if (appId) {
            setItemChecked(this._badgeItem, this._isBadgeVisible());
        }
        this._syncTaskbarItem();
    }

    _isBadgeVisible() {
        const appId = this._app?.get_id();
        return !this._badgeSettings.get_strv(NOTIFICATION_BADGE_HIDDEN_APPS_KEY).includes(appId);
    }

    _setBadgeVisible(visible) {
        const appId = this._app?.get_id();
        if (!appId)
            return;

        const hidden = this._badgeSettings.get_strv(NOTIFICATION_BADGE_HIDDEN_APPS_KEY)
            .filter(id => id !== appId);
        if (!visible)
            hidden.push(appId);
        this._badgeSettings.set_strv(NOTIFICATION_BADGE_HIDDEN_APPS_KEY, hidden);
    }

    setFileManagerPlacesEnabled(enabled) {
        if (this._placesSection)
            this._placesSection.setEnabled(enabled);
    }

    _updateWindowsSection() {
        super._updateWindowsSection();
        this._syncWindowCloseItems();
        this._syncAppMenuItems();
    }

    _updateQuitItem() {
        super._updateQuitItem();
        this._syncWindowCloseItems();
        this._syncAppMenuItems();
    }

    syncWindowScope() {
        this._syncWindowCloseItems();
        this._syncAppMenuItems();
    }

    _syncWindowCloseItems() {
        if (!this._closeWindowItem)
            return;

        const targetWindow = this._targetWindow;
        const targetAvailable = Boolean(
            targetWindow &&
            targetWindow.get_compositor_private() !== null
        );
        this._closeWindowItem.visible = targetAvailable;
        if (targetAvailable)
            this._closeWindowItem.setSensitive(targetWindow.can_close());

        if (!this._app)
            return;

        const windows = this._getInterestingWindows(this._app);
        if (!targetWindow) {
            this._quitItem.visible = windows.length > 0;
            return;
        }

        this._quitItem.visible = windows.length > 1;
        this._quitItem.label.text = _('Close all windows');
    }

    destroy() {
        this._separators.destroy();
        this._separators = null;
        this._appMenuSettings?.disconnectObject(this);
        global.workspace_manager.disconnectObject(this);
        this._windowManagement?.destroy();
        this._windowManagement = null;
        this._appMenuSettings = null;
        this._killProcessItem = null;
        this._taskbarItem = null;
        this._folderHeader = null;
        this._folderItems = null;
        this._removeFromAppFolderItem = null;
        this._appFoldersEnabled = null;
        this._appFolderModel = null;
        this._badgeSettings?.disconnectObject(this);
        this._badgeSettings = null;
        this._badgeItem = null;
        this._targetWindow = null;
        this._closeWindowItem = null;
        if (this._placesSection) {
            this._placesSection.destroy();
            this._placesSection = null;
        }
        this._closeApp = null;
        this._getInterestingWindows = null;
        this._isDock = false;
        super.destroy();
    }

    _updateFavoriteItem() {
        super._updateFavoriteItem();
        this._syncTaskbarItem();
        if (!this._toggleFavoriteItem.visible || !this._app)
            return;

        const isPinned = this._appFavorites.isFavorite(this._app.get_id());
        if (this._isDock) {
            this._toggleFavoriteItem.label.text = isPinned
                ? _('Unpin from Dock')
                : _('Pin to Dock');
            return;
        }

        this._toggleFavoriteItem.label.text = isPinned
            ? _('Unpin from Taskbar')
            : _('Pin to Taskbar');
    }
}
