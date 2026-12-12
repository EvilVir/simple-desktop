// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import GLib from 'gi://GLib';
import Meta from 'gi://Meta';

import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {normalizePopupMenuSeparators} from '../popupMenuUtils.js';

export class PopupSeparatorNormalizer {
    constructor(menu) {
        this._menu = menu;
        this._laterId = 0;
        this._destroyed = false;
    }

    normalize() {
        this._watchItemVisibility(this._menu, true);
        normalizePopupMenuSeparators(this._menu);
    }

    destroy() {
        this._destroyed = true;
        if (this._laterId) {
            global.compositor.get_laters().remove(this._laterId);
            this._laterId = 0;
        }
        this._watchItemVisibility(this._menu, false);
        this._menu = null;
    }

    _watchItemVisibility(menu, watch) {
        for (const item of menu._getMenuItems()) {
            if (item instanceof PopupMenu.PopupSeparatorMenuItem)
                continue;

            const actor = item instanceof PopupMenu.PopupMenuSection
                ? item.actor
                : item;
            actor.disconnectObject(this);
            if (watch) {
                actor.connectObject('notify::visible',
                    () => this._queueNormalize(), this);
            }
            if (item instanceof PopupMenu.PopupMenuSection)
                this._watchItemVisibility(item, watch);
        }
    }

    _queueNormalize() {
        if (this._laterId || this._destroyed)
            return;

        this._laterId = global.compositor.get_laters().add(
            Meta.LaterType.BEFORE_REDRAW,
            () => {
                this._laterId = 0;
                this.normalize();
                return GLib.SOURCE_REMOVE;
            }
        );
    }
}
