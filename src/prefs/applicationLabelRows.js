// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {addIcon} from './panelShapeRows.js';
import {createSwitchRow} from './preferencesWidgets.js';

// The width and the font of the labels are in the options and the text of
// the Buttons style of the apps.
export function addApplicationLabelRows(settings, connectSettings, {rows}) {
    const hideLabels = createSwitchRow(settings, {key: 'hide-app-labels', title: _('Hide App Labels')});
    hideLabels.tooltip_text = _('Hide window titles beside application icons');
    rows.add(addIcon(hideLabels, 'view-conceal-symbolic'));
}
