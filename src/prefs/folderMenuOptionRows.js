// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {highlightPlaceId, highlightPlaceIds, popupPlaceId} from '../shared/stylePlaces.js';
import {addItemOptionsResetRow, addItemOptionsSection} from './panelItemOptionRows.js';
import {addSliderRow} from './sliderRow.js';
import {addHighlightStyleRows, addStyleSelectorRow} from './styleSelectorRow.js';

export function addFolderMenuOptionRows(rows, settings, connectSettings) {
    const appearanceGroup = addItemOptionsSection(rows, {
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

    const highlightGroup = addItemOptionsSection(rows, {
        title: _('Highlight'),
        description: _('Hover and focus highlight of the Folder Menu button'),
    });
    addHighlightStyleRows(highlightGroup, settings, connectSettings, highlightPlaceId('folderMenu'));

    addItemOptionsResetRow(rows, settings, [
        'folder-menu-padding',
        'folder-menu-spacing',
    ], [popupPlaceId('folderMenu'), ...highlightPlaceIds(highlightPlaceId('folderMenu'))]);
}
