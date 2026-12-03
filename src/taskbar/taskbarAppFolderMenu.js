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

function iconStyleChoices() {
    return [
        {value: '', label: _('Default')},
        {value: 'grid', label: _('Grid')},
        {value: 'stack', label: _('Stack')},
        {value: 'fan', label: _('Fan')},
        {value: 'fan-pair', label: _('Fan (Two Icons)')},
        {value: 'row', label: _('Row')},
        {value: 'duo', label: _('Duo')},
        {value: 'center', label: _('Center Stack')},
        {value: 'lead', label: _('Lead')},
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
    constructor(sourceActor, side, {model, folderId, getAnchor}) {
        super(sourceActor, 0.5, side);
        this._model = model;
        this._folderId = folderId;
        this._getAnchor = getAnchor;

        this._renameItem = new PopupMenu.PopupMenuItem(_('Rename…'));
        this._renameItem.activate = () => this._showRenameEntry();
        this.addMenuItem(this._renameItem);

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
        this.addMenuItem(this._renameEntryItem);
        this._renameEntry.clutter_text.connect(
            'activate',
            () => this._saveName()
        );
        saveButton.connect('clicked', () => this._saveName());

        this._styleItem = new PopupMenu.PopupSubMenuMenuItem(_('Icon Style'));
        this._styleItems = iconStyleChoices().map(({value, label}) => ({
            value,
            item: this._styleItem.menu.addAction(label, () => {
                this._model.setFolderStyle(this._folderId, value);
            }),
        }));
        this.addMenuItem(this._styleItem);

        this._fallbackItem = new PopupMenu.PopupSubMenuMenuItem(
            _('When No Apps Are Running')
        );
        this._fallbackItems = fallbackChoices().map(({value, label}) => ({
            value,
            item: this._fallbackItem.menu.addAction(label, () => {
                this._model.setFolderFallback(this._folderId, value);
            }),
        }));
        this.addMenuItem(this._fallbackItem);

        this.addAction(_('Remove Folder'), () => {
            this._model.removeFolder(this._folderId);
        });
    }

    open(animate) {
        this._renameItem.show();
        this._renameEntryItem.hide();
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
    }

    destroy() {
        this._fallbackItems = null;
        this._fallbackItem = null;
        this._styleItems = null;
        this._styleItem = null;
        this._renameEntry = null;
        this._renameEntryItem = null;
        this._renameItem = null;
        this._getAnchor = null;
        this._model = null;
        this._folderId = null;
        super.destroy();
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
