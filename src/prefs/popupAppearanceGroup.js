// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {addStyleSelectorRow} from './styleSelectorRow.js';

// The style of every menu and popup that uses no style of its own.
export function addPopupAppearanceGroup(appearancePage, settings, connectSettings) {
    const group = appearancePage.addGroup({
        title: _('Menus and Popups'),
        description: _('Background, border and blur of the folder popup, clock, system menu, tray icon arrow, folder menu, Start menu and window previews. Right-click menus keep their own look. Each popup can override this in its own options.'),
    });
    addStyleSelectorRow(group, settings, connectSettings, 'popups');
}
