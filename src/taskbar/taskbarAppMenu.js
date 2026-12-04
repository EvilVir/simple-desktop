// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';

import {AppMenu} from 'resource:///org/gnome/shell/ui/appMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';

import {NOTIFICATION_BADGE_HIDDEN_APPS_KEY} from '../shared/iconOverlaySettings.js';
import {
    FileManagerPlacesSection,
    supportsFileManagerPlaces,
} from '../integration/fileManagerPlacesSection.js';
import {normalizePopupMenuSeparators} from '../popupMenuUtils.js';

const WORKSPACE_RIGHT = 1;
const WORKSPACE_LEFT = -1;

function canStick(window) {
    return !window.is_always_on_all_workspaces();
}

function canChangeWorkspace(window) {
    return canStick(window) &&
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

function setItemChecked(item, checked) {
    item.setOrnament(
        checked ? PopupMenu.Ornament.CHECK : PopupMenu.Ornament.NONE
    );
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
        this._windowManagementItem = null;
        this._alwaysOnTopItem = null;
        this._alwaysOnVisibleWorkspaceItem = null;
        this._moveRightItem = null;
        this._moveLeftItem = null;
        this._killProcessItem = null;
        this._trackedWindows = new Set();
        this._normalizeLaterId = 0;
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
        this._watchItemVisibility(this);
        normalizePopupMenuSeparators(this);
    }

    _watchItemVisibility(menu) {
        for (const item of menu._getMenuItems()) {
            if (item instanceof PopupMenu.PopupSeparatorMenuItem)
                continue;

            const actor = item instanceof PopupMenu.PopupMenuSection
                ? item.actor
                : item;
            actor.disconnectObject(this);
            actor.connectObject('notify::visible',
                () => this._queueNormalize(), this);
            if (item instanceof PopupMenu.PopupMenuSection)
                this._watchItemVisibility(item);
        }
    }

    _queueNormalize() {
        if (this._normalizeLaterId || this._destroying)
            return;

        this._normalizeLaterId = global.compositor.get_laters().add(
            Meta.LaterType.BEFORE_REDRAW,
            () => {
                this._normalizeLaterId = 0;
                this._normalizeSeparators();
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    _addWindowManagementItems() {
        const index = this._getMenuItems().indexOf(this._closeWindowItem);
        this._windowManagementItem = new PopupMenu.PopupSubMenuMenuItem(
            _('Window management')
        );
        this.addMenuItem(this._windowManagementItem, index);
        this.addMenuItem(new PopupMenu.PopupSeparatorMenuItem(), index + 1);

        const subMenu = this._windowManagementItem.menu;
        this._alwaysOnTopItem = new PopupMenu.PopupMenuItem(
            _('Always on Top')
        );
        this._alwaysOnTopItem.connect('activate', () => {
            const windows = this._windowManagementTargets();
            const state = !windows.every(window => window.is_above());
            for (const window of windows) {
                if (state)
                    window.make_above();
                else
                    window.unmake_above();
            }
        });
        subMenu.addMenuItem(this._alwaysOnTopItem);

        this._alwaysOnVisibleWorkspaceItem = new PopupMenu.PopupMenuItem(
            _('Always on Visible Workspace')
        );
        this._alwaysOnVisibleWorkspaceItem.connect('activate', () => {
            const windows = this._windowManagementTargets().filter(canStick);
            const state = !windows.every(window => window.is_on_all_workspaces());
            for (const window of windows) {
                if (state)
                    window.stick();
                else
                    window.unstick();
            }
            this._syncWindowManagementItems();
        });
        subMenu.addMenuItem(this._alwaysOnVisibleWorkspaceItem);

        this._moveLeftItem = subMenu.addAction(
            _('Move to Workspace on the Left'),
            () => this._moveToNeighborWorkspace(WORKSPACE_LEFT)
        );
        this._moveRightItem = subMenu.addAction(
            _('Move to Workspace on the Right'),
            () => this._moveToNeighborWorkspace(WORKSPACE_RIGHT)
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
        this._normalizeSeparators();
    }

    _syncWindowManagementItems() {
        const windows = this._windowManagementTargets();
        this._trackWindows(windows);
        const enabled = this._appMenuSettings.get_boolean(
            'app-menu-window-management-enabled'
        );
        this._windowManagementItem.visible = enabled && windows.length > 0;
        if (!this._windowManagementItem.visible) {
            this._windowManagementItem.menu.close();
            return;
        }

        const workspaceWindows = windows.filter(canStick);
        setItemChecked(
            this._alwaysOnTopItem,
            windows.every(window => window.is_above())
        );
        this._alwaysOnVisibleWorkspaceItem.visible =
            workspaceWindows.length > 0;
        setItemChecked(
            this._alwaysOnVisibleWorkspaceItem,
            workspaceWindows.length > 0 &&
            workspaceWindows.every(window => window.is_on_all_workspaces())
        );
        this._moveRightItem.visible = windows.some(window =>
            neighborWorkspaceIndex(window, WORKSPACE_RIGHT) >= 0);
        this._moveLeftItem.visible = windows.some(window =>
            neighborWorkspaceIndex(window, WORKSPACE_LEFT) >= 0);
    }

    _trackWindows(windows) {
        for (const window of this._trackedWindows) {
            if (!windows.includes(window))
                window.disconnectObject(this);
        }
        for (const window of windows) {
            if (this._trackedWindows.has(window))
                continue;

            window.connectObject(
                'workspace-changed', () => this._refreshWhileOpen(),
                'notify::on-all-workspaces', () => this._refreshWhileOpen(),
                this
            );
        }
        this._trackedWindows = new Set(windows);
    }

    _moveToNeighborWorkspace(direction) {
        // Destinations are computed before anything moves, and a transient
        // moves together with its root, so each group is moved only once.
        const moves = [];
        const roots = new Set();
        for (const window of this._windowManagementTargets()) {
            const index = neighborWorkspaceIndex(window, direction);
            const root = window.find_root_ancestor() ?? window;
            if (index < 0 || roots.has(root))
                continue;

            roots.add(root);
            moves.push([window, index]);
        }
        for (const [window, index] of moves)
            window.change_workspace_by_index(index, false);
    }

    _killProcessIds() {
        const shellPid = new Gio.Credentials().get_unix_pid();
        const tracker = Shell.WindowTracker.get_default();
        const pids = this._windowManagementTargets()
            .filter(window => window.get_compositor_private() !== null &&
                tracker.get_window_app(window) === this._app)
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
        if (!this._appMenuSettings?.get_boolean(
            'app-menu-kill-process-enabled'))
            return;

        // GJS has no pidfd or kill(2) binding, so a PID cannot be pinned to
        // its process. The PIDs are re-derived from live windows right before
        // spawning to keep the reuse window as small as possible.
        const pids = this._killProcessIds();
        if (pids.length === 0)
            return;

        // Meta.Window.kill() only disconnects Wayland clients instead of
        // ending their process.
        try {
            const process = Gio.Subprocess.new(
                ['kill', '-KILL', '--', ...pids.map(String)],
                Gio.SubprocessFlags.STDERR_SILENCE
            );
            process.wait_check_async(null, (proc, result) => {
                try {
                    proc.wait_check_finish(result);
                } catch (error) {
                    console.warn(
                        `Simple Taskbar: Kill Process failed: ${error.message}`
                    );
                }
            });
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
        this._destroying = true;
        if (this._normalizeLaterId) {
            global.compositor.get_laters().remove(this._normalizeLaterId);
            this._normalizeLaterId = 0;
        }
        this._appMenuSettings?.disconnectObject(this);
        global.workspace_manager.disconnectObject(this);
        for (const window of this._trackedWindows ?? [])
            window.disconnectObject(this);
        this._trackedWindows = null;
        this._appMenuSettings = null;
        this._windowManagementItem = null;
        this._alwaysOnTopItem = null;
        this._alwaysOnVisibleWorkspaceItem = null;
        this._moveRightItem = null;
        this._moveLeftItem = null;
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
