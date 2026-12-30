// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// Rows the style editor builds its pages from.

import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import GObject from 'gi://GObject';
import Gtk from 'gi://Gtk';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {NO_COLOR} from '../shared/stylePlaces.js';
import {createSliderRow} from './sliderRow.js';
import {WrappingToggleGroup} from './wrappingChoices.js';
import {wrapChoiceValue} from './wrappingLabels.js';

const N_ = text => text;

// An unfolding row with a switch of its own instead of the built-in one,
// which Adw.ExpanderRow puts right of every suffix. Its suffixes go after
// this switch (appendSuffixes), so the inherit and revert buttons sit right
// of it.
// _enableSwitch tells it from a section without a switch.
export function switchFoldRow({enable_expansion = false, ...props} = {}) {
    const row = new Adw.ExpanderRow({...props, enable_expansion});
    const toggle = new Gtk.Switch({valign: Gtk.Align.CENTER, active: enable_expansion});
    toggle.update_property([Gtk.AccessibleProperty.LABEL], [props.title ?? '']);
    toggle.bind_property('active', row, 'enable-expansion',
        GObject.BindingFlags.BIDIRECTIONAL | GObject.BindingFlags.SYNC_CREATE);
    appendSuffixes(row, toggle);
    row._enableSwitch = toggle;
    return row;
}

// Puts first as the first suffix of an Adw.ExpanderRow and the suffixes
// added later after it, in the order they are added.
export function appendSuffixes(row, first) {
    const suffixes = new Gtk.Box({spacing: 6, valign: Gtk.Align.CENTER});
    suffixes.append(first);
    row.add_suffix(suffixes);
    row.add_suffix = widget => suffixes.append(widget);
}

export function comboRow(title, choices, selected, onSelected, subtitle = '') {
    const row = new Adw.ComboRow({
        title,
        subtitle,
        model: Gtk.StringList.new(choices.map(([, label]) => _(label))),
    });
    wrapChoiceValue(row);
    row.selected = Math.max(choices.findIndex(([value]) => value === selected), 0);
    row.connect('notify::selected', () => onSelected(choices[row.selected][0]));
    return row;
}

// Offers a choice at a place of the list of a comboRow, or takes one that
// is not selected out of it; choices is the list the row was made with.
export function insertChoice(row, choices, at, choice) {
    choices.splice(at, 0, choice);
    row.model.splice(at, 0, [_(choice[1])]);
}

export function removeChoice(row, choices, at) {
    choices.splice(at, 1);
    row.model.remove(at);
}

export function selectChoice(row, choices, value) {
    row.selected = Math.max(choices.findIndex(([choice]) => choice === value), 0);
}

// A button of a color with its dialog. The swatch in it shows the color
// opaque, as the alpha is shown by a slider beside it; the dialog starts from
// the color with its alpha.
export function colorButton(title, value, onChanged) {
    const color = new Gdk.RGBA();
    color.parse(value);
    const button = new Gtk.ColorDialogButton({
        dialog: new Gtk.ColorDialog({title, with_alpha: true}),
        valign: Gtk.Align.CENTER,
        rgba: color,
    });
    const swatch = button.get_first_child()?.get_first_child() ?? null;
    const showOpaque = () => {
        const opaque = button.rgba.copy();
        opaque.alpha = 1;
        swatch?.set_property('rgba', opaque);
    };
    showOpaque();
    button.connect('notify::rgba', showOpaque);
    button.connect('notify::rgba', () => onChanged(button.rgba.to_string()));
    return button;
}

const COLOR_CHOICES = [['custom', N_('Custom')], ['none', N_('None')]];

