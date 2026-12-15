// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {ALT_TAB_GRID_SPACING, POPUP_SPACING_KEYS, START_MENU_GRID_SPACING} from '../shared/popupSpacing.js';
import {requireSwitch} from './availabilityNotices.js';
import {addCustomValueRow, addGridSpacingRow} from './customValueRows.js';

// The spacing each place has while its key is automatic, in pixels, so a
// switched on row starts where the place is. The panel boxes and the popup
// menus take theirs from the GNOME theme, which has none; the rest come from
// stylesheet.css and the renderers.
const AUTOMATIC = Object.freeze({
    panelGroups: 0,
    trayIcons: 0,
    folderMenu: 0,
    folderPopup: [2, 2],
    trayMenu: [16, 16],
    preview: 8,
    enhancedPreview: 11,
    startMenu: [5, 4],
    altTab: [12, 12],
});

// The spacing rows after Icon Spacing in the Spacing card of the Appearance
// page. Each key has only this row.
export function addAppearanceSpacingRows(card, settings, connectSettings) {
    const single = (key, title, tooltip, upper, initial) => addCustomValueRow(card, settings, {
        key,
        initial,
        title,
        tooltip,
        iconName: 'simple-taskbar-item-spacing-symbolic',
        sliderTitle: _('Spacing'),
        upper,
    }, connectSettings);
    const grid = (keys, title, tooltip, upper, initial) => addGridSpacingRow(card, settings, {
        keys,
        initial: () => initial,
        title,
        tooltip,
        upper,
    }, connectSettings);

    single('panel-group-spacing', _('Between groups'),
        _('Space between the groups of items on the panels. Off keeps the space of the theme.'), 48,
        () => AUTOMATIC.panelGroups);
    single('locations-spacing', _('Between locations'),
        _('Space between the locations. Off keeps the spacing of the application icons.'), 48,
        () => settings.get_int('icon-spacing'));
    single('tray-icon-spacing', _('Between tray icons'),
        _('Space between neighbouring tray icons on the panel. Off keeps the space of the theme.'), 48,
        () => AUTOMATIC.trayIcons);
    grid(POPUP_SPACING_KEYS.folderPopup, _('Folder popup'), _('Space between the applications of a folder popup'), 40,
        AUTOMATIC.folderPopup);
    grid(POPUP_SPACING_KEYS.tray, _('Tray icon menu'), _('Space between the icons of the tray icon arrow menu'), 48,
        AUTOMATIC.trayMenu);
    single(POPUP_SPACING_KEYS.folderMenu.spacing, _('Folder menu'), _('Space between the items of the folder menu'), 24,
        () => AUTOMATIC.folderMenu);
    single(POPUP_SPACING_KEYS.preview.spacing, _('Window previews'), _('Space between the window previews'), 40,
        () => settings.get_boolean('window-preview-enhanced-style') ? AUTOMATIC.enhancedPreview : AUTOMATIC.preview);
    const startMenu = grid(START_MENU_GRID_SPACING, _('Start menu grid'),
        _('Space between the items of the Start menu grids'), 48, AUTOMATIC.startMenu);
    requireSwitch(startMenu, settings, connectSettings, 'windows-start-menu-enabled', _('Needs Eleven Start Menu'));
    const altTab = grid(ALT_TAB_GRID_SPACING, _('Alt-Tab grid'), _('Space between the window cards of the Alt-Tab grid'), 48,
        AUTOMATIC.altTab);
    requireSwitch(altTab, settings, connectSettings, 'grid-alt-tab-enabled', _('Needs Grid Alt-Tab'));
}
