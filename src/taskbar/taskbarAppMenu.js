// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Gio from 'gi://Gio';
import Meta from 'gi://Meta';

import {AppMenu} from 'resource:///org/gnome/shell/ui/appMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';

import {
    FileManagerPlacesSection,
    supportsFileManagerPlaces,
} from '../integration/fileManagerPlacesSection.js';
import {normalizePopupMenuSeparators} from '../popupMenuUtils.js';

const WORKSPACE_RIGHT = 1;
const WORKSPACE_LEFT = -1;

function canChangeWorkspace(window) {
    return !window.is_always_on_all_workspaces() &&
        (!Meta.prefs_get_workspaces_only_on_primary() ||
            window.is_on_primary_monitor());
}

function neighborWorkspaceIndex(window, direction) {
    const workspace = window.get_workspace();
    if (!workspace || window.is_on_all_workspaces() ||
        !canChangeWorkspace(window))
        return -1;

    const index = workspace.index() + direction;
    return index >= 0 && index < global.workspace_manager.get_n_workspaces()
        ? index
        : -1;
}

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

        this._appMenuSettings = params.appMenuSettings ?? null;
        this._windowManagementItem = null;
        this._alwaysOnTopItem = null;
        this._alwaysOnVisibleWorkspaceItem = null;
        this._moveRightItem = null;
        this._moveLeftItem = null;
        this._killProcessItem = null;
        this._syncingWindowManagement = false;
        if (this._appMenuSettings) {
            this._addWindowManagementItems();
            this._addKillProcessItem();
            this._updateDetailsVisibility();
        }
    }

    open(animate) {
        this._syncAppFolderItems();
        if (this._appMenuSettings) {
            this._updateDetailsVisibility();
            this._syncAppMenuItems();
        }
        super.open(animate);
        if (this._appMenuSettings)
            normalizePopupMenuSeparators(this);
    }

    _addWindowManagementItems() {
        const index = this._getMenuItems().indexOf(this._closeWindowItem);
        this._windowManagementItem = new PopupMenu.PopupSubMenuMenuItem(
            _('Window management')
        );
        this.addMenuItem(this._windowManagementItem, index);
        this.addMenuItem(new PopupMenu.PopupSeparatorMenuItem(), index + 1);

        const subMenu = this._windowManagementItem.menu;
        this._alwaysOnTopItem = new PopupMenu.PopupSwitchMenuItem(
            _('Always on Top'),
            false
        );
        this._alwaysOnTopItem.connect('toggled', (_item, state) => {
            if (this._syncingWindowManagement)
                return;

            for (const window of this._windowManagementTargets()) {
                if (state)
                    window.make_above();
                else
                    window.unmake_above();
            }
        });
        subMenu.addMenuItem(this._alwaysOnTopItem);

        this._alwaysOnVisibleWorkspaceItem = new PopupMenu.PopupSwitchMenuItem(
            _('Always on Visible Workspace'),
            false
        );
        this._alwaysOnVisibleWorkspaceItem.connect('toggled', (_item, state) => {
            if (this._syncingWindowManagement)
                return;

            for (const window of this._windowManagementTargets()) {
                if (!canChangeWorkspace(window))
                    continue;

                if (state)
                    window.stick();
                else
                    window.unstick();
            }
            this._syncWindowManagementItems();
        });
        subMenu.addMenuItem(this._alwaysOnVisibleWorkspaceItem);

        this._moveRightItem = subMenu.addAction(
            _('Move to Workspace on the Right'),
            () => this._moveToNeighborWorkspace(WORKSPACE_RIGHT)
        );
        this._moveLeftItem = subMenu.addAction(
            _('Move to Workspace on the Left'),
            () => this._moveToNeighborWorkspace(WORKSPACE_LEFT)
        );
    }

    _addKillProcessItem() {
        this._killProcessItem = this.addAction(
            _('Kill Process'),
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
        normalizePopupMenuSeparators(this);
    }

    _syncWindowManagementItems() {
        const windows = this._windowManagementTargets();
        const enabled = this._appMenuSettings.get_boolean(
            'app-menu-window-management-enabled'
        );
        this._windowManagementItem.visible = enabled && windows.length > 0;
        if (!this._windowManagementItem.visible) {
            this._windowManagementItem.menu.close();
            return;
        }

        const workspaceWindows = windows.filter(canChangeWorkspace);
        this._syncingWindowManagement = true;
        this._alwaysOnTopItem.setToggleState(
            windows.every(window => window.is_above())
        );
        this._alwaysOnVisibleWorkspaceItem.visible =
            workspaceWindows.length > 0;
        this._alwaysOnVisibleWorkspaceItem.setToggleState(
            workspaceWindows.length > 0 &&
            workspaceWindows.every(window => window.is_on_all_workspaces())
        );
        this._syncingWindowManagement = false;
        this._moveRightItem.visible = windows.some(window =>
            neighborWorkspaceIndex(window, WORKSPACE_RIGHT) >= 0);
        this._moveLeftItem.visible = windows.some(window =>
            neighborWorkspaceIndex(window, WORKSPACE_LEFT) >= 0);
    }

    _moveToNeighborWorkspace(direction) {
        for (const window of this._windowManagementTargets()) {
            const index = neighborWorkspaceIndex(window, direction);
            if (index >= 0)
                window.change_workspace_by_index(index, false);
        }
    }

    _killProcessIds() {
        const shellPid = new Gio.Credentials().get_unix_pid();
        const pids = this._windowManagementTargets()
            .map(window => window.get_pid())
            .filter(pid => pid > 0 && pid !== shellPid);
        return [...new Set(pids)];
    }

    _syncKillProcessItem() {
        this._killProcessItem.visible = this._appMenuSettings.get_boolean(
            'app-menu-kill-process-enabled'
        ) && this._killProcessIds().length > 0;
    }

    _killProcesses() {
        const pids = this._killProcessIds();
        if (pids.length === 0)
            return;

        // GJS has no binding for kill(2), and Meta.Window.kill() only
        // disconnects Wayland clients instead of ending their process.
        try {
            Gio.Subprocess.new(
                ['kill', '-KILL', '--', ...pids.map(String)],
                Gio.SubprocessFlags.STDERR_SILENCE
            );
        } catch (error) {
            logError(error, 'Unable to kill process');
        }
    }

    _updateDetailsVisibility() {
        super._updateDetailsVisibility();
        if (!this._appMenuSettings)
            return;

        if (!this._appMenuSettings.get_boolean('app-menu-app-details-enabled'))
            this._detailsItem.visible = false;
        normalizePopupMenuSeparators(this);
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
        this._appMenuSettings = null;
        this._windowManagementItem = null;
        this._alwaysOnTopItem = null;
        this._alwaysOnVisibleWorkspaceItem = null;
        this._moveRightItem = null;
        this._moveLeftItem = null;
        this._killProcessItem = null;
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
