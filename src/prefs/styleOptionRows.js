// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The rows of the options of a style (shared/styleOptions.js) and those of
// one option page. Until the style has a value of its own a row shows the
// stored setting, which the part keeps.

import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {addFolderIconChooser} from './folderIconChooser.js';
import {folderIconPositionRow} from './folderIconPositionRow.js';
import {barOption, barShows, optionKeys} from '../shared/styleOptions.js';
import {colorButton, comboRow, defaultSliderRow, selectChoice, sliderRow, switchFoldRow} from './styleEditorRows.js';
import {OPTION_ROW_KINDS as BAR_KINDS} from './styleOptionKinds/bars.js';
import {OPTION_ROW_KINDS as COLOR_KINDS} from './styleOptionKinds/colors.js';
import {OPTION_ROW_KINDS as POPUP_KINDS} from './styleOptionKinds/popups.js';

const N_ = text => text;

const THEME_CHOICES = [['system', N_('System')], ['light', N_('Light')], ['dark', N_('Dark')]];

// Rows of kinds of their own: kind => builder(option, context) returning
// {row, show, adjustment?, parts?}, where show(value) puts a value of the
// key back on the row, adjustment is the slider an option range narrows and
// parts lists the rows inside row with the keys each sets.
// The context has title, shown(), shownOf(key), write(value),
// writeAll({key: value}) and connectSettings.
const CUSTOM_KINDS = {...BAR_KINDS, ...COLOR_KINDS, ...POPUP_KINDS};

