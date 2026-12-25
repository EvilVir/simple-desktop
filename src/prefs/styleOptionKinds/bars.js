// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// Option rows of kinds of their own (see ../styleOptionRows.js:CUSTOM_KINDS)
// for the bars and the application buttons.

import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {createSliderRow} from '../sliderRow.js';
import {getStartIconDisplayName, StartIconChooserDialog} from '../startIconChooser.js';
import {setButtonIcon} from '../preferencesWidgets.js';
import {defaultSliderRow} from '../styleEditorRows.js';

const N_ = text => text;

// The folder of the extension: this file is src/prefs/styleOptionKinds/.
const EXTENSION_PATH = Gio.File.new_for_uri(import.meta.url)
    .get_parent().get_parent().get_parent().get_parent().get_path();

// A slider with the step, curve, digits and inversion of the option
// (shared/styleOptionPages/sliderOption.js). invertFrom: the key stores an
// opacity out of this maximum while the slider shows the transparency.
function slider(option, title, value, onChanged, connectSettings) {
    const {lower, upper, step = 1, digits = 0, curve = 1, unit, invertFrom = null, scale = 1} = option;
    const flip = number => invertFrom === null ? number : invertFrom - number;
    const row = createSliderRow({
        title,
        subtitle: '',
        lower: flip(invertFrom === null ? lower : upper),
        upper: flip(invertFrom === null ? upper : lower),
        step,
        digits,
        unit,
        curve,
    }, connectSettings);
    let syncing = false;
    const set = number => {
        syncing = true;
        row.set_value(flip(number) * scale);
        syncing = false;
    };
    set(value);
    row.get_adjustment().connect('value-changed', () => {
        if (syncing)
            return;
        const shown = row.get_value() / scale;
        onChanged(flip(digits > 0 ? Number(shown.toFixed(digits)) : Math.round(shown)));
    });
    return {row, set};
}

export const OPTION_ROW_KINDS = {
    slider(option, {title, shown, write, connectSettings}) {
        const {row, set} = slider(option, title, shown(), write, connectSettings);
        return {row, show: set, adjustment: row.get_adjustment()};
    },

    // The thickness of a bar, not used while it matches the icon size
    // (followKey). While the setting followUnless is on the bar never
    // matches it, so the thickness counts and the switch is not shown.
    thickness(option, {title, shown, shownOf, writeAll, connectSettings, settings}) {
        const row = new Adw.ExpanderRow({title, expanded: true});
        const follow = new Adw.SwitchRow({title: _(option.followTitle), active: shownOf(option.followKey)});
        const thickness = slider(option, title, shown(),
            value => writeAll({[option.key]: value}), connectSettings);
        const {followUnless} = option;
        const sync = () => {
            follow.visible = !(followUnless && settings.get_boolean(followUnless));
            const follows = follow.visible && follow.active;
            thickness.row.sensitive = !follows;
            thickness.row.subtitle = follows ? _('Set by Match Thickness to Icon Size') : '';
        };
        if (followUnless)
            connectSettings(settings, `changed::${followUnless}`, sync);
        follow.connect('notify::active', () => {
            sync();
            writeAll({[option.followKey]: follow.active});
        });
        row.add_row(follow);
        row.add_row(thickness.row);
        sync();
        return {
            row,
            show: value => {
                thickness.set(value);
                follow.active = shownOf(option.followKey);
            },
            adjustment: thickness.row.get_adjustment(),
            parts: [[follow, [option.followKey]], [thickness.row, [option.key]]],
        };
    },

    // A thickness that is automatic (followKey) at the leftmost position of
    // the slider, else its value.
    'progress-thickness'(option, {title, shown, shownOf, writeAll, connectSettings}) {
        const automatic = () => shownOf(option.followKey);
        const slider = defaultSliderRow(title, automatic() ? -1 : shown(), value => writeAll(value < 0
            ? {[option.followKey]: true}
            : {[option.followKey]: false, [option.key]: value}), connectSettings,
        {lower: option.lower, upper: option.upper, unit: 'px', label: N_('Automatic')});
        slider.row.tooltip_text = option.subtitle ? _(option.subtitle) : '';
        return {
            row: slider.row,
            show: value => slider.show(automatic() ? -1 : value),
        };
    },

    // One of the bundled icons of the Start button, or the built-in icon
    // (''). An image file is a stored setting of the Start menu page.
    'start-icon'(option, {title, shown, write}) {
        const row = new Adw.ActionRow({title});
        const name = new Gtk.Label({valign: Gtk.Align.CENTER, css_classes: ['dim-label']});
        const clear = new Gtk.Button({tooltip_text: _('Use the built-in icon'), valign: Gtk.Align.CENTER});
        setButtonIcon(clear, 'edit-clear-symbolic');
        const choose = new Gtk.Button({label: _('Choose…'), valign: Gtk.Align.CENTER});
        row.add_suffix(name);
        row.add_suffix(clear);
        row.add_suffix(choose);
        row.activatable_widget = choose;
        const show = value => {
            name.label = value ? getStartIconDisplayName(value) : _('Built-in icon');
            clear.visible = Boolean(value);
        };
        const set = value => {
            show(value);
            write(value);
        };
        clear.connect('clicked', () => set(''));
        choose.connect('clicked', () => new StartIconChooserDialog({
            extensionPath: EXTENSION_PATH,
            current: shown(),
            onChosen: set,
            parent: row.get_root(),
        }).present());
        show(shown());
        return {row, show};
    },
};
