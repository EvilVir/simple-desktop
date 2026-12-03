// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {AppMenu} from 'resource:///org/gnome/shell/ui/appMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';

import {
    FileManagerPlacesSection,
    supportsFileManagerPlaces,
} from '../integration/fileManagerPlacesSection.js';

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

        this._placesSection = supportsFileManagerPlaces(
            params.fileManagerPlacesApp
        )
            ? new FileManagerPlacesSection(params.fileManagerPlacesEnabled)
            : null;
        if (this._placesSection)
            this.addMenuItem(this._placesSection.section, 0);
        this._syncWindowCloseItems();

        this._appFolderModel = params.appFolderModel ?? null;
        this._appFoldersEnabled = params.appFoldersEnabled ?? null;
        this._addToAppFolderItem = null;
        this._removeFromAppFolderItem = null;
        if (this._appFolderModel)
            this._addAppFolderItems();
    }

    open(animate) {
        this._syncAppFolderItems();
        super.open(animate);
    }

    _addAppFolderItems() {
        const index = this._getMenuItems().indexOf(
            this._toggleFavoriteItem
        ) + 1;
        this._addToAppFolderItem = new PopupMenu.PopupSubMenuMenuItem(
            _('Add to Folder')
        );
        this.addMenuItem(this._addToAppFolderItem, index);
        this._removeFromAppFolderItem = new PopupMenu.PopupMenuItem(
            _('Remove from Folder')
        );
        this._removeFromAppFolderItem.connect('activate', () => {
            if (this._app)
                this._appFolderModel.removeApp(this._app.get_id());
        });
        this.addMenuItem(this._removeFromAppFolderItem, index + 1);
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
        const subMenu = this._addToAppFolderItem.menu;
        subMenu.removeAll();
        for (const folder of folders) {
            subMenu.addAction(folder.name, () => {
                this._appFolderModel.addApp(folder.id, appId);
            });
        }
        this._addToAppFolderItem.visible = folders.length > 0;
        this._removeFromAppFolderItem.visible = Boolean(currentFolder);
    }
    setApp(app) {
        super.setApp(app);
        if (this._placesSection)
            this._placesSection.setApp(app);
    }

    setFileManagerPlacesEnabled(enabled) {
        if (this._placesSection)
            this._placesSection.setEnabled(enabled);
    }

    _updateWindowsSection() {
        super._updateWindowsSection();
        this._syncWindowCloseItems();
    }

    _updateQuitItem() {
        super._updateQuitItem();
        this._syncWindowCloseItems();
    }

    syncWindowScope() {
        this._syncWindowCloseItems();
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
        this._addToAppFolderItem = null;
        this._removeFromAppFolderItem = null;
        this._appFoldersEnabled = null;
        this._appFolderModel = null;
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
