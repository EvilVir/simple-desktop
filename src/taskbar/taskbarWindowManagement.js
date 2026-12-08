// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Gio from 'gi://Gio';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';

import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';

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

export function killProcessIds(windows, ownsWindow) {
    const shellPid = new Gio.Credentials().get_unix_pid();
    const tracker = Shell.WindowTracker.get_default();
    const pids = windows
        .filter(window => window.get_compositor_private() !== null &&
            ownsWindow(tracker.get_window_app(window)))
        .map(window => window.get_pid())
        .filter(pid => pid > 0 && pid !== shellPid);
    return [...new Set(pids)];
}

export function killProcesses(pids) {
    // Meta.Window.kill() only disconnects Wayland clients instead of ending
    // their process.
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

export function appOwnsWindow(app) {
    return windowApp => windowApp !== null &&
        (app._simpleTaskbarAppFolder
            ? app.isMember(windowApp)
            : windowApp === app);
}

export function killWindowProcesses(windows, ownsWindow) {
    const pids = killProcessIds(windows, ownsWindow);
    if (pids.length > 0)
        killProcesses(pids);
}

export function setItemChecked(item, checked) {
    item.setOrnament(
        checked ? PopupMenu.Ornament.CHECK : PopupMenu.Ornament.HIDDEN
    );
}

export class WindowManagementMenuItem {
    constructor({getWindows, onChanged}) {
        this._getWindows = getWindows;
        this._onChanged = onChanged;
        this._trackedWindows = new Set();

        this.item = new PopupMenu.PopupSubMenuMenuItem(
            _('Window management')
        );
        const subMenu = this.item.menu;
        this._alwaysOnTopItem = new PopupMenu.PopupMenuItem(
            _('Always on Top')
        );
        this._alwaysOnTopItem.connect('activate', () => {
            const windows = this._getWindows();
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
            const windows = this._getWindows().filter(canStick);
            const state = !windows.every(window => window.is_on_all_workspaces());
            for (const window of windows) {
                if (state)
                    window.stick();
                else
                    window.unstick();
            }
            this.sync(this._enabled);
        });
        subMenu.addMenuItem(this._alwaysOnVisibleWorkspaceItem);

        subMenu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        this._moveLeftItem = subMenu.addAction(
            _('Move to Workspace on the Left'),
            () => this._moveToNeighborWorkspace(WORKSPACE_LEFT)
        );
        this._moveRightItem = subMenu.addAction(
            _('Move to Workspace on the Right'),
            () => this._moveToNeighborWorkspace(WORKSPACE_RIGHT)
        );
        this._enabled = false;
    }

    sync(enabled) {
        this._enabled = enabled;
        const windows = this._getWindows();
        this._trackWindows(windows);
        this.item.visible = enabled && windows.length > 0;
        if (!this.item.visible) {
            this.item.menu.close();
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
        normalizePopupMenuSeparators(this.item.menu);
    }

    destroy() {
        for (const window of this._trackedWindows)
            window.disconnectObject(this);
        this._trackedWindows = null;
        this._alwaysOnTopItem = null;
        this._alwaysOnVisibleWorkspaceItem = null;
        this._moveLeftItem = null;
        this._moveRightItem = null;
        this._getWindows = null;
        this._onChanged = null;
        this.item = null;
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
                'workspace-changed', () => this._onChanged(),
                'notify::on-all-workspaces', () => this._onChanged(),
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
        for (const window of this._getWindows()) {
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
}
