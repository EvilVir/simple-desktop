// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// Option rows of kinds of their own (see ../styleOptionRows.js:CUSTOM_KINDS).

import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {customClockEnabled, START_BUTTON_LOCATION_KEY, usesPanelName} from '../../shared/panelModeSettings.js';
import {startButtonInDock} from '../../shared/startButtonLocation.js';
import {createBlurMyShellState} from '../blurMyShellState.js';
import {watchPanelLabels} from '../panelLabels.js';
import {SettingsSignalTracker} from '../settingsSignalTracker.js';
import {createSliderRow} from '../sliderRow.js';
import {comboRow, selectChoice, sliderRow, toggleGroup} from '../styleEditorRows.js';
import {START_MENU_TRANSPARENCY_KEYS, startMenuTransparencyAvailability} from '../startMenuAppearanceGroup.js';

function watchMappedSettings(row, setup) {
    let tracker;
    row.connect('map', () => {
        tracker = new SettingsSignalTracker();
        setup(row.get_root()._settings, (settings, signal, callback) => tracker.connect(settings, signal, callback));
    });
    row.connect('unmap', () => {
        tracker?.destroy();
        tracker = null;
    });
}

function requireValue(row, option) {
    if (!option.requires)
        return;

    const [key, value, reason] = option.requires;
    watchMappedSettings(row, (settings, connectSettings) => {
        const sync = () => {
            row.sensitive = settings.get_value(key).deepUnpack() === value;
            row.tooltip_text = !row.sensitive && reason ? _(reason) : _(option.subtitle);
        };
        connectSettings(settings, `changed::${key}`, sync);
        sync();
    });
}

function clockAlignmentRow(option, {title, shown, write}) {
    const row = comboRow(title, option.choices, shown(), write);
    row.tooltip_text = _(option.subtitle);
    watchMappedSettings(row, (settings, connectSettings) => {
        const sync = () => {
            row.sensitive = customClockEnabled(settings);
        };
        watchPanelLabels(settings, connectSettings, sync);
        for (const key of ['clock-style', 'default-panel-clock-style'])
            connectSettings(settings, `changed::${key}`, sync);
    });
    return {row, show: value => selectChoice(row, option.choices, value)};
}

function sizeRow(option, {title, shown, write, connectSettings}) {
    const {lower, upper, unit = 'px', step, curve, defaultLabel} = option;
    const format = defaultLabel ? value => {
        if (value === lower)
            return _(defaultLabel);
        return unit ? `${value} ${unit}` : String(value);
    } : null;
    const row = createSliderRow({title, lower, upper, unit, step, curve, format}, connectSettings);
    row.tooltip_text = _(option.subtitle);
    row.set_value(shown());
    row.get_adjustment().connect('value-changed', () => write(Math.round(row.get_value())));
    requireValue(row, option);
    return {row, show: value => row.set_value(value)};
}

function autoSizeRow(option, {title, shown, write}) {
    const row = new Adw.ActionRow({title, tooltip_text: _(option.subtitle)});
    const spin = Gtk.SpinButton.new_with_range(0, option.upper, 1);
    spin.valign = Gtk.Align.CENTER;
    let syncing = false;
    const mode = toggleGroup([['default', _('Default')], ['custom', _('Custom')]],
        shown() < 0 ? 'default' : 'custom', name => {
            if (!syncing) {
                spin.visible = name === 'custom';
                write(spin.visible ? spin.get_value_as_int() : -1);
            }
        });
    mode.valign = Gtk.Align.CENTER;
    row.add_suffix(spin);
    row.add_suffix(mode);
    spin.set_value(option.initial);
    const show = value => {
        syncing = true;
        const custom = value >= 0;
        mode.active_name = custom ? 'custom' : 'default';
        spin.visible = custom;
        if (custom)
            spin.set_value(value);
        syncing = false;
    };
    show(shown());
    spin.connect('value-changed', () => {
        if (!syncing)
            write(spin.get_value_as_int());
    });
    return {row, show};
}