// The rows of the kinds every option page can use, with the shape of
// CUSTOM_KINDS; their context also has bar and childRow(option), the row of
// an option folded inside.
const BUILT_IN_KINDS = {
    bool: (option, {title, shown, write}) => {
        const row = new Adw.SwitchRow({title, active: shown()});
        row.connect('notify::active', () => write(row.active));
        return {row, show: () => {
            row.active = shown();
        }};
    },
    switch: (option, {title, shown, write, bar, childRow}) => {
        const row = switchFoldRow({title, enable_expansion: shown()});
        const children = (option.children ?? []).filter(child => barShows(child, bar)).map(childRow);
        children.forEach(child => row.add_row(child));
        row.connect('notify::enable-expansion', () => write(row.enable_expansion));
        return {row, show: () => {
            row.enable_expansion = shown();
        }};
    },
    'switch-int': (option, {title, shown, shownOf, write, writeAll, connectSettings}) => {
        const {key, enabledKey} = option;
        const row = switchFoldRow({title, enable_expansion: shownOf(enabledKey)});
        const slider = sliderRow(title, shown(), write, connectSettings,
            {lower: option.lower, upper: option.upper, unit: option.unit, step: option.step});
        row.add_row(slider);
        row.connect('notify::enable-expansion', () => writeAll({[enabledKey]: row.enable_expansion}));
        return {row, parts: [[slider, [key]]], show: () => {
            slider.set_value(shown());
            row.enable_expansion = shownOf(enabledKey);
        }};
    },
    theme: (option, {title, shown, shownOf, writeAll}) => {
        const {key, followKey} = option;
        const current = () => shownOf(followKey) ? 'system' : shown();
        const row = comboRow(title, THEME_CHOICES, current(), value => writeAll(value === 'system'
            ? {[followKey]: true}
            : {[key]: value, [followKey]: false}));
        return {row, show: () => selectChoice(row, THEME_CHOICES, current())};
    },
    choice: (option, {title, shown, write}) => {
        const row = comboRow(title, option.choices, shown(), write);
        return {row, show: value => selectChoice(row, option.choices, value)};
    },
    'folder-icon-image': (option, {title, shown, write}) => {
        const row = new Adw.ActionRow({title});
        const show = addFolderIconChooser(row, {browseLabel: _('Browse…'), write});
        show(shown());
        return {row, show};
    },
    'folder-icon-position': (option, {title, shown, write}) => folderIconPositionRow({title, value: shown(), write}),
    int: (option, {title, shown, write, connectSettings}) => {
        const row = sliderRow(title, shown(), write, connectSettings,
            {lower: option.lower, upper: option.upper, unit: option.unit, step: option.step});
        return {row, show: value => row.set_value(value), adjustment: row.get_adjustment()};
    },
    color: (option, {title, shown, write}) => {
        const automatic = '';
        const row = switchFoldRow({title});
        const button = colorButton(title, shown() || 'rgb(255,255,255)', color => write(color));
        const colorRow = new Adw.ActionRow({title: _('Color')});
        colorRow.add_suffix(button);
        colorRow.activatable_widget = button;
        row.add_row(colorRow);
        const show = value => {
            if (value) {
                const color = new Gdk.RGBA();
                color.parse(value);
                button.rgba = color;
            }
            row.enable_expansion = value !== automatic;
        };
        row.enable_expansion = shown() !== automatic;
        row.connect('notify::enable-expansion',
            () => write(row.enable_expansion ? button.rgba.to_string() : automatic));
        return {row, show, parts: [[colorRow, [option.key]]]};
    },
    // A color row with a source: off is the automatic color (empty, source
    // Custom), on takes the color of the source the style picks, shown
    // beside the color while it is Custom. The source is the setting of
    // relatedKeys[0].
    'color-source': (option, {title, shown, shownOf, write, writeAll}) => {
        const sourceKey = option.relatedKeys[0].key;
        const custom = option.choices[0][0];
        const automatic = '';
        const own = () => shown() !== automatic || shownOf(sourceKey) !== custom;
        let lastSource = shownOf(sourceKey);
        const row = switchFoldRow({title, enable_expansion: own()});
        const button = colorButton(title, shown() || 'rgb(255,255,255)', color => write(color));
        const colorRow = new Adw.ActionRow({title: _('Color')});
        colorRow.add_suffix(button);
        colorRow.activatable_widget = button;
        const sourceRow = comboRow(_('Source'), option.choices, lastSource, source => {
            lastSource = source;
            colorRow.visible = source === custom;
            writeAll({[sourceKey]: source, [option.key]: button.rgba.to_string()});
        });
        colorRow.visible = lastSource === custom;
        row.add_row(sourceRow);
        row.add_row(colorRow);
        const show = value => {
            if (value) {
                const color = new Gdk.RGBA();
                color.parse(value);
                button.rgba = color;
            }
            const source = shownOf(sourceKey);
            if (source !== custom || value)
                lastSource = source;
            selectChoice(sourceRow, option.choices, lastSource);
            colorRow.visible = lastSource === custom;
            row.enable_expansion = own();
        };
        row.connect('notify::enable-expansion', () => {
            if (row.enable_expansion === own())
                return;
            writeAll(row.enable_expansion
                ? {[option.key]: button.rgba.to_string(), [sourceKey]: lastSource}
                : {[option.key]: automatic, [sourceKey]: custom});
        });
        return {row, show, parts: [[sourceRow, [sourceKey]], [colorRow, [option.key]]]};
    },
    // The leftmost position is the automatic value.
    'auto-int': (option, {title, shown, write, connectSettings}) => {
        const slider = defaultSliderRow(title, shown(), write, connectSettings, {
            lower: option.lower, upper: option.upper, unit: option.unit, step: option.step,
            fallback: option.auto, label: option.autoLabel ?? N_('Default'),
        });
        return {row: slider.row, show: slider.show};
    },
};

// A subtitle function of the values follows them (the Hover and Focus
// Effect describes the chosen effect).
function setOptionSubtitle(row, option, context) {
    if (typeof option.subtitle === 'function') {
        const subtitle = () => {
            const text = option.subtitle(context.value);
            row.subtitle = text ? _(text) : '';
        };
        subtitle();
        context.onRefresh?.(subtitle);
    } else {
        row.subtitle = option.subtitle ? _(option.subtitle) : '';
    }
}

// range(settings view) narrows the slider by other values; with clamp a
// value left outside is written back inside.
function connectOptionRange(option, adjustment, context, {shown, write, resync, quietly}) {
    context.onRefresh?.(() => {
        const {lower = option.lower, upper = option.upper} = option.range(context.view(context.bar));
        quietly(() => {
            adjustment.set_lower(lower);
            adjustment.set_upper(Math.max(lower, upper));
        });
        const value = shown();
        const inside = Math.min(Math.max(value, lower), Math.max(lower, upper));
        if (option.clamp && inside !== value)
            write(inside);
        else if (Math.round(adjustment.get_value()) !== inside)
            resync();
    });
}

