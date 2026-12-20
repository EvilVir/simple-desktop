// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {getAppFavorites} from 'resource:///org/gnome/shell/ui/appFavorites.js';
import {AppDisplay, FolderView} from 'resource:///org/gnome/shell/ui/appDisplay.js';

import {SafeInjectionManager} from '../injectionManager.js';
import {decodePinnedFolder, pinnedFolderIsValid} from '../shared/pinnedItemFormat.js';

const APP_FOLDERS_KEY = 'taskbar-app-folders';

export class AppGridPinnedApps {
    constructor(settings) {
        this._settings = settings;
        this._injectionManager = null;
        this._ignoreFavorites = 0;
        this._folderMemberIds = null;
    }

    enable() {
        this._settings.connectObject(
            'changed::app-grid-pinned-apps-mode', () => this._sync(),
            `changed::${APP_FOLDERS_KEY}`, () => {
                this._folderMemberIds = null;
                this._onFoldersChanged();
            },
            this
        );
        getAppFavorites().connectObject('changed', () => this._onFoldersChanged(), this);
        this._sync();
    }

    destroy({rebuilding = false} = {}) {
        this._settings.disconnectObject(this);
        getAppFavorites().disconnectObject(this);
        this._restore(rebuilding || Main.sessionMode.isLocked);
        this._settings = null;
        this._folderMemberIds = null;
    }

    _sync() {
        if (this._settings.get_string('app-grid-pinned-apps-mode') === 'never')
            this._restore();
        else
            this._apply();
    }

    _onFoldersChanged() {
        if (this._injectionManager && this._isFoldersMode())
            this._syncDisplay();
    }

    _isFoldersMode() {
        return this._settings.get_string('app-grid-pinned-apps-mode') === 'folders';
    }

    _isInFolder(appId) {
        if (!this._folderMemberIds) {
            this._folderMemberIds = new Set(this._settings.get_strv(APP_FOLDERS_KEY)
                .filter(pinnedFolderIsValid)
                .flatMap(value => decodePinnedFolder(value).apps));
        }
        return this._folderMemberIds.has(appId);
    }

    _showsInGrid(appId) {
        return !this._isFoldersMode() || this._isInFolder(appId);
    }

    _apply() {
        if (this._injectionManager) {
            this._syncDisplay();
            return;
        }

        this._injectionManager = new SafeInjectionManager();
        const controller = this;
        // The grid, its folder views and its reorder drags all treat a
        // favourite as "not part of the grid". Hiding the favourites only
        // while those methods run keeps the dash and the taskbar unaffected.
        // A drag that starts outside the grid (a dash favourite) keeps the
        // stock placeholder and unpin-on-drop behaviour.
        const hideFavorites = (original, sourceIndex = -1) => function (...args) {
            if (sourceIndex >= 0 && !controller._isGridItem(args[sourceIndex]))
                return original.apply(this, args);

            controller._ignoreFavorites++;
            try {
                return original.apply(this, args);
            } finally {
                controller._ignoreFavorites = Math.max(0, controller._ignoreFavorites - 1);
            }
        };
        const favorites = getAppFavorites();
        this._injectionManager.overrideMethod(
            Object.getPrototypeOf(favorites),
            'isFavorite',
            original => function (appId) {
                return controller._ignoreFavorites > 0 && controller._showsInGrid(appId)
                    ? false
                    : original.call(this, appId);
            }
        );
        this._injectionManager.overrideMethod(AppDisplay.prototype, '_loadApps', original => {
            const hidden = hideFavorites(original);
            return function (...args) {
                const icons = hidden.apply(this, args);
                const placeholderId = this._placeholder?.id;
                // The placeholder stands in for the dragged app, so the real
                // icon must not show next to it.
                return placeholderId
                    ? icons.filter(icon => icon === this._placeholder || icon.id !== placeholderId)
                    : icons;
            };
        });
        this._injectionManager.overrideMethod(
            AppDisplay.prototype, '_onDragBegin', original => hideFavorites(original, 1));
        this._injectionManager.overrideMethod(
            AppDisplay.prototype, 'acceptDrop', original => hideFavorites(original, 0));
        this._injectionManager.overrideMethod(FolderView.prototype, '_loadApps', hideFavorites);
        this._syncDisplay();
    }

    _restore(skipRedisplay = false) {
        if (!this._injectionManager)
            return;

        this._injectionManager.clear();
        this._injectionManager = null;
        this._ignoreFavorites = 0;
        if (!skipRedisplay)
            this._syncDisplay();
    }

    _isGridItem(source) {
        for (let actor = source; actor; actor = actor.get_parent?.()) {
            if (actor instanceof AppDisplay || actor instanceof FolderView)
                return true;
        }
        return false;
    }

    _syncDisplay() {
        const appDisplay = Main.overview._overview?.controls?._appDisplay;
        if (this._gridNeedsRedisplay(appDisplay))
            this._redisplay(appDisplay);
    }

    _gridNeedsRedisplay(appDisplay) {
        if (!appDisplay?._appInfoList)
            return false;

        const shownIds = new Set(appDisplay._items.keys());
        for (const icon of appDisplay._folderIcons ?? []) {
            for (const id of icon.getAppIds())
                shownIds.add(id);
        }
        for (const app of getAppFavorites().getFavorites()) {
            const appInfo = app.get_app_info();
            if (!appInfo?.should_show())
                continue;
            if (appDisplay._parentalControlsManager &&
                !appDisplay._parentalControlsManager.shouldShowApp(appInfo))
                continue;

            const id = app.get_id();
            const shouldShow = Boolean(this._injectionManager) && this._showsInGrid(id);
            if (shownIds.has(id) !== shouldShow)
                return true;
        }
        return false;
    }

    _redisplay(appDisplay = Main.overview._overview?.controls?._appDisplay) {
        // AppDisplay._redisplay() also refreshes the folder views, but not
        // the folder icons' previews and visibility, which are only rebuilt
        // when a folder's or the favourites' settings change.
        if (!appDisplay)
            return;

        const folderApps = new Map(
            appDisplay._folderIcons?.map(icon => [icon, icon.getAppIds().join('\0')]) ?? []
        );
        appDisplay._redisplay();
        appDisplay._folderIcons?.forEach(icon => {
            if (folderApps.has(icon) && folderApps.get(icon) !== icon.getAppIds().join('\0'))
                icon._sync();
        });
    }
}
