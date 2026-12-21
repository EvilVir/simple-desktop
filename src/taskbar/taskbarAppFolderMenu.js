// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import * as ShellEntry from 'resource:///org/gnome/shell/ui/shellEntry.js';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';

import {FOLDER_ICON_STYLE_CHOICES} from '../shared/folderIconStyles.js';
import {closePopupMenu, extentsRect, watchPopupMenuWorkspaces, watchTaskbarAppMenuOptions} from '../popupMenuUtils.js';
import {FOLDER_FALLBACK} from '../shared/interactionActions.js';
import {knownFolderFallback, knownFolderLayout, knownFolderStyle} from '../shared/pinnedItemFormat.js';
import {PopupSeparatorNormalizer} from './popupSeparatorNormalizer.js';
import {
    WindowManagementMenuItem,
    killProcessIds,
    killProcesses,
} from './taskbarWindowManagement.js';

function fallbackChoices() {
    return [
        {value: '', label: _('Default')},
        {value: FOLDER_FALLBACK.OPEN_POPUP, label: _('Open Folder')},
        {value: FOLDER_FALLBACK.NONE, label: _('Nothing')},
        {value: FOLDER_FALLBACK.LAUNCH_FIRST, label: _('Open First App')},
    ];
}

// The names the folder popup shows, each a check item after the layouts.
function nameChoices() {
    return [
        {field: 'showAppNames', label: _('Show app names')},
        {field: 'showFolderName', label: _('Show folder name')},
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
        watchTaskbarAppMenuOptions(this._appMenuSettings, this, () => this._refreshWhileOpen());
        this._app.connectObject(
            'windows-changed', () => this._refreshWhileOpen(),
            this
        );
        watchPopupMenuWorkspaces(this, () => this._refreshWhileOpen());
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
        const styles = [['', _('Default')], ...FOLDER_ICON_STYLE_CHOICES];
        parts.styleItems = styles.map(([value, label]) => ({
            value,
            item: parts.styleSubmenu.menu.addAction(value ? _(label) : label, () => {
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
        parts.layoutSubmenu.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        // A choice stores the opposite of what the popup shows now as the
        // folder's own value.
        parts.nameItems = nameChoices().map(({field, label}) => ({
            field,
            item: parts.layoutSubmenu.menu.addAction(label, () => {
                this._model.setFolderPopupShows(this._folderId, field,
                    !this._model.folderPopupShows(this._folderId, field));
            }),
        }));

        menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        menu.addAction(_('Remove Folder'), () => {
            this._model.removeFolder(this._folderId);
        });

        return parts;
    }

    _fitMenuHeight() {
        const monitor = Main.layoutManager.findIndexForActor(this.sourceActor);
        const area = Main.layoutManager.getWorkAreaForMonitor(monitor);
        const source = extentsRect(this.sourceActor);
        const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        const theme = this.actor.get_theme_node();
        const arrow = theme.get_length('-arrow-rise');
        const gap = theme.get_length('-boxpointer-gap');
        let height = area.height - 2 * arrow;
        if (this._arrowSide === St.Side.TOP)
            height = area.y + area.height - source.y2 - gap - arrow;
        else if (this._arrowSide === St.Side.BOTTOM)
            height = source.y1 - area.y - gap - arrow;
        height -= this.actor.margin_top + this.actor.margin_bottom;
        // Shell enables scrolling in an expanded submenu when the parent
        // popup reaches its CSS height limit.
        this.actor.set_style(`max-height: ${Math.max(1, Math.floor(height / scale))}px;`);
    }

    open(animate) {
        const {renameItem, renameEntryItem, styleItems, fallbackItems, layoutItems, nameItems} =
            this._folderParts;
        renameItem.show();
        renameEntryItem.hide();
        this._syncAppMenuItems();
        const style = knownFolderStyle(
            this._model.getFolder(this._folderId)?.style
        );
        for (const {value, item} of styleItems) {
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
        for (const {field, item} of nameItems) {
            item.setOrnament(this._model.folderPopupShows(this._folderId, field)
                ? PopupMenu.Ornament.CHECK
                : PopupMenu.Ornament.HIDDEN);
        }
        this._fitMenuHeight();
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
