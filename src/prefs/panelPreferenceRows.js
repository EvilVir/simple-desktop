// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Adw from 'gi://Adw';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {WINDOWS_XP_COLOR_SCHEME_KEY} from '../shared/windowsXpTheme.js';
import {addChoiceCards, drawWindowsXpScheme} from './choiceCards.js';
import {createAppIconPainter} from './featurePreview.js';
import {createStartImagePainter} from './previewIcons.js';
import {addComboRow} from './preferencesWidgets.js';
import {addIcon} from './panelShapeRows.js';
import {windowsXpColorSchemeChoices} from './windowsXpColorSchemes.js';

export function addWindowsXpColorRow(group, settings, connectSettings) {
    const row = addComboRow(group, settings, {
        key: WINDOWS_XP_COLOR_SCHEME_KEY,
        title: _('Color Scheme'),
        choices: windowsXpColorSchemeChoices(),
    }, connectSettings);
    row.tooltip_text = _('Choose the colors of the Windows XP taskbar and Start Menu');
    return addIcon(row, 'applications-graphics-symbolic');
}

export function createScenePainters(connectSettings) {
    return area => ({
        icons: createAppIconPainter(area, connectSettings).paint,
        images: createStartImagePainter(area),
    });
}

export function addWindowsXpColorCards(page, settings, connectSettings) {
    const group = new Adw.PreferencesGroup({title: _('Color Scheme')});
    page.add(group);
    group.tooltip_text = _('Choose the colors of the Windows XP taskbar and Start Menu');
    const cards = addChoiceCards(group, {
        choices: windowsXpColorSchemeChoices().map(choice => ({
            ...choice,
            draw: drawWindowsXpScheme(choice.value, {startMenu: true}),
        })),
        columns: 3,
        onSelected: colorScheme => settings.set_string(WINDOWS_XP_COLOR_SCHEME_KEY, colorScheme),
        connectSettings,
        createPainters: createScenePainters(connectSettings),
    });
    const sync = () => cards.setActive(settings.get_string(WINDOWS_XP_COLOR_SCHEME_KEY));
    connectSettings(settings, `changed::${WINDOWS_XP_COLOR_SCHEME_KEY}`, sync);
    sync();
    return group;
}