export function optionRow(style, option, context) {
    const {connectSettings, queueSave, revert, settings, storedSettings} = context;
    const {key, kind} = option;
    const keys = optionKeys(option);
    const stored = name => storedSettings.get_value(name).deepUnpack();
    const shownOf = name => style.options[name] ?? stored(name);
    const shown = () => shownOf(key);
    const title = _(option.title);
    let syncing = false;
    const quietly = change => {
        syncing = true;
        change();
        syncing = false;
    };
    // The keys of an option are kept together.
    const writeAll = values => {
        if (syncing)
            return;
        for (const name of keys)
            style.options[name] = values[name] ?? shownOf(name);
        queueSave();
        option.fit?.(context.view?.(context.bar), Object.keys(values));
    };
    const write = value => writeAll({[key]: value});
    const build = BUILT_IN_KINDS[kind] ?? CUSTOM_KINDS[kind];
    if (!build)
        throw new Error(`Unknown option kind ${kind}`);
    const bar = context.bar ?? 'taskbar';
    // parts: the rows inside an unfolding row, each with the keys it sets,
    // so each can be put back on its own.
    const {row, show, adjustment = null, parts = []} = build(option, {
        title, shown, shownOf, write, writeAll, connectSettings, settings, bar,
        childRow: child => optionRow(style, barOption(child, bar), context),
    });
    setOptionSubtitle(row, option, context);
    context.track?.(row, option.visible);
    // Shows the value again after another option changed it.
    const resync = () => quietly(() => show(shown()));
    for (const name of keys)
        context.onWritten?.(name, resync);
    if (option.range && adjustment)
        connectOptionRange(option, adjustment, context, {shown, write, resync, quietly});
    const changed = names => before => names.some(name => style.options[name] !== before.options?.[name]);
    const restore = names => before => {
        for (const name of names) {
            if (before.options && name in before.options)
                style.options[name] = before.options[name];
            else
                delete style.options[name];
        }
        resync();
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
// has its own values of them, from the values it parked or else those
// shown; off, it has none and parks its values, like a colour switched off
// (fix list F10: off deleted them).
function ownValuesRow(title, keys, style, {value, written, queueSave, revert, onRefresh}) {
    const owned = options => keys.some(key => key in (options ?? {}));
    const row = switchFoldRow({title, enable_expansion: owned(style.options)});
    let syncing = false;
    const resync = () => keys.forEach(key => written.get(key)?.forEach(show => show()));
    const parked = () => style.parkedOptions ?? {};
    const setParked = values => {
        if (Object.keys(values).length)
            style.parkedOptions = values;
        else
            delete style.parkedOptions;
    };
    row.connect('notify::enable-expansion', () => {
        if (syncing)
            return;
        const values = {...parked()};
        for (const key of keys) {
            if (!row.enable_expansion) {
                if (key in style.options)
                    values[key] = style.options[key];
                delete style.options[key];
            } else if (!(key in style.options)) {
                style.options[key] = key in values ? values[key] : value(key);
                delete values[key];
            }
        }
        setParked(values);
        resync();
        queueSave();
    });
    onRefresh(() => {
        syncing = true;
        row.enable_expansion = owned(style.options);
        syncing = false;
    });
    revert(row, before => owned(style.options) !== owned(before.options), before => {
        const values = {...parked()};
        for (const key of keys) {
            if (before.options && key in before.options)
                style.options[key] = before.options[key];
            else
                delete style.options[key];
            if (before.parkedOptions && key in before.parkedOptions)
                values[key] = before.parkedOptions[key];
            else
                delete values[key];
        }
        setParked(values);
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
        for (const option of shownOptions) {
            const shown = barOption(option, bar);
            group.add(optionRow(style, shown, {...context, track}));
            // A mode chosen on another page while this one is open.
            for (const key of shown.visibleKeys ?? [])
                context.connectSettings(context.settings, `changed::${key}`, refresh);
        }
    }
    refresh();
}
