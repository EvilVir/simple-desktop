// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import GObject from 'gi://GObject';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {HIGHLIGHT_STYLE_SCOPES, highlightScopeKeys} from '../shared/highlightStyleScopes.js';
import {
    POPUP_STYLE_SCOPES,
    popupStyleOverrideKeys,
} from '../shared/popupStyleSettings.js';
import {addHighlightStyleOverrideRows} from './highlightOverrideRows.js';
import {addPopupStyleOverrideRows} from './popupAppearanceGroup.js';
import {
    createPreferencesDialogButton,
    PreferencesOptionsDialog,
} from './preferencesWidgets.js';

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
            height: 560,
        });

        const {addGroup, connectSettings} = this._dialogContent;
        const appearanceGroup = addGroup({
            title: _('Menu Appearance'),
            description: _('Background, border and blur of the folder menu'),
        });
        addPopupStyleOverrideRows(appearanceGroup, settings, connectSettings,
            POPUP_STYLE_SCOPES.folderMenu, {
                override: _('Give the folder menu its own background, border and blur'),
                transparency: _('How see-through the folder menu is'),
                borderTransparency: _('How see-through the folder menu border is'),
                blur: _('Blur the content behind the folder menu'),
                blurMode: _('Choose what is blurred behind the folder menu'),
            });

        const highlightGroup = addGroup({
            title: _('Highlight'),
            description: _('Hover and focus highlight of the Folder Menu button'),
        });
        addHighlightStyleOverrideRows(highlightGroup, settings, connectSettings,
            HIGHLIGHT_STYLE_SCOPES.folderMenu, {
                override: _('Give the Folder Menu button its own hover and focus highlight'),
            });
    }

    _resetKeys() {
        return [
            ...popupStyleOverrideKeys(POPUP_STYLE_SCOPES.folderMenu),
            ...highlightScopeKeys(HIGHLIGHT_STYLE_SCOPES.folderMenu),
        ];
    }
}
);
