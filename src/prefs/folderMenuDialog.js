// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import GObject from 'gi://GObject';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {
    createPreferencesDialogButton,
    PreferencesOptionsDialog,
} from './preferencesWidgets.js';
import {addStyleGroup} from './styleSelectorRow.js';

export function createFolderMenuOptionsButton(settings) {
    return createPreferencesDialogButton(
        settings,
        _('Folder Menu Options'),
        FolderMenuOptionsDialog
    );
}

const FolderMenuOptionsDialog = GObject.registerClass(
class FolderMenuOptionsDialog extends PreferencesOptionsDialog {
    constructor({settings, parent}) {
        super({
            settings,
            parent,
            title: _('Folder Menu'),
            width: 560,
            height: 420,
        });

        const {addGroup, connectSettings} = this._dialogContent;
        addStyleGroup(addGroup, settings, connectSettings, {
            rows: [
                ['folderMenu', _('Menu Style')],
                ['folderMenuHighlight', _('Highlight Style')],
            ],
        });
    }

    _resetElements() {
        return ['folderMenu', 'folderMenuHighlight'];
    }
}
);
