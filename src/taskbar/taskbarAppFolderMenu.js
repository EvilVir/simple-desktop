// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import St from 'gi://St';

import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import * as ShellEntry from 'resource:///org/gnome/shell/ui/shellEntry.js';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';

import {closePopupMenu} from '../popupMenuUtils.js';
import {FOLDER_FALLBACK} from '../shared/interactionActions.js';
import {knownFolderFallback, knownFolderStyle} from '../shared/pinnedItemFormat.js';
import {PopupSeparatorNormalizer} from './popupSeparatorNormalizer.js';
import {
    WindowManagementMenuItem,
    killProcessIds,
    killProcesses,
} from './taskbarWindowManagement.js';

function iconStyleChoices() {
    return [
        {value: '', label: _('Default')},
        {value: 'grid', label: _('Grid')},
        {value: 'stack', label: _('Stack')},
        {value: 'fan', label: _('Fan')},
        {value: 'fan-pair', label: _('Fan (Two Icons)')},
        {value: 'duo', label: _('Duo')},
        {value: 'center', label: _('Center Stack')},
        {value: 'lead', label: _('First Icon with Counter')},
        {value: 'first', label: _('First Icon')},
    ];
}

function fallbackChoices() {
    return [
        {value: '', label: _('Default')},
        {value: FOLDER_FALLBACK.OPEN_POPUP, label: _('Open Folder')},
        {value: FOLDER_FALLBACK.NONE, label: _('Nothing')},
        {value: FOLDER_FALLBACK.LAUNCH_FIRST, label: _('Open First App')},
    ];
}

export class TaskbarAppFolderMenu extends PopupMenu.PopupMenu {
    constructor(sourceActor, side, {
        model,
        folderId,
        getAnchor,
        app,
        closeApp,
        getInterestingWindows,
        appMenuSettings,
    }) {
        super(sourceActor, 0.5, side);
        this._model = model;
        this._folderId = folderId;
        this._getAnchor = getAnchor;
        this._app = app;
        this._closeApp = closeApp;
        this._getInterestingWindows = getInterestingWindows;
        this._appMenuSettings = appMenuSettings;

        this._folderItem = new PopupMenu.PopupSubMenuMenuItem(_('Folder'));
        this.addMenuItem(this._folderItem);
        this._folderSection = new PopupMenu.PopupMenuSection();
        this.addMenuItem(this._folderSection);
        this._folderParts = [
            this._buildFolderItems(this._folderItem.menu),
            this._buildFolderItems(this._folderSection, {submenus: true}),
        ];

        this.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        this._windowManagement = new WindowManagementMenuItem({
            getWindows: () => this._getInterestingWindows(this._app),
            onChanged: () => this._refreshWhileOpen(),
        });
        this.addMenuItem(this._windowManagement.item);
        this.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        this._closeWindowsItem = this.addAction(
            _('Close all windows'),
            event => this._closeWindows(event.get_time())
        );
        this._killProcessItem = this.addAction(
            _('Kill all processes'),
            () => this._killProcesses()
        );
        this._quitItem = this.addAction(
            _('Quit'),
            event => this._quit(event.get_time())
        );

        this._separators = new PopupSeparatorNormalizer(this);
        this._appMenuSettings.connectObject(
            'changed::app-menu-window-management-enabled',
            () => this._refreshWhileOpen(),
            'changed::app-menu-kill-process-enabled',
            () => this._refreshWhileOpen(),
            this
        );
        this._app.connectObject(
            'windows-changed', () => this._refreshWhileOpen(),
            this
        );
        global.workspace_manager.connectObject(
            'workspace-added', () => this._refreshWhileOpen(),
            'workspace-removed', () => this._refreshWhileOpen(),
            'notify::n-workspaces', () => this._refreshWhileOpen(),
            this
        );
    }

    _buildFolderItems(menu, {submenus = false} = {}) {
        const parts = {};
        parts.renameItem = new PopupMenu.PopupMenuItem(_('Rename…'));
        parts.renameItem.activate = () => this._showRenameEntry();
        menu.addMenuItem(parts.renameItem);

        parts.renameEntryItem = new PopupMenu.PopupBaseMenuItem({
            reactive: false,
            can_focus: false,
        });
        parts.renameEntry = new St.Entry({
            style_class: 'simple-taskbar-app-folder-name-entry',
            can_focus: true,
            x_expand: true,
        });
        ShellEntry.addContextMenu(parts.renameEntry);
        // Both menus sit in uiGroup. When uiGroup is destroyed at shell
        // shutdown the entry's context menu goes first, and the entry's own
        // destroy handler would then destroy it a second time.
        parts.renameEntry.menu.actor.connectObject('destroy', () => {
            parts.renameEntry.menu = {destroy() {}};
        }, this);
        parts.renameEntry.connect('enter-event', () => {
            parts.renameEntry.grab_key_focus();
            return Clutter.EVENT_PROPAGATE;
        });
        const saveButton = new St.Button({
            style_class: 'simple-taskbar-app-folder-name-save',
            reactive: true,
            can_focus: true,
            child: new St.Icon({
                icon_name: 'object-select-symbolic',
                icon_size: 16,
            }),
        });
        parts.renameEntryItem.add_child(parts.renameEntry);
        parts.renameEntryItem.add_child(saveButton);
        parts.renameEntryItem.hide();
        menu.addMenuItem(parts.renameEntryItem);
        parts.renameEntry.clutter_text.connect(
            'activate',
            () => this._saveName()
        );
        saveButton.connect('clicked', () => this._saveName());

        let styleMenu = menu;
        if (submenus) {
            parts.styleSubmenu =
                new PopupMenu.PopupSubMenuMenuItem(_('Icon Style'));
            menu.addMenuItem(parts.styleSubmenu);
            styleMenu = parts.styleSubmenu.menu;
        } else {
            // GNOME's popup menus track a single open submenu. Nested
            // choices therefore stay under headings inside this submenu.
            menu.addMenuItem(
                new PopupMenu.PopupSeparatorMenuItem(_('Icon Style'))
            );
        }
        parts.styleItems = iconStyleChoices().map(({value, label}) => ({
            value,
            item: styleMenu.addAction(label, () => {
                this._model.setFolderStyle(this._folderId, value);
            }),
        }));

        let fallbackMenu = menu;
        if (submenus) {
            parts.fallbackSubmenu = new PopupMenu.PopupSubMenuMenuItem(
                _('When No Apps Are Running')
            );
            menu.addMenuItem(parts.fallbackSubmenu);
            fallbackMenu = parts.fallbackSubmenu.menu;
        } else {
            menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem(
                _('When No Apps Are Running')
            ));
        }
        parts.fallbackItems = fallbackChoices().map(({value, label}) => ({
            value,
            item: fallbackMenu.addAction(label, () => {
                this._model.setFolderFallback(this._folderId, value);
            }),
        }));

        menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        menu.addAction(_('Remove Folder'), () => {
            this._model.removeFolder(this._folderId);
        });

        return parts;
    }

    open(animate) {
        for (const {renameItem, renameEntryItem} of this._folderParts) {
            renameItem.show();
            renameEntryItem.hide();
        }
        this._syncAppMenuItems();
        const style = knownFolderStyle(
            this._model.getFolder(this._folderId)?.style
        );
        for (const {styleItems} of this._folderParts) {
            for (const {value, item} of styleItems) {
                item.setOrnament(value === style
                    ? PopupMenu.Ornament.CHECK
                    : PopupMenu.Ornament.NONE);
            }
        }
        const fallback = knownFolderFallback(
            this._model.getFolder(this._folderId)?.fallback
        );
        for (const {fallbackItems} of this._folderParts) {
            for (const {value, item} of fallbackItems) {
                item.setOrnament(value === fallback
                    ? PopupMenu.Ornament.CHECK
                    : PopupMenu.Ornament.NONE);
            }
        }
        super.open(animate);
        this._separators.normalize();
    }

    destroy() {
        this._separators.destroy();
        this._separators = null;
        this._appMenuSettings.disconnectObject(this);
        this._app.disconnectObject(this);
        global.workspace_manager.disconnectObject(this);
        this._windowManagement.destroy();
        this._windowManagement = null;
        this._closeWindowsItem = null;
        this._killProcessItem = null;
        this._quitItem = null;
        this._folderItem = null;
        this._folderSection = null;
        this._appMenuSettings = null;
        this._getInterestingWindows = null;
        this._closeApp = null;
        this._app = null;
        this._folderParts = null;
        this._getAnchor = null;
        this._model = null;
        this._folderId = null;
        super.destroy();
    }

    _refreshWhileOpen() {
        if (this.isOpen)
            this._syncAppMenuItems();
    }

    _runningMembers() {
        return this._app.getMemberApps().filter(app =>
            this._getInterestingWindows(app).length > 0);
    }

    _killableProcessIds() {
        return killProcessIds(
            this._getInterestingWindows(this._app),
            app => app !== null && this._app.isMember(app)
        );
    }

    _syncAppMenuItems() {
        this._windowManagement.sync(this._appMenuSettings.get_boolean(
            'app-menu-window-management-enabled'
        ));
        this._closeWindowsItem.visible =
            this._getInterestingWindows(this._app).length > 0;
        this._killProcessItem.visible = this._appMenuSettings.get_boolean(
            'app-menu-kill-process-enabled'
        ) && this._killableProcessIds().length > 0;
        const running = this._runningMembers().length > 0;
        this._quitItem.visible = running;
        // The Folder submenu only earns its place next to the app-wide actions.
        this._folderItem.visible = running;
        this._folderSection.actor.visible = !running;
        this._separators.normalize();
    }

    _closeWindows(timestamp) {
        for (const window of this._getInterestingWindows(this._app)) {
            if (window.get_compositor_private() !== null)
                window.delete(timestamp);
        }
    }

    _quit(timestamp) {
        for (const app of this._runningMembers())
            this._closeApp(app, timestamp);
    }

    _killProcesses() {
        if (!this._appMenuSettings.get_boolean(
            'app-menu-kill-process-enabled'))
            return;

        // The PIDs are re-derived from live windows right before killing,
        // like the app menu does, to keep the PID reuse window small.
        const pids = this._killableProcessIds();
        if (pids.length > 0)
            killProcesses(pids);
    }

    _showRenameEntry() {
        const folder = this._model.getFolder(this._folderId);
        const {renameItem, renameEntryItem, renameEntry} =
            this._folderParts[this._folderItem.visible ? 0 : 1];
        renameEntry.set_text(folder?.name ?? '');
        renameItem.hide();
        renameEntryItem.show();
        this._boxPointer.setPosition(this._getAnchor(), 0.5);
        renameEntry.grab_key_focus();
        renameEntry.clutter_text.set_selection(0, -1);
    }

    _saveName() {
        const {renameEntry} =
            this._folderParts[this._folderItem.visible ? 0 : 1];
        this._model.renameFolder(this._folderId, renameEntry.get_text());
        closePopupMenu(this);
    }
}
