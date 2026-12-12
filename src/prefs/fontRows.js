// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';
import Pango from 'gi://Pango';

import {gettext as _, pgettext} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {addComboRow} from './preferencesWidgets.js';
import {createSliderRow} from './sliderRow.js';

const FONT_SIZE_LOWER = 6;
const FONT_SIZE_UPPER = 48;
const FONT_SIZE_STEP = 0.5;
const FONT_WEIGHT_STEP = 100;
const FONT_WEIGHT_LOWER = 100;
const FONT_WEIGHT_UPPER = 900;

function fontWeightChoices() {
    return [
        {value: '100', label: pgettext('font weight', 'Thin')},
        {value: '200', label: pgettext('font weight', 'Extra Light')},
        {value: '300', label: pgettext('font weight', 'Light')},
        {value: '400', label: pgettext('font weight', 'Regular')},
        {value: '500', label: pgettext('font weight', 'Medium')},
        {value: '600', label: pgettext('font weight', 'Semi Bold')},
        {value: '700', label: pgettext('font weight', 'Bold')},
        {value: '800', label: pgettext('font weight', 'Extra Bold')},
        {value: '900', label: pgettext('font weight', 'Black')},
    ];
}

// Rows for the family, size, weight and italic of the Pango font description
// stored in one key. Each row changes only its own part of the description,
// so the parts it has no row for, such as a condensed width, are kept. A key
// without a font shows the fallback, and the first change starts from it.
// The size row is left out when the size is stored elsewhere.
export function addFontRows(group, settings, {
    key,
    fallback = '',
    showSize = true,
}, connectSettings) {
    const fontDescription = () =>
        Pango.FontDescription.from_string(settings.get_string(key) || fallback);
    const storeFont = font => {
        const value = font.to_string();
        if (value !== settings.get_string(key))
            settings.set_string(key, value);
    };
    let syncing = false;
    const syncers = [];

    const fontButton = new Gtk.FontDialogButton({
        dialog: new Gtk.FontDialog({title: _('Font')}),
        level: Gtk.FontLevel.FAMILY,
        use_font: true,
        valign: Gtk.Align.CENTER,
    });
    const fontRow = new Adw.ActionRow({title: _('Font')});
    fontRow.add_suffix(fontButton);
    fontRow.activatable_widget = fontButton;
    fontButton.connect('notify::font-desc', () => {
        const family = fontButton.font_desc?.get_family();
        if (syncing || !family)
            return;

        const font = fontDescription();
        if (font.get_family() === family)
            return;
        font.set_family(family);
        storeFont(font);
    });
    syncers.push(() => {
        fontButton.font_desc = fontDescription();
    });
    group.add(fontRow);

    let sizeRow = null;
    if (showSize) {
        const unit = () => fontDescription().get_size_is_absolute() ? 'px' : 'pt';
        sizeRow = createSliderRow({
            title: _('Font Size'),
            subtitle: '',
            lower: FONT_SIZE_LOWER,
            upper: FONT_SIZE_UPPER,
            step: FONT_SIZE_STEP,
            digits: 1,
            format: value => `${Number(value.toFixed(1))} ${unit()}`,
        }, connectSettings);
        const storedSize = () => fontDescription().get_size() / Pango.SCALE;
        sizeRow.get_adjustment().connect('value-changed', () => {
            const size = sizeRow.get_value();
            if (syncing || storedSize() === size)
                return;

            const font = fontDescription();
            if (font.get_size_is_absolute())
                font.set_absolute_size(size * Pango.SCALE);
            else
                font.set_size(Math.round(size * Pango.SCALE));
            storeFont(font);
        });
        syncers.push(() => sizeRow.set_value(storedSize()));
        group.add(sizeRow);
    }

    const weightRow = addComboRow(group, settings, {
        key,
        title: _('Font Weight'),
        choices: fontWeightChoices(),
        // A weight between the named ones shows the nearest, as it renders.
        getValue: () => String(Math.min(FONT_WEIGHT_UPPER, Math.max(FONT_WEIGHT_LOWER,
            Math.round(fontDescription().get_weight() / FONT_WEIGHT_STEP) * FONT_WEIGHT_STEP))),
        setValue: value => {
            const font = fontDescription();
            font.set_weight(Number(value));
            storeFont(font);
        },
    }, connectSettings);

    const italicRow = new Adw.SwitchRow({title: _('Italic')});
    italicRow.connect('notify::active', () => {
        if (syncing)
            return;

        const font = fontDescription();
        if ((font.get_style() !== Pango.Style.NORMAL) === italicRow.active)
            return;
        font.set_style(italicRow.active ? Pango.Style.ITALIC : Pango.Style.NORMAL);
        storeFont(font);
    });
    syncers.push(() => {
        italicRow.active = fontDescription().get_style() !== Pango.Style.NORMAL;
    });
    group.add(italicRow);

    const sync = () => {
        syncing = true;
        for (const syncRow of syncers)
            syncRow();
        syncing = false;
    };
    connectSettings(settings, `changed::${key}`, sync);
    sync();
    return {fontRow, sizeRow, weightRow, italicRow};
}
