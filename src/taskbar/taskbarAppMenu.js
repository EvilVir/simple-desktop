// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {AppMenu} from 'resource:///org/gnome/shell/ui/appMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';

import {NOTIFICATION_BADGE_HIDDEN_APPS_KEY} from '../shared/iconOverlaySettings.js';
import {
    FileManagerPlacesSection,
    supportsFileManagerPlaces,
} from '../integration/fileManagerPlacesSection.js';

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
        if (this._badgeSettings) {
            this._badgeItem = new PopupMenu.PopupMenuItem(
                _('Show Notification Badge')
            );
            this._badgeItem.connect('activate', () =>
                this._setBadgeVisible(!this._isBadgeVisible()));
            this.addMenuItem(this._badgeItem);
            this.moveMenuItem(
                this._badgeItem,
                this._getMenuItems().indexOf(this._toggleFavoriteItem) + 1
            );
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
            this._badgeItem.setOrnament(
                this._isBadgeVisible()
                    ? PopupMenu.Ornament.CHECK
                    : PopupMenu.Ornament.NONE
            );
        }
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
    }

    _updateQuitItem() {
        super._updateQuitItem();
        this._syncWindowCloseItems();
    }

    syncWindowScope() {
        this._syncWindowCloseItems();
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
