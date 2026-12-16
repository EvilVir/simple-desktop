// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The rows of the options of a style (shared/styleOptions.js) and those of
// one option page. Until the style has a value of its own a row shows the
// stored setting, which the part keeps.

import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {barOption, barShows, optionKeys} from '../shared/styleOptions.js';
import {colorButton, comboRow, selectChoice, sliderRow} from './styleEditorRows.js';
import {OPTION_ROW_KINDS as BAR_KINDS} from './styleOptionKinds/bars.js';
import {OPTION_ROW_KINDS as POPUP_KINDS} from './styleOptionKinds/popups.js';

const N_ = text => text;

const THEME_CHOICES = [['system', N_('System')], ['light', N_('Light')], ['dark', N_('Dark')]];

// Rows of kinds of their own: kind => builder(option, context) returning
// {row, show, adjustment?, parts?}, where show(value) puts a value of the
// key back on the row, adjustment is the slider an option range narrows and
// parts lists the rows inside row with the keys each sets.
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
        option.fit?.(context.view?.(context.bar), Object.keys(values));
    };
    const write = value => writeAll({[key]: value});
    let show;
    let adjustment = null;
    let children = [];
    // The rows inside an unfolding row, each with the keys it sets, so each
    // can be put back on its own.
    let parts = [];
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
            {lower: option.lower, upper: option.upper, unit: option.unit, step: option.step});
        row.add_row(slider);
        parts = [[slider, [key]]];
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
            {lower: option.lower, upper: option.upper, unit: option.unit, step: option.step});
        show = value => row.set_value(value);
        adjustment = row.get_adjustment();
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
            parts = [[colorRow, [key]]];
            show = value => {
                if (value) {
                    const color = new Gdk.RGBA();
                    color.parse(value);
                    button.rgba = color;
                }
                row.enable_expansion = value !== automatic;
            };
        } else {
            // A custom value starts from initialKey, as the row it replaces did.
            const initial = () => option.initialKey ? shownOf(option.initialKey) : option.lower;
            const slider = sliderRow(title, shown() === automatic ? initial() : shown(), write,
                connectSettings, {lower: option.lower, upper: option.upper, unit: option.unit, step: option.step});
            custom = () => {
                if (shown() === automatic) {
                    syncing = true;
                    slider.set_value(initial());
                    syncing = false;
                }
                return Math.round(slider.get_value());
            };
            row.add_row(slider);
            parts = [[slider, [key]]];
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
        ({row, show, adjustment = null, parts = []} =
            build(option, {title, shown, shownOf, write, writeAll, connectSettings}));
    }
    }
    row.subtitle = subtitle();
    context.track?.(row, option.visible);
    // Shows the value again after another option changed it.
    const resync = () => {
        syncing = true;
        show(shown());
        syncing = false;
        row.subtitle = subtitle();
    };
    for (const name of keys)
        context.onWritten?.(name, resync);
    // range(settings view) narrows the slider by other values; with clamp a
    // value left outside is written back inside.
    if (option.range && adjustment) {
        context.onRefresh?.(() => {
            const {lower = option.lower, upper = option.upper} = option.range(context.view(context.bar));
            syncing = true;
            adjustment.set_lower(lower);
            adjustment.set_upper(Math.max(lower, upper));
            syncing = false;
            const value = shown();
            const inside = Math.min(Math.max(value, lower), Math.max(lower, upper));
            if (option.clamp && inside !== value)
                write(inside);
            else if (Math.round(adjustment.get_value()) !== inside)
                resync();
        });
    }
    const changed = names => before => names.some(name => style.options[name] !== before.options?.[name]);
    const restore = names => before => {
        for (const name of names) {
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
    };
    revert(row, changed(keys), restore(keys));
    for (const [part, names] of parts)
        revert(part, changed(names), restore(names));
    return row;
}

// A Gio.Settings-like view of the options of a set for the size rules of
// shared/styleOptionPages/sizeRules.js; isDock for the dock.
function optionSettings(value, setOption, isDock) {
    return {
        isDock,
        get_int: value,
        get_boolean: value,
        get_string: value,
        get_double: value,
        get_strv: value,
        set_int: setOption,
    };
}

