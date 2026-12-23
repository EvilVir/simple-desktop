// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// "Normalize icon sizes" of the application buttons (taskbar, dock and the
// default panel's windows: normalize-icon-sizes, read through the bar's
// settings) and of the folder popup members
// (app-folder-popup-normalize-icon-sizes). The icon of an item is tracked
// the first time its resolution is synced; the bar's folder icon, minimized
// window thumbnails and the Start button are not St.Icons of an
// application and stay as they are.

import St from 'gi://St';

import {NormalizedIcon} from './iconNormalizer.js';

export const NORMALIZE_ICONS_KEY = 'normalize-icon-sizes';
export const FOLDER_NORMALIZE_ICONS_KEY = 'app-folder-popup-normalize-icon-sizes';

export class TaskbarIconNormalization {
    // onScaleChanged(item): the icon of item needs loading at a new scale.
    constructor({settings, onScaleChanged}) {
        this._settings = settings;
        this._onScaleChanged = onScaleChanged;
        this._icons = new Map();
        settings.connectObject(
            `changed::${NORMALIZE_ICONS_KEY}`, () => this._sync(),
            `changed::${FOLDER_NORMALIZE_ICONS_KEY}`, () => this._sync(),
            this
        );
    }

    // The factor the image of the icon of item, drawn at iconSize, is
    // loaded larger by.
    contentScale(item, iconSize) {
        return this._normalized(item, iconSize)?.scaleFor(iconSize) ?? 1;
    }

    destroy() {
        this._settings.disconnectObject(this);
        for (const [item, normalized] of this._icons) {
            item.disconnectObject(this);
            normalized?.destroy();
        }
        this._icons.clear();
        this._settings = null;
        this._onScaleChanged = null;
    }

    _enabled(item) {
        return this._settings.get_boolean(item._taskbarAppFolderId
            ? FOLDER_NORMALIZE_ICONS_KEY : NORMALIZE_ICONS_KEY);
    }

    _normalized(item, iconSize) {
        if (this._icons.has(item))
            return this._icons.get(item);

        const icon = item._taskbarIcon;
        const normalized = icon instanceof St.Icon && !item._taskbarApp?._simpleTaskbarMinimizedWindow
            ? new NormalizedIcon(icon, () => this._onScaleChanged(item))
            : null;
        this._icons.set(item, normalized);
        item.connectObject('destroy', () => {
            this._icons.get(item)?.destroy();
            this._icons.delete(item);
        }, this);
        // The caller loads the image at the scale this returns.
        normalized?.scaleFor(iconSize);
        normalized?.setEnabled(this._enabled(item), false);
        return normalized;
    }

    _sync() {
        for (const [item, normalized] of this._icons)
            normalized?.setEnabled(this._enabled(item));
    }
}