function spacingRow(option, {title, shown, shownOf, write, writeAll, connectSettings}) {
    const verticalKey = option.relatedKeys?.[0]?.key;
    const automatic = -1;
    const row = new Adw.ExpanderRow({title, tooltip_text: _(option.subtitle), show_enable_switch: true});
    const sliderOptions = {lower: 0, upper: option.upper, unit: 'px'};
    let syncing = false;
    const horizontal = sliderRow(_('Spacing'), 0, value => {
        if (!syncing)
            write(value);
    }, connectSettings, sliderOptions);
    let same, vertical;
    if (verticalKey) {
        same = new Adw.SwitchRow({title: _('Same in both directions')});
        vertical = sliderRow(_('Vertical'), 0, value => {
            if (!syncing)
                writeAll({[verticalKey]: value});
        }, connectSettings, sliderOptions);
        row.add_row(same);
    }
    row.add_row(horizontal);
    if (vertical)
        row.add_row(vertical);

    const show = value => {
        syncing = true;
        const verticalValue = verticalKey ? shownOf(verticalKey) : automatic;
        row.enable_expansion = value !== automatic || verticalValue !== automatic;
        horizontal.set_value(Math.max(0, value));
        if (same) {
            same.active = verticalValue === automatic;
            horizontal.title = same.active ? _('Spacing') : _('Horizontal');
            vertical.visible = !same.active;
            vertical.set_value(Math.max(0, verticalValue));
        }
        syncing = false;
    };
    const save = values => {
        writeAll(values);
        show(shown());
    };
    same?.connect('notify::active', () => {
        if (!syncing)
            save({[verticalKey]: same.active ? automatic : horizontal.get_value()});
    });
    row.connect('notify::enable-expansion', () => {
        if (syncing)
            return;

        let initial = option.initial;
        if (typeof initial === 'function')
            initial = initial(row.get_root()._settings);
        const [h, v] = row.enable_expansion ? [initial].flat() : [automatic, automatic];
        const values = {[option.key]: h};
        if (verticalKey)
            values[verticalKey] = h === v ? automatic : v;
        save(values);
    });

    show(shown());
    requireValue(row, option);
    const parts = [[horizontal, [option.key]]];
    if (verticalKey)
        parts.push([same, [verticalKey]], [vertical, [verticalKey]]);
    return {row, show, parts};
}

function startMenuThemeRow(option, {title, shown, shownOf, write, writeAll}) {
    const themeKey = option.relatedKeys[0].key;
    const row = new Adw.ExpanderRow({title, tooltip_text: _(option.subtitle)});
    const match = new Gtk.Switch({valign: Gtk.Align.CENTER});
    match.update_property([Gtk.AccessibleProperty.LABEL], [title]);
    row.add_suffix(match);
    const theme = comboRow(_(option.themeTitle), option.choices, shownOf(themeKey),
        value => writeAll({[themeKey]: value}));
    theme.tooltip_text = _(option.themeSubtitle);
    row.add_row(theme);
    const show = value => {
        match.active = value;
        row.enable_expansion = !value;
        selectChoice(theme, option.choices, shownOf(themeKey));
    };
    show(shown());
    match.connect('notify::active', () => {
        write(match.active);
        row.enable_expansion = !match.active;
    });
    watchMappedSettings(row, (settings, connectSettings) => {
        watchStartMenuBar(settings, connectSettings, index => {
            row.title = [_('Match Taskbar Theme'), _('Match Panel Theme'), _('Match Dock Theme')][index];
            row.tooltip_text = [
                _('Use the taskbar’s effective light or dark appearance'),
                _('Use the panel’s effective light or dark appearance'),
                _('Use the Dock’s effective light or dark appearance'),
            ][index];
            match.update_property([Gtk.AccessibleProperty.LABEL], [row.title]);
        });
    });
    return {row, show, parts: [[theme, [themeKey]]]};
}

function watchStartMenuBar(settings, connectSettings, update) {
    const sync = () => update(startButtonInDock(settings) ? 2 : Number(usesPanelName(settings)));
    connectSettings(settings, `changed::${START_BUTTON_LOCATION_KEY}`, sync);
    watchPanelLabels(settings, connectSettings, sync);
}

function startMenuTransparencyRow(option, {title, shown, write}) {
    const row = new Adw.SwitchRow({title, active: shown(), tooltip_text: _(option.subtitle)});
    row.connect('notify::active', () => write(row.active));
    watchMappedSettings(row, (settings, connectSettings) => {
        const blur = createBlurMyShellState(settings, connectSettings);
        let barTooltip = _(option.subtitle);
        const sync = () => {
            const {reason, note} = startMenuTransparencyAvailability(settings, blur);
            row.sensitive = !reason;
            row.visible = !settings.get_boolean('windows-xp-theme-enabled');
            row.tooltip_text = reason || note || barTooltip;
        };
        blur.setStartMenuSync(sync);
        for (const key of START_MENU_TRANSPARENCY_KEYS)
            connectSettings(settings, `changed::${key}`, sync);
        watchStartMenuBar(settings, connectSettings, index => {
            row.title = [
                _('Match Taskbar Transparency'), _('Match Panel Transparency'), _('Match Dock Transparency'),
            ][index];
            barTooltip = [
                _('Use the taskbar’s configured transparency level'),
                _('Use the panel’s configured transparency level'),
                _('Use the Dock’s configured transparency level'),
            ][index];
            sync();
        });
    });
    return {row, show: value => {
        row.active = value;
    }};
}

export const OPTION_ROW_KINDS = {
    'clock-alignment': clockAlignmentRow,
    'grid-spacing': spacingRow,
    'popup-spacing': spacingRow,
    'popup-size': sizeRow,
    'popup-auto-size': autoSizeRow,
    'start-menu-theme': startMenuThemeRow,
    'start-menu-transparency': startMenuTransparencyRow,
};
