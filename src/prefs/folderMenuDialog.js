// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import GObject from 'gi://GObject';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {highlightPlaceId, highlightPlaceIds, popupPlaceId} from '../shared/stylePlaces.js';
import {
    createPreferencesDialogButton,
    PreferencesOptionsDialog,
} from './preferencesWidgets.js';
import {addSliderRow} from './sliderRow.js';
import {addHighlightStyleRows, addStyleSelectorRow} from './styleSelectorRow.js';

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
        const appearanceGroup = addGroup({
            title: _('Menu Appearance'),
            description: _('Background, border and blur of the folder menu'),
        });
        addStyleSelectorRow(appearanceGroup, settings, connectSettings, popupPlaceId('folderMenu'));
        addSliderRow(appearanceGroup, settings, {
            key: 'folder-menu-padding',
            title: _('Padding'),
            subtitle: _('Space between the edge of the menu and its items'),
            lower: -1,
            upper: 40,
            unit: 'px',
            format: value => value < 0 ? _('Default') : `${value} px`,
        }, connectSettings);
        addSliderRow(appearanceGroup, settings, {
            key: 'folder-menu-spacing',
            title: _('Spacing'),
            subtitle: _('Space between the items'),
            lower: -1,
            upper: 24,
            unit: 'px',
            format: value => value < 0 ? _('Default') : `${value} px`,
        }, connectSettings);

        const highlightGroup = addGroup({
            title: _('Highlight'),
            description: _('Hover and focus highlight of the Folder Menu button'),
        });
        addHighlightStyleRows(highlightGroup, settings, connectSettings, highlightPlaceId('folderMenu'));
    }

    _resetPlaces() {
        return [popupPlaceId('folderMenu'), ...highlightPlaceIds(highlightPlaceId('folderMenu'))];
    }

    _resetKeys() {
        return ['folder-menu-padding', 'folder-menu-spacing'];
    }
}
);