// An unfolding row with a switch for the options of keys: on, the style
// has its own values of them, from the values shown; off, it has none.
function ownValuesRow(title, keys, style, {value, written, queueSave, revert, onRefresh}) {
    const owned = options => keys.some(key => key in (options ?? {}));
    const row = new Adw.ExpanderRow({title, show_enable_switch: true, enable_expansion: owned(style.options)});
    let syncing = false;
    const resync = () => keys.forEach(key => written.get(key)?.forEach(show => show()));
    row.connect('notify::enable-expansion', () => {
        if (syncing)
            return;
        for (const key of keys) {
            if (!row.enable_expansion)
                delete style.options[key];
            else if (!(key in style.options))
                style.options[key] = value(key);
        }
        resync();
        queueSave();
    });
    onRefresh(() => {
        syncing = true;
        row.enable_expansion = owned(style.options);
        syncing = false;
    });
    revert(row, before => owned(style.options) !== owned(before.options), before => {
        for (const key of keys) {
            if (before.options && key in before.options)
                style.options[key] = before.options[key];
            else
                delete style.options[key];
        }
        resync();
        queueSave();
    });
    return row;
}

// The rows of an option page, in the groups of sink (styleEditorRows.js:
// rowGroups), with the keys of the bar the editor shows.
export function addOptionPage(sink, optionPage, {style, bar, ...context}) {
    // value reads an option of the edited set or else a stored setting.
    const {setValue: value, ownsKey, writeOption} = context;
    // Run after each change: rows and groups shown only while visible(value)
    // holds, and the ranges of the rows.
    const refreshers = [];
    const refresh = () => refreshers.forEach(refresher => refresher());
    const onRefresh = refresher => refreshers.push(refresher);
    const queueSave = context.queueSave;
    const written = new Map();
    // A change one option makes to another (option.fit): an option of this
    // style is shown again on its row, one of another style of the set is
    // written there.
    const setOption = (key, number) => {
        if (!ownsKey(key)) {
            writeOption(key, number);
            return;
        }
        style.options[key] = number;
        written.get(key)?.forEach(resync => resync());
        queueSave();
    };
    const view = dock => optionSettings(value, setOption, dock);
    const views = {taskbar: view(false), dock: view(true)};
    for (const settings of Object.values(views))
        Object.assign(settings, views);
    context = {...context, onRefresh, value, bar,
        view: name => views[name === 'dock' ? 'dock' : 'taskbar'],
        onWritten: (key, resync) => written.set(key, [...written.get(key) ?? [], resync]),
        queueSave: () => {
            queueSave();
            refresh();
        }};
    const groups = optionPage.groups
        .map(group => ({...group, shownOptions: group.options.filter(option => barShows(option, bar))}))
        .filter(group => group.shownOptions.length);
    for (const {title, shownOptions, visible} of groups) {
        // Of several groups each folds under a switch: on, the style keeps
        // its own values of the group; off, they are as without a style.
        const keys = shownOptions.flatMap(option => optionKeys(barOption(option, bar))).filter(ownsKey);
        const folding = groups.length > 1 && keys.length
            ? ownValuesRow(_(title), keys, style, {...context, written}) : null;
        const group = sink.group(_(title), {row: folding});
        // A row shows while its group and its own visible(value) do.
        let groupShown = true;
        const tracked = new Set();
        if (visible) {
            onRefresh(() => {
                groupShown = visible(value);
                group.rows.filter(row => !tracked.has(row)).forEach(row => (row.visible = groupShown));
            });
        }
        const track = (widget, rowVisible) => {
            if (!rowVisible)
                return;
            tracked.add(widget);
            onRefresh(() => (widget.visible = groupShown && rowVisible(value)));
        };
        for (const option of shownOptions)
            group.add(optionRow(style, barOption(option, bar), {...context, track}));
    }
    refresh();
}
