// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The rows of the options of a style (shared/styleOptions.js) and the
// subpage of one option page. Until the style has a value of its own a row
// shows the stored setting, which the part keeps.

import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gtk from 'gi://Gtk';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {barOption, barShows, optionKeys} from '../shared/styleOptions.js';
import {colorButton, comboRow, selectChoice, sliderRow, toggleGroup} from './styleEditorRows.js';
import {OPTION_ROW_KINDS as BAR_KINDS} from './styleOptionKinds/bars.js';
import {OPTION_ROW_KINDS as POPUP_KINDS} from './styleOptionKinds/popups.js';

const N_ = text => text;

const THEME_CHOICES = [['system', N_('System')], ['light', N_('Light')], ['dark', N_('Dark')]];

// Rows of kinds of their own: kind => builder(option, context) returning
// {row, show}, where show(value) puts a value of the key back on the row.
// The context has title, shown(), shownOf(key), write(value),
// writeAll({key: value}) and connectSettings.
const CUSTOM_KINDS = {...BAR_KINDS, ...POPUP_KINDS};

export function optionRow(style, option, context) {
    const {connectSettings, queueSave, revert, storedSettings} = context;
    const {key, kind, enabledKey, followKey} = option;
    const keys = optionKeys(option);
    const stored = name => storedSettings.get_value(name).deepUnpack();
    const shownOf = name => style.options[name] ?? stored(name);
    const shown = () => shownOf(key);
    const title = _(option.title);
    let syncing = false;
    let row;
    const subtitle = () => keys.some(name => name in style.options)
        ? option.subtitle ? _(option.subtitle) : ''
        : _('As without a style');
    // The keys of an option are kept together.
    const writeAll = values => {
        if (syncing)
            return;
        for (const name of keys)
            style.options[name] = values[name] ?? shownOf(name);
        row.subtitle = subtitle();
        queueSave();
    };
    const write = value => writeAll({[key]: value});
    let show;
    let children = [];
    switch (kind) {
    case 'bool': {
        row = new Adw.SwitchRow({title, active: shown()});
        row.connect('notify::active', () => write(row.active));
        show = () => {
            row.active = shown();
        };
        break;
    }
    case 'switch': {
        row = new Adw.ExpanderRow({title, show_enable_switch: true, enable_expansion: shown()});
        children = (option.children ?? []).filter(child => barShows(child, context.bar ?? 'taskbar'))
            .map(child => optionRow(style, barOption(child, context.bar ?? 'taskbar'), context));
        children.forEach(child => row.add_row(child));
        row.connect('notify::enable-expansion', () => write(row.enable_expansion));
        show = () => {
            row.enable_expansion = shown();
        };
        break;
    }
    case 'switch-int': {
        row = new Adw.ExpanderRow({title, show_enable_switch: true, enable_expansion: shownOf(enabledKey)});
        const slider = sliderRow(title, shown(), write, connectSettings,
            {lower: option.lower, upper: option.upper, unit: option.unit});
        row.add_row(slider);
        row.connect('notify::enable-expansion', () => writeAll({[enabledKey]: row.enable_expansion}));
        show = () => {
            slider.set_value(shown());
            row.enable_expansion = shownOf(enabledKey);
        };
        break;
    }
    case 'theme': {
        const current = () => shownOf(followKey) ? 'system' : shown();
        row = comboRow(title, THEME_CHOICES, current(), value => writeAll(value === 'system'
            ? {[followKey]: true}
            : {[key]: value, [followKey]: false}));
        show = () => selectChoice(row, THEME_CHOICES, current());
        break;
    }
    case 'choice': {
        row = comboRow(title, option.choices, shown(), write);
        show = value => selectChoice(row, option.choices, value);
        break;
    }
    case 'int': {
        row = sliderRow(title, shown(), write, connectSettings,
            {lower: option.lower, upper: option.upper, unit: option.unit});
        show = value => row.set_value(value);
        break;
    }
    case 'color':
    case 'auto-int': {
        const automatic = kind === 'color' ? '' : option.auto;
        row = new Adw.ExpanderRow({title, show_enable_switch: true});
        let custom;
        if (kind === 'color') {
            const button = colorButton(title, shown() || 'rgb(255,255,255)', color => write(color));
            custom = () => button.rgba.to_string();
            const colorRow = new Adw.ActionRow({title: _('Color')});
            colorRow.add_suffix(button);
            colorRow.activatable_widget = button;
            row.add_row(colorRow);
            show = value => {
                if (value) {
                    const color = new Gdk.RGBA();
                    color.parse(value);
                    button.rgba = color;
                }
                row.enable_expansion = value !== automatic;
            };
        } else {
            const slider = sliderRow(title, shown() === automatic ? option.lower : shown(), write,
                connectSettings, {lower: option.lower, upper: option.upper, unit: option.unit});
            custom = () => Math.round(slider.get_value());
            row.add_row(slider);
            show = value => {
                if (value !== automatic)
                    slider.set_value(value);
                row.enable_expansion = value !== automatic;
            };
        }
        row.enable_expansion = shown() !== automatic;
        row.connect('notify::enable-expansion', () => write(row.enable_expansion ? custom() : automatic));
        break;
    }
    default: {
        const build = CUSTOM_KINDS[kind];
        if (!build)
            throw new Error(`Unknown option kind ${kind}`);
        ({row, show} = build(option, {title, shown, shownOf, write, writeAll, connectSettings}));
    }
    }
    row.subtitle = subtitle();
    context.track?.(row, option.visible);
    revert(row, before => keys.some(name => style.options[name] !== before.options?.[name]), before => {
        for (const name of keys) {
            if (before.options && name in before.options)
                style.options[name] = before.options[name];
            else
                delete style.options[name];
        }
        syncing = true;
        show(shown());
        syncing = false;
        row.subtitle = subtitle();
        queueSave();
    });
    return row;
}

// The groups of an option page on a preferences page. A page with bars
// starts with a Taskbar | Dock switch and shows the keys of the bar it
// picks. Returns the groups it added.
export function addOptionPage(prefsPage, optionPage, {style, bar, onBar, ...context}) {
    const groups = [];
    // Rows and groups shown only while visible(value) holds, value reading
    // an option of the style or a stored setting; checked after each change.
    const tracked = [];
    const value = key => style.options[key] ?? context.storedSettings.get_value(key).deepUnpack();
    const refresh = () => {
        for (const [widget, visible] of tracked)
            widget.visible = visible(value);
    };
    const track = (widget, visible) => {
        if (visible)
            tracked.push([widget, visible]);
    };
    const queueSave = context.queueSave;
    context = {...context, track, queueSave: () => {
        queueSave();
        refresh();
    }};
    if (optionPage.bars) {
        const switcher = new Adw.PreferencesGroup();
        const box = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL});
        box.append(toggleGroup([['taskbar', _('Taskbar')], ['dock', _('Dock')]], bar, onBar));
        switcher.add(box);
        prefsPage.add(switcher);
        groups.push(switcher);
    }
    for (const {title, options, visible} of optionPage.groups) {
        const shownOptions = options.filter(option => barShows(option, bar));
        if (!shownOptions.length)
            continue;
        const group = new Adw.PreferencesGroup({title: _(title)});
        track(group, visible);
        for (const option of shownOptions)
            group.add(optionRow(style, barOption(option, bar), {...context, bar}));
        prefsPage.add(group);
        groups.push(group);
    }
    refresh();
    return groups;
}
