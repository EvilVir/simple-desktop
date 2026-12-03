// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {getAppFavorites} from 'resource:///org/gnome/shell/ui/appFavorites.js';
import {AppDisplay, FolderView} from 'resource:///org/gnome/shell/ui/appDisplay.js';

import {SafeInjectionManager} from '../injectionManager.js';

export class AppGridPinnedApps {
    constructor(settings) {
        this._settings = settings;
        this._injectionManager = null;
        this._ignoreFavorites = 0;
    }

    enable() {
        this._settings.connectObject(
            'changed::app-grid-show-pinned-apps', () => this._sync(),
            this
        );
        this._sync();
    }

    destroy() {
        this._settings.disconnectObject(this);
        this._restore();
        this._settings = null;
    }

    _sync() {
        if (this._settings.get_boolean('app-grid-show-pinned-apps'))
            this._apply();
        else
            this._restore();
    }

    _apply() {
        if (this._injectionManager)
            return;

        this._injectionManager = new SafeInjectionManager();
        const controller = this;
        // The grid, its folder views and its drag handlers all treat a
        // favourite as "not part of the grid". Hiding the favourites only
        // while those methods run keeps the dash and the taskbar unaffected.
        const hideFavorites = original => function (...args) {
            controller._ignoreFavorites++;
            try {
                return original.apply(this, args);
            } finally {
                controller._ignoreFavorites--;
            }
        };
        const favorites = getAppFavorites();
        this._injectionManager.overrideMethod(
            Object.getPrototypeOf(favorites),
            'isFavorite',
            original => function (appId) {
                return controller._ignoreFavorites > 0
                    ? false
                    : original.call(this, appId);
            }
        );
        for (const method of ['_loadApps', '_onDragBegin', 'acceptDrop'])
            this._injectionManager.overrideMethod(AppDisplay.prototype, method, hideFavorites);
        this._injectionManager.overrideMethod(FolderView.prototype, '_loadApps', hideFavorites);
        this._redisplay();
    }

    _restore() {
        if (!this._injectionManager)
            return;

        this._injectionManager.clear();
        this._injectionManager = null;
        this._ignoreFavorites = 0;
        this._redisplay();
    }

    _redisplay() {
        // AppDisplay._redisplay() also refreshes the folder views.
        Main.overview._overview?.controls?._appDisplay?._redisplay();
    }
}
