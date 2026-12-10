// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {highlightPlaceId, highlightPlaceIds, popupPlaceId} from '../shared/stylePlaces.js';
import {addItemOptionsResetRow, addItemOptionsSection} from './panelItemOptionRows.js';
import {addSliderRow} from './sliderRow.js';
import {addHighlightStyleRows, addStyleSelectorRow} from './styleSelectorRow.js';

export function addTrayOverflowOptionRows(rows, settings, connectSettings) {
    const appearanceGroup = addItemOptionsSection(rows, {
        title: _('Menu Appearance'),
        description: _('Background, border and blur of the tray icon arrow menu'),
    });
    addStyleSelectorRow(appearanceGroup, settings, connectSettings, popupPlaceId('tray'));
    addSliderRow(appearanceGroup, settings, {
        key: 'tray-overflow-menu-icon-size',
        title: _('Icon Size'),
        subtitle: _('Size of the icons in the menu'),
        lower: 0,
        upper: 64,
        unit: 'px',
        format: value => value === 0 ? _('Default') : `${value} px`,
    }, connectSettings);
    addSliderRow(appearanceGroup, settings, {
        key: 'tray-overflow-menu-padding',
        title: _('Padding'),
        subtitle: _('Space between the edge of the menu and the icons'),
        lower: -1,
        upper: 40,
        unit: 'px',
        format: value => value < 0 ? _('Default') : `${value} px`,
    }, connectSettings);
    addSliderRow(appearanceGroup, settings, {
        key: 'tray-overflow-menu-spacing',
        title: _('Spacing'),
        subtitle: _('Space between the icons'),
        lower: -1,
        upper: 48,
        unit: 'px',
        format: value => value < 0 ? _('Default') : `${value} px`,
    }, connectSettings);

    const highlightGroup = addItemOptionsSection(rows, {
        title: _('Highlight'),
        description: _('Hover and focus highlight of the tray icon arrow'),
    });
    addHighlightStyleRows(highlightGroup, settings, connectSettings, highlightPlaceId('tray'));

    addItemOptionsResetRow(rows, settings, [
        'tray-overflow-menu-icon-size',
        'tray-overflow-menu-padding',
        'tray-overflow-menu-spacing',
    ], [popupPlaceId('tray'), ...highlightPlaceIds(highlightPlaceId('tray'))]);
}
