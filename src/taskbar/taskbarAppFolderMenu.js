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
        const folderMenu = this._folderItem.menu;
        this.addMenuItem(this._folderItem);

        this._renameItem = new PopupMenu.PopupMenuItem(_('Rename…'));
        this._renameItem.activate = () => this._showRenameEntry();
        folderMenu.addMenuItem(this._renameItem);

        this._renameEntryItem = new PopupMenu.PopupBaseMenuItem({
            reactive: false,
            can_focus: false,
        });
        this._renameEntry = new St.Entry({
            style_class: 'simple-taskbar-app-folder-name-entry',
            can_focus: true,
            x_expand: true,
        });
        ShellEntry.addContextMenu(this._renameEntry);
        this._renameEntry.connect('enter-event', () => {
            this._renameEntry.grab_key_focus();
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
        this._renameEntryItem.add_child(this._renameEntry);
        this._renameEntryItem.add_child(saveButton);
        this._renameEntryItem.hide();
        folderMenu.addMenuItem(this._renameEntryItem);
        this._renameEntry.clutter_text.connect(
            'activate',
            () => this._saveName()
        );
        saveButton.connect('clicked', () => this._saveName());

        // GNOME's popup menus track a single open submenu, so the choices
        // sit under headings instead of in nested submenus.
        folderMenu.addMenuItem(
            new PopupMenu.PopupSeparatorMenuItem(_('Icon Style'))
        );
        this._styleItems = iconStyleChoices().map(({value, label}) => ({
            value,
            item: folderMenu.addAction(label, () => {
                this._model.setFolderStyle(this._folderId, value);
            }),
        }));

        folderMenu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem(
            _('When No Apps Are Running')
        ));
        this._fallbackItems = fallbackChoices().map(({value, label}) => ({
            value,
            item: folderMenu.addAction(label, () => {
                this._model.setFolderFallback(this._folderId, value);
            }),
        }));

        folderMenu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        folderMenu.addAction(_('Remove Folder'), () => {
            this._model.removeFolder(this._folderId);
        });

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
            _('Kill Process'),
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

    open(animate) {
        this._renameItem.show();
        this._renameEntryItem.hide();
        this._syncAppMenuItems();
        const style = knownFolderStyle(
            this._model.getFolder(this._folderId)?.style
        );
        for (const {value, item} of this._styleItems) {
            item.setOrnament(value === style
                ? PopupMenu.Ornament.CHECK
                : PopupMenu.Ornament.NONE);
        }
        const fallback = knownFolderFallback(
            this._model.getFolder(this._folderId)?.fallback
        );
        for (const {value, item} of this._fallbackItems) {
            item.setOrnament(value === fallback
                ? PopupMenu.Ornament.CHECK
                : PopupMenu.Ornament.NONE);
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
        this._appMenuSettings = null;
        this._getInterestingWindows = null;
        this._closeApp = null;
        this._app = null;
        this._fallbackItems = null;
        this._styleItems = null;
        this._renameEntry = null;
        this._renameEntryItem = null;
        this._renameItem = null;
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
        this._quitItem.visible = this._runningMembers().length > 0;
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
        this._renameEntry.set_text(folder?.name ?? '');
        this._renameItem.hide();
        this._renameEntryItem.show();
        this._boxPointer.setPosition(this._getAnchor(), 0.5);
        this._renameEntry.grab_key_focus();
        this._renameEntry.clutter_text.set_selection(0, -1);
    }

    _saveName() {
        this._model.renameFolder(this._folderId, this._renameEntry.get_text());
        closePopupMenu(this);
    }
}
