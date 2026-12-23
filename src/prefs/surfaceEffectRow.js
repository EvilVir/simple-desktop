// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The Surface effect row of the style editor: the effect a style draws
// under its look (highlightEffects/index.js), stored in its field
// highlightEffect, with the options of the chosen effect folded under it.
// The style editor shows it only for the places that draw an effect
// (surfaceEffectPlaces.js).

import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gtk from 'gi://Gtk';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {
    HIGHLIGHT_EFFECT_CHOICES,
    NO_HIGHLIGHT_EFFECT,
    chosenHighlightEffect,
    effectDescription,
    highlightEffect,
} from '../shared/highlightEffects/index.js';
import {appendSuffixes, colorButton, comboRow, selectChoice, sliderRow} from './styleEditorRows.js';
import {wrapChoiceValue} from './wrappingLabels.js';

const idOf = value => value?.id ?? NO_HIGHLIGHT_EFFECT;

// A row for one option of an effect, calling onChanged with each new
// value. Returns {row, show(value)}.
function optionControl(option, value, onChanged, connectSettings) {
    switch (option.kind) {
    case 'int': {
        const row = sliderRow(_(option.title), value, onChanged, connectSettings,
            {lower: option.lower, upper: option.upper, unit: option.unit ?? ''});
        return {row, show: number => row.set_value(number)};
    }
    case 'bool': {
        const row = new Adw.SwitchRow({title: _(option.title), active: value});
        row.connect('notify::active', () => onChanged(row.active));
        return {row, show: active => (row.active = active)};
    }
    case 'choice': {
        const row = comboRow(_(option.title), option.choices, value, onChanged);
        return {row, show: choice => selectChoice(row, option.choices, choice)};
    }
    default: {
        const row = new Adw.ActionRow({title: _(option.title)});
        const button = colorButton(_(option.title), value, onChanged);
        row.add_suffix(button);
        row.activatable_widget = button;
        return {row, show: text => {
            const color = new Gdk.RGBA();
            color.parse(text);
            button.rgba = color;
        }};
    }
    }
}

// The row of the field of style. revert adds a Restore Default button to a
// row ([row, changed(original), restore(original)]); queueSave saves.
export function surfaceEffectRow(style, {connectSettings, queueSave, revert}) {
    const choices = HIGHLIGHT_EFFECT_CHOICES;
    const title = _('Surface effect');
    const row = new Adw.ExpanderRow({title});
    const dropDown = new Gtk.DropDown({
        model: Gtk.StringList.new(choices.map(([, label]) => _(label))),
        valign: Gtk.Align.CENTER,
    });
    dropDown.update_property([Gtk.AccessibleProperty.LABEL], [title]);
    wrapChoiceValue(dropDown);
    appendSuffixes(row, dropDown);
    let optionRows = [];
    let syncing = false;
    const select = id => {
        syncing = true;
        dropDown.selected = Math.max(choices.findIndex(([value]) => value === id), 0);
        syncing = false;
    };
    // The option rows of the chosen effect; None folds nothing.
    const build = () => {
        optionRows.forEach(option => row.remove(option));
        optionRows = [];
        const id = idOf(style.highlightEffect);
        const definition = highlightEffect(id);
        row.subtitle = _(effectDescription(id));
        row.enable_expansion = Boolean(definition);
        if (!definition)
            return;
        for (const option of definition.options) {
            const options = () => style.highlightEffect.options;
            const control = optionControl(option, options()[option.name], changed => {
                options()[option.name] = changed;
                queueSave();
            }, connectSettings);
            if (option.subtitle)
                control.row.subtitle = _(option.subtitle);
            row.add_row(control.row);
            optionRows.push(control.row);
            // A style that had another effect compares with the defaults.
            const original = before => idOf(before.highlightEffect) === id
                ? before.highlightEffect.options[option.name] : option.default;
            revert(control.row, before => idOf(style.highlightEffect) === id &&
                original(before) !== options()[option.name],
                before => control.show(original(before)));
        }
    };
    select(idOf(style.highlightEffect));
    build();
    dropDown.connect('notify::selected', () => {
        const id = choices[dropDown.selected]?.[0] ?? NO_HIGHLIGHT_EFFECT;
        if (syncing || id === idOf(style.highlightEffect))
            return;
        style.highlightEffect = chosenHighlightEffect(id);
        build();
        row.expanded = Boolean(style.highlightEffect);
        queueSave();
    });
    // Restores the effect and its options.
    revert(row, before => idOf(before.highlightEffect) !== idOf(style.highlightEffect), before => {
        style.highlightEffect = before.highlightEffect ? JSON.parse(JSON.stringify(before.highlightEffect)) : null;
        select(idOf(style.highlightEffect));
        build();
        queueSave();
    });
    // For tests.
    row._surfaceEffect = {dropDown, choices, optionRows: () => optionRows};
    return row;
}
