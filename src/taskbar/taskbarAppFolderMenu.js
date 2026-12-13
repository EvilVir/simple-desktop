// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import St from 'gi://St';

import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import * as ShellEntry from 'resource:///org/gnome/shell/ui/shellEntry.js';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';

import {closePopupMenu} from '../popupMenuUtils.js';
import {FOLDER_FALLBACK} from '../shared/interactionActions.js';
import {knownFolderFallback, knownFolderLayout, knownFolderStyle} from '../shared/pinnedItemFormat.js';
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
        {value: 'custom', label: _('Custom Icon')},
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

function layoutChoices() {
    return [
        {value: '', label: _('Default')},
        {value: 'grid', label: _('Grid')},
        {value: 'list', label: _('List')},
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

        this._folderParts = this._buildFolderItems(this);

        this.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        this._windowManagement = new WindowManagementMenuItem({
            getWindows: () => this._getInterestingWindows(this._app),
            onChanged: () => this._refreshWhileOpen(),
        });
        this.addMenuItem(this._windowManagement.item);
        this.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        this._killProcessItem = this.addAction(
            _('Kill all processes'),
            () => this._killProcesses()
        );
        this._quitItem = this.addAction(
            _('Quit all processes'),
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

    _buildFolderItems(menu) {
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

        menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        parts.styleSubmenu =
            new PopupMenu.PopupSubMenuMenuItem(_('Icon Style'));
        menu.addMenuItem(parts.styleSubmenu);
        parts.styleItems = iconStyleChoices().map(({value, label}) => ({
            value,
            item: parts.styleSubmenu.menu.addAction(label, () => {
                this._model.setFolderStyle(this._folderId, value);
            }),
        }));

        parts.fallbackSubmenu = new PopupMenu.PopupSubMenuMenuItem(
            _('Default action')
        );
        menu.addMenuItem(parts.fallbackSubmenu);
        parts.fallbackItems = fallbackChoices().map(({value, label}) => ({
            value,
            item: parts.fallbackSubmenu.menu.addAction(label, () => {
                this._model.setFolderFallback(this._folderId, value);
            }),
        }));

        parts.layoutSubmenu = new PopupMenu.PopupSubMenuMenuItem(
            _('Popup layout')
        );
        menu.addMenuItem(parts.layoutSubmenu);
        parts.layoutItems = layoutChoices().map(({value, label}) => ({
            value,
            item: parts.layoutSubmenu.menu.addAction(label, () => {
                this._model.setFolderLayout(this._folderId, value);
            }),
        }));

        menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        menu.addAction(_('Remove Folder'), () => {
            this._model.removeFolder(this._folderId);
        });

        return parts;
    }

    open(animate) {
        const {renameItem, renameEntryItem, styleItems, fallbackItems, layoutItems} =
            this._folderParts;
        renameItem.show();
        renameEntryItem.hide();
        this._syncAppMenuItems();
        const style = knownFolderStyle(
            this._model.getFolder(this._folderId)?.style
        );
        const hasIcon = Boolean(this._model.getFolder(this._folderId)?.icon);
        for (const {value, item} of styleItems) {
            item.visible = value !== 'custom' || hasIcon;
            item.setOrnament(value === style
                ? PopupMenu.Ornament.CHECK
                : PopupMenu.Ornament.HIDDEN);
        }
        const fallback = knownFolderFallback(
            this._model.getFolder(this._folderId)?.fallback
        );
        for (const {value, item} of fallbackItems) {
            item.setOrnament(value === fallback
                ? PopupMenu.Ornament.CHECK
                : PopupMenu.Ornament.HIDDEN);
        }
        const layout = knownFolderLayout(
            this._model.getFolder(this._folderId)?.layout
        );
        for (const {value, item} of layoutItems) {
            item.setOrnament(value === layout
                ? PopupMenu.Ornament.CHECK
                : PopupMenu.Ornament.HIDDEN);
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
        this._killProcessItem = null;
        this._quitItem = null;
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
        this._killProcessItem.visible = this._appMenuSettings.get_boolean(
            'app-menu-kill-process-enabled'
        ) && this._killableProcessIds().length > 0;
        this._quitItem.visible = this._runningMembers().length > 0;
        this._separators.normalize();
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
        const {renameItem, renameEntryItem, renameEntry} = this._folderParts;
        renameEntry.set_text(folder?.name ?? '');
        renameItem.hide();
        renameEntryItem.show();
        this._boxPointer.setPosition(this._getAnchor(), 0.5);
        renameEntry.grab_key_focus();
        renameEntry.clutter_text.set_selection(0, -1);
    }

    _saveName() {
        const {renameEntry} = this._folderParts;
        this._model.renameFolder(this._folderId, renameEntry.get_text());
        closePopupMenu(this);
    }
}
