// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Adw from 'gi://Adw';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {addIcon} from './panelShapeRows.js';
import {createSwitchExpanderRow} from './preferencesWidgets.js';
import {addSliderRow} from './sliderRow.js';

// A setting whose sentinel value means "automatic" or "as elsewhere": its
// switch turns a value of its own on. Switching it on starts from the value
// in use, so nothing moves; switching it off writes the sentinel back.
export function addCustomValueRow(rows, settings, {
    key, sentinel = -1, initial, title, tooltip, iconName, sliderTitle, lower = 0, upper, step = 1, unit = 'px',
    state = {
        get: () => settings.get_int(key) !== sentinel,
        set: custom => settings.set_int(key, custom ? initial() : sentinel),
        changedKeys: [key],
    },
    addLeadingRows = () => {},
}, connectSettings) {
    const row = createSwitchExpanderRow(settings, {title, state}, connectSettings);
    row.tooltip_text = tooltip;
    rows.add(addIcon(row, iconName));
    addLeadingRows(row);
    const slider = addSliderRow(null, settings, {
        key, title: sliderTitle, lower, upper, step, unit,
        addRow: sliderRow => row.add_row(addIcon(sliderRow, iconName)),
    }, connectSettings);
    return {row, slider};
}

// The spacing of a grid. The vertical key follows the horizontal one at -1,
// and both at -1 keep the spacing of the stylesheet.
export function addGridSpacingRow(rows, settings, {keys: {spacing, vertical}, initial, title, tooltip, upper}, connectSettings) {
    const same = new Adw.SwitchRow({title: _('Same in both directions')});
    // The pair turns on and off together.
    const {row, slider} = addCustomValueRow(rows, settings, {
        key: spacing,
        title,
        tooltip,
        iconName: 'simple-taskbar-item-spacing-symbolic',
        sliderTitle: _('Spacing'),
        upper,
        state: {
            get: () => settings.get_int(spacing) >= 0 || settings.get_int(vertical) >= 0,
            set: custom => {
                const [horizontal, verticalValue] = custom ? initial() : [-1, -1];
                settings.set_int(spacing, horizontal);
                settings.set_int(vertical, verticalValue !== horizontal ? verticalValue : -1);
            },
            changedKeys: [spacing, vertical],
        },
        addLeadingRows: expander => expander.add_row(addIcon(same, 'object-flip-horizontal-symbolic')),
    }, connectSettings);
    const verticalSlider = addSliderRow(null, settings, {
        key: vertical,
        title: _('Vertical'),
        lower: 0,
        upper,
        addRow: sliderRow => row.add_row(addIcon(sliderRow, 'object-flip-vertical-symbolic')),
    }, connectSettings);
    let syncing = false;
    same.connect('notify::active', () => {
        if (!syncing)
            settings.set_int(vertical, same.active ? -1 : settings.get_int(spacing));
    });
    const sync = () => {
        syncing = true;
        same.active = settings.get_int(vertical) < 0;
        syncing = false;
        slider.title = same.active ? _('Spacing') : _('Horizontal');
        verticalSlider.visible = !same.active;
    };
    for (const key of [spacing, vertical])
        connectSettings(settings, `changed::${key}`, sync);
    sync();
    return row;
}
