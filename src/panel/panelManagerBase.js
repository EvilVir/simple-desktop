// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import GLib from 'gi://GLib';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {BLUR_MY_SHELL_UUID} from '../shared/blurMyShellUtils.js';

export class PanelManagerBase {
    constructor({
        extensionDir,
        settings,
        appSystem,
        tracker,
        favorites,
        overlayModel,
        attentionModel,
        spreadAppWindows,
        toggleDesktop = null,
        showDesktopState = null,
        trayOverflowController = null,
        openPreferences,
    }) {
        this._extensionDir = extensionDir;
        this._settings = settings;
        this._appSystem = appSystem;
        this._tracker = tracker;
        this._favorites = favorites;
        this._overlayModel = overlayModel;
        this._attentionModel = attentionModel;
        this._spreadAppWindows = spreadAppWindows;
        this._toggleDesktop = toggleDesktop;
        this._showDesktopState = showDesktopState;
        this._trayOverflowController = trayOverflowController;
        this._openPreferences = openPreferences;
        this._panels = [];
        this._rebuildId = 0;
        this._blurMyShellSyncId = 0;
        this._uiDestroyed = false;
        // The shell destroys uiGroup, and the panels with it, at exit without
        // disabling the extension. Signals emitted during that teardown must
        // not queue work that would run on the disposed panels.
        Main.uiGroup.connectObject('destroy', () => {
            this._uiDestroyed = true;
            this._removeQueuedWork();
        }, this);
    }

    destroy() {
        this._removeQueuedWork();
        Main.uiGroup.disconnectObject(this);
        Main.extensionManager.disconnectObject(this);
        this._destroyPanels();
        this._extensionDir = null;
        this._settings = null;
        this._appSystem = null;
        this._tracker = null;
        this._favorites = null;
        this._overlayModel = null;
        this._attentionModel = null;
        this._spreadAppWindows = null;
        this._toggleDesktop = null;
        this._showDesktopState = null;
        this._trayOverflowController = null;
        this._openPreferences = null;
        this._panels = null;
    }

    _panelOptions(settings, monitor) {
        return {
            extensionDir: this._extensionDir,
            settings,
            appSystem: this._appSystem,
            tracker: this._tracker,
            favorites: this._favorites,
            overlayModel: this._overlayModel,
            attentionModel: this._attentionModel,
            spreadAppWindows: this._spreadAppWindows,
            toggleDesktop: this._toggleDesktop,
            showDesktopState: this._showDesktopState,
            trayOverflowController: this._trayOverflowController,
            monitor,
            openPreferences: this._openPreferences,
        };
    }

    hasPanelAt(x, y) {
        return this._panels.some(panel => panel.containsPoint(x, y));
    }

    autoHideHiddenForOverviewAt(monitorIndex) {
        return this._panels?.some(panel =>
            panel.monitorIndex === monitorIndex && panel.autoHideHiddenForOverview) ?? false;
    }

    closeStartMenus() {
        for (const panel of this._panels)
            panel.closeStartMenus();
    }

    closePanelMenus() {
        for (const panel of this._panels)
            panel.closePanelMenu();
    }

    _removeQueuedWork() {
        if (this._rebuildId) {
            GLib.Source.remove(this._rebuildId);
            this._rebuildId = 0;
        }
        if (this._blurMyShellSyncId) {
            GLib.Source.remove(this._blurMyShellSyncId);
            this._blurMyShellSyncId = 0;
        }
    }

    _queueRebuild() {
        if (this._rebuildId || this._uiDestroyed)
            return;

        this._rebuildId = GLib.idle_add(
            GLib.PRIORITY_DEFAULT_IDLE,
            () => {
                this._rebuildId = 0;
                this._rebuild();
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    _connectBlurMyShellState() {
        Main.extensionManager.connectObject(
            'extension-state-changed',
            (_manager, extension) => {
                if (extension.uuid === BLUR_MY_SHELL_UUID)
                    this._queueBlurMyShellSync();
            },
            this
        );
    }

    _queueBlurMyShellSync() {
        if (this._blurMyShellSyncId || this._uiDestroyed)
            return;

        this._blurMyShellSyncId = GLib.idle_add(
            GLib.PRIORITY_DEFAULT_IDLE,
            () => {
                this._blurMyShellSyncId = 0;
                this._syncBlurMyShell();
                return GLib.SOURCE_REMOVE;
            }
        );
    }
}