// A colour of an option: Custom with its button beside the list, or None,
// stored as a colour that paints nothing. first is what the button starts
// from while the option holds no colour. Returns {row, show(value),
// color()}, the value the row stands on.
export function colorChoiceRow(title, value, onChanged, first = 'rgb(255,255,255)') {
    let syncing = false;
    const choice = color => color === NO_COLOR ? 'none' : 'custom';
    const own = color => choice(color) === 'custom' && color ? color : null;
    const button = colorButton(title, own(value) ?? first, color => {
        if (!syncing)
            onChanged(color);
    });
    const row = comboRow(title, COLOR_CHOICES, choice(value), picked => {
        button.visible = picked === 'custom';
        if (!syncing)
            onChanged(picked === 'none' ? NO_COLOR : button.rgba.to_string());
    });
    button.visible = choice(value) === 'custom';
    row.add_suffix(button);
    const show = shown => {
        syncing = true;
        const color = new Gdk.RGBA();
        if (own(shown) && color.parse(shown))
            button.rgba = color;
        selectChoice(row, COLOR_CHOICES, choice(shown));
        button.visible = choice(shown) === 'custom';
        syncing = false;
    };
    const color = () => COLOR_CHOICES[row.selected][0] === 'none' ? NO_COLOR : button.rgba.to_string();
    return {row, show, color};
}

export function sliderRow(title, value, onChanged, connectSettings, {lower = 0, upper = 100, unit = '%', step = 1} = {}) {
    const row = createSliderRow({title, subtitle: '', lower, upper, step, unit}, connectSettings);
    row.set_value(value);
    row.get_adjustment().connect('value-changed', () => onChanged(Math.round(row.get_value())));
    return row;
}

const ATTACHED_UNITS = new Set(['%', '°']);

// A slider whose leftmost position, one step below lower, means the
// default and shows label instead of a number. The value written is
// fallback at that position, else the number. Returns {row, show(value)}.
export function defaultSliderRow(title, value, onChanged, connectSettings,
    {lower = 0, upper = 100, unit = 'px', step = 1, curve = 1, fallback = -1, label = N_('Default')} = {}) {
    const position = lower - step;
    const format = number => {
        if (number <= position)
            return _(label);
        const text = String(Math.round(number));
        if (!unit)
            return text;
        return ATTACHED_UNITS.has(unit) ? `${text}${unit}` : `${text} ${unit}`;
    };
    const row = createSliderRow({title, subtitle: '', lower: position, upper, step, unit, curve, format},
        connectSettings);
    let syncing = false;
    const show = number => {
        syncing = true;
        row.set_value(number === fallback || number < lower ? position : number);
        syncing = false;
    };
    show(value);
    row.get_adjustment().connect('value-changed', () => {
        if (syncing)
            return;
        const number = Math.round(row.get_value());
        onChanged(number <= position ? fallback : number);
    });
    return {row, show};
}

export function revertSlider(revert, row, current, original) {
    revert(row, style => current() !== original(style), style => row.set_value(original(style)));
    return row;
}

// A row of linked toggles; calls onSelected with the name of the active one.
export function toggleGroup(choices, active, onSelected) {
    // Each label in full: the choices wrap onto more rows when they do
    // not fit side by side.
    const group = new WrappingToggleGroup(choices, active);
    group.connect('notify::active-name', () => {
        if (group.active_name)
            onSelected(group.active_name);
    });
    return group;
}

// A heading over the rows of one group inside an unfolding row.
function headingRow(title) {
    return new Gtk.ListBoxRow({
        activatable: false,
        selectable: false,
        child: new Gtk.Label({
            label: title,
            xalign: 0,
            margin_start: 12,
            margin_top: 12,
            margin_bottom: 6,
            css_classes: ['heading'],
        }),
    });
}

// Groups of rows inside a container: group(title, {row}) returns {rows,
// add(row)}. The container shows while any of its rows does. With heading,
// a container of several groups heads each with its title. A group given
// an unfolding row puts its rows in that row instead, shown while any of
// them is.
export function rowGroups(container, append, {heading = false} = {}) {
    const groups = [];
    const shown = group => group.rows.some(row => row.visible);
    const sync = () => {
        for (const group of groups) {
            if (group.heading)
                group.heading.visible = groups.filter(shown).length > 1 && shown(group);
            if (group.row)
                group.row.visible = shown(group);
        }
        container.visible = groups.some(shown);
    };
    return {
        group(title, {row: folding = null} = {}) {
            const group = {rows: [], row: folding, heading: heading && title && !folding ? headingRow(title) : null};
            if (group.heading)
                append(group.heading);
            if (folding)
                append(folding);
            groups.push(group);
            return {
                rows: group.rows,
                add: row => {
                    group.rows.push(row);
                    if (folding)
                        folding.add_row(row);
                    else
                        append(row);
                    row.connect('notify::visible', sync);
                    sync();
                },
            };
        },
    };
}
