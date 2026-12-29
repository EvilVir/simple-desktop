// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The Surface effect row of the style editor: the effect a style draws
// under its look (highlightEffects/index.js), stored in its field
// highlightEffect, with the options of the chosen effect folded under it.
// The style editor shows it only for the places that draw an effect
// (surfaceEffectPlaces.js).

import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {
    HIGHLIGHT_EFFECT_CHOICES,
    NO_HIGHLIGHT_EFFECT,
    chosenHighlightEffect,
    effectDescription,
    highlightEffect,
    normalizeHighlightEffect,
} from '../shared/highlightEffects/index.js';
import {appendSuffixes, colorChoiceRow, comboRow, selectChoice, sliderRow, switchFoldRow} from './styleEditorRows.js';
import {wrapChoiceValue} from './wrappingLabels.js';

const idOf = value => value?.id ?? NO_HIGHLIGHT_EFFECT;

// A row for one option of an effect, calling onChanged with each new
// value. A switch with options under it (option.under) folds them. Returns
// {row, show(value)}.
function optionControl(option, value, onChanged, connectSettings, folds) {
    switch (option.kind) {
    case 'int': {
        const row = sliderRow(_(option.title), value, onChanged, connectSettings,
            {lower: option.lower, upper: option.upper, unit: option.unit ?? ''});
        return {row, show: number => row.set_value(number)};
    }
    case 'bool': {
        if (folds) {
            const row = switchFoldRow({title: _(option.title), enable_expansion: value});
            row.connect('notify::enable-expansion', () => onChanged(row.enable_expansion));
            return {row, show: active => (row.enable_expansion = active)};
        }
        const row = new Adw.SwitchRow({title: _(option.title), active: value});
        row.connect('notify::active', () => onChanged(row.active));
        return {row, show: active => (row.active = active)};
    }
    case 'choice': {
        const row = comboRow(_(option.title), option.choices, value, onChanged);
        return {row, show: choice => selectChoice(row, option.choices, choice)};
    }
    default:
        return colorChoiceRow(_(option.title), value, onChanged);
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
    // The rows of the options, and those of them right in this row.
    let optionRows = [];
    let topRows = [];
    let syncing = false;
    const select = id => {
        syncing = true;
        dropDown.selected = Math.max(choices.findIndex(([value]) => value === id), 0);
        syncing = false;
    };
    // The option rows of the chosen effect; None folds nothing.
    const build = () => {
        topRows.forEach(option => row.remove(option));
        topRows = [];
        optionRows = [];
        const id = idOf(style.highlightEffect);
        const definition = highlightEffect(id);
        row.subtitle = _(effectDescription(id));
        row.enable_expansion = Boolean(definition);
        if (!definition)
            return;
        const {options: all} = definition;
        const folds = new Map();
        // A switch goes before the options it folds.
        for (const option of [...all.filter(({under}) => !under), ...all.filter(({under}) => under)]) {
            const valueOf = effect => effect.options[option.name] ?? option.default;
            const control = optionControl(option, valueOf(style.highlightEffect), changed => {
                const {options} = style.highlightEffect;
                style.highlightEffect = normalizeHighlightEffect({id, options: {...options, [option.name]: changed}});
                queueSave();
            }, connectSettings, all.some(({under}) => under === option.name));
            if (option.subtitle)
                control.row.subtitle = _(option.subtitle);
            (folds.get(option.under) ?? row).add_row(control.row);
            if (!option.under)
                topRows.push(control.row);
            folds.set(option.name, control.row);
            optionRows.push(control.row);
            // A style that had another effect compares with the defaults.
            const original = before => idOf(before.highlightEffect) === id
                ? valueOf(before.highlightEffect) : option.default;
            revert(control.row, before => idOf(style.highlightEffect) === id &&
                original(before) !== valueOf(style.highlightEffect),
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
