// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import AccountsService from 'gi://AccountsService';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';

import * as UserWidget from 'resource:///org/gnome/shell/ui/userWidget.js';

export class StartMenuUserDetails {
    constructor({avatarStyleClass, avatarSize}) {
        this._user = AccountsService.UserManager
            .get_default()
            .get_user(GLib.get_user_name());
        this._textureCache = St.TextureCache.get_default();
        this._pictureRevision = GLib.get_monotonic_time();
        this.avatar = new UserWidget.Avatar(this._user, {
            styleClass: avatarStyleClass,
            iconSize: avatarSize,
        });
        this.avatar.y_align = Clutter.ActorAlign.CENTER;
        this.nameLabel = new St.Label({
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._user.connectObject(
            'notify::is-loaded', () => this._sync(),
            'changed', () => this._sync(),
            this
        );
        this._textureCache.connectObject('texture-file-changed', (_cache, file) => {
            if (file.get_path() !== this._user.get_icon_file())
                return;
            this._pictureRevision = GLib.get_monotonic_time();
            this._sync();
        }, this);
        this._sync();
    }

    destroy() {
        this._user.disconnectObject(this);
        this._textureCache.disconnectObject(this);
        this._textureCache = null;
        this._user = null;
        this.avatar = null;
        this.nameLabel = null;
    }

    _sync() {
        this.avatar.update();
        if (this.avatar.style)
            this.avatar.style += `-simple-taskbar-picture-revision: ${this._pictureRevision};`;
        this.nameLabel.text = this._user.get_real_name() || GLib.get_user_name();
    }
}
