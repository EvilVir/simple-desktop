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
import {comboRow, defaultSliderRow, selectChoice} from '../styleEditorRows.js';
import {START_MENU_TRANSPARENCY_KEYS, startMenuTransparencyAvailability} from '../startMenuAppearanceGroup.js';

const N_ = text => text;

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

// A value with a switch (enabledKey): the leftmost position turns it off.
function offSliderRow(option, {title, shownOf, writeAll, connectSettings}) {
    const current = () => shownOf(option.enabledKey) ? shownOf(option.key) : null;
    const slider = defaultSliderRow(title, current(), value => writeAll(value === null
        ? {[option.enabledKey]: false}
        : {[option.enabledKey]: true, [option.key]: value}), connectSettings,
    {lower: option.lower, upper: option.upper, unit: option.unit ?? 'px', fallback: null, label: N_('Off')});
    slider.row.tooltip_text = option.subtitle ? _(option.subtitle) : '';
    return {row: slider.row, show: () => slider.show(current())};
}

// The leftmost position keeps the default (-1).
function autoSizeRow(option, {title, shown, write, connectSettings}) {
    const slider = defaultSliderRow(title, shown(), write, connectSettings,
        {lower: 0, upper: option.upper, unit: 'px'});
    slider.row.tooltip_text = _(option.subtitle);
    return {row: slider.row, show: slider.show};
}

// Spacing at its leftmost position keeps that of the theme (-1). A grid
// has a vertical spacing too, whose leftmost position is the horizontal
// spacing.
function spacingRow(option, {title, shown, shownOf, write, writeAll, connectSettings}) {
    const verticalKey = option.relatedKeys?.[0]?.key;
    const sliderOptions = {lower: 0, upper: option.upper, unit: 'px'};
    if (!verticalKey) {
        const slider = defaultSliderRow(title, shown(), write, connectSettings, sliderOptions);
        slider.row.tooltip_text = _(option.subtitle);
        requireValue(slider.row, option);
        return {row: slider.row, show: slider.show};
    }
    const row = new Adw.ExpanderRow({title, subtitle: _(option.subtitle)});
    const horizontal = defaultSliderRow(_('Horizontal'), shown(), write, connectSettings, sliderOptions);
    const vertical = defaultSliderRow(_('Vertical'), shownOf(verticalKey),
        value => writeAll({[verticalKey]: value}), connectSettings,
        {...sliderOptions, label: N_('Same as horizontal')});
    row.add_row(horizontal.row);
    row.add_row(vertical.row);
    const show = value => {
        horizontal.show(value);
        vertical.show(shownOf(verticalKey));
    };
    requireValue(row, option);
    return {row, show, parts: [[horizontal.row, [option.key]], [vertical.row, [verticalKey]]]};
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
    'off-slider': offSliderRow,
    'start-menu-theme': startMenuThemeRow,
    'start-menu-transparency': startMenuTransparencyRow,
};
