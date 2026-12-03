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
                return controller._ignoreFavorites > 0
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

    _isGridItem(source) {
        for (let actor = source; actor; actor = actor.get_parent?.()) {
            if (actor instanceof AppDisplay || actor instanceof FolderView)
                return true;
        }
        return false;
    }

    _redisplay() {
        // AppDisplay._redisplay() also refreshes the folder views.
        Main.overview._overview?.controls?._appDisplay?._redisplay();
    }
}
