// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {
    controlAvailableForShell,
    controlKey,
} from '../integration/systemMenuControls/api.js';
import {CONTROL_CATEGORIES} from '../integration/systemMenuControls/index.js';
import {
    CONTROLS_KEY,
    customItemId,
    ITEM_ORDER_KEY,
    SEPARATE_CATEGORIES_KEY,
} from '../shared/systemMenuEntries.js';
import {
    CUSTOM_BUTTON,
    CUSTOM_ITEMS_KEY,
    CUSTOM_SLIDER,
    customItemProblem,
    encodeCustomItem,
    newCustomItem,
    parseCustomItems,
} from '../shared/systemMenuCustomItems.js';
import {addComboRow, setButtonIcon} from './preferencesWidgets.js';
import {SymbolicIconChooserDialog} from './symbolicIconChooser.js';

const SPIN_LIMIT = 1000000;

function listState(settings, key, id) {
    return {
        get: () => settings.get_strv(key).includes(id),
        set: included => {
            const ids = settings.get_strv(key).filter(other => other !== id);
            if (included)
                ids.push(id);
            settings.set_strv(key, ids);
        },
    };
}

function addListSwitchRow(expander, settings, key, id, title, connectSettings) {
    const state = listState(settings, key, id);
    const row = new Adw.SwitchRow({title, active: state.get()});
    let syncing = false;
    row.connect('notify::active', () => {
        if (!syncing && row.active !== state.get())
            state.set(row.active);
    });
    connectSettings(settings, `changed::${key}`, () => {
        syncing = true;
        row.active = state.get();
        syncing = false;
    });
    expander.add_row(row);
    return row;
}

// One expander per category with controls for this Shell. The preferences
// can't see the hardware, so every control is listed; the menu hides the
// ones the system can't use.
export function addControlCategoriesGroup({addGroup, connectSettings}, settings, shellVersion) {
    const group = addGroup({
        title: _('Controls'),
        description: _('Settings and actions to add to the menu, by category. The menu leaves out what this computer can\'t use.'),
    });
    for (const category of CONTROL_CATEGORIES) {
        const controls = category.controls.filter(control =>
            controlAvailableForShell(control, shellVersion));
        if (controls.length === 0)
            continue;

        const expander = new Adw.ExpanderRow({use_markup: false});
        expander.title = _(category.prefsTitle);
        expander.add_prefix(new Gtk.Image({icon_name: category.icon}));
        group.add(expander);
        const separate = listState(settings, SEPARATE_CATEGORIES_KEY, category.id);
        addComboRow(null, settings, {
            key: SEPARATE_CATEGORIES_KEY,
            title: _('Show As'),
            choices: [
                {value: 'group', label: _('One tile with a menu')},
                {value: 'separate', label: _('Separate tiles')},
            ],
            getValue: () => separate.get() ? 'separate' : 'group',
            setValue: value => separate.set(value === 'separate'),
            addRow: row => expander.add_row(row),
        }, connectSettings);
        for (const control of controls) {
            addListSwitchRow(expander, settings, CONTROLS_KEY, controlKey(category, control),
                _(control.prefsTitle), connectSettings);
        }
    }
    return group;
}

// Why a custom item isn't in the menu, or null when it is.
export function customItemProblemText(item) {
    switch (customItemProblem(item)) {
    case 'name':
        return _('Not shown in the menu: enter a name');
    case 'icon':
        return _('Not shown in the menu: choose an icon');
    case 'command':
        return _('Not shown in the menu: enter a command');
    case 'get-command':
        return _('Not shown in the menu: enter a Get command');
    case 'set-command':
        return _('Not shown in the menu: enter a Set command');
    case 'value':
        return _('Not shown in the menu: the Set command needs {value}');
    case 'range':
        return _('Not shown in the menu: the maximum must be above the minimum');
    default:
        return null;
    }
}

export function customItemTitle(item) {
    if (item.name.trim())
        return item.name;
    return item.type === CUSTOM_SLIDER ? _('Unnamed Slider') : _('Unnamed Button');
}

export function customItemSubtitle(item) {
    return customItemProblemText(item) ??
        (item.type === CUSTOM_SLIDER ? _('Custom slider') : _('Custom button'));
}

// Changes one item and keeps the others as they are stored, including
// entries this version can't read.
function updateCustomItem(settings, id, changes) {
    const values = settings.get_strv(CUSTOM_ITEMS_KEY).map(value => {
        const [item] = parseCustomItems([value]);
        return item?.id === id ? encodeCustomItem({...item, ...changes}) : value;
    });
    settings.set_strv(CUSTOM_ITEMS_KEY, values);
}

export function removeCustomItem(settings, id) {
    settings.set_strv(CUSTOM_ITEMS_KEY, settings.get_strv(CUSTOM_ITEMS_KEY)
        .filter(value => parseCustomItems([value])[0]?.id !== id));
    const orderId = customItemId(id);
    const order = settings.get_strv(ITEM_ORDER_KEY);
    if (order.includes(orderId))
        settings.set_strv(ITEM_ORDER_KEY, order.filter(other => other !== orderId));
}

function createRemoveButton(tooltip, onClicked) {
    const button = new Gtk.Button({tooltip_text: tooltip, valign: Gtk.Align.CENTER});
    setButtonIcon(button, 'user-trash-symbolic');
    button.add_css_class('flat');
    button.connect('clicked', onClicked);
    return button;
}

export function createSeparatorRemoveButton(onClicked) {
    return createRemoveButton(_('Remove Separator'), onClicked);
}

class CustomItemRow {
    constructor(settings, item, parentWindow) {
        this.id = item.id;
        this._settings = settings;
        this._type = item.type;
        this.row = new Adw.ExpanderRow({use_markup: false});
        this.row.add_suffix(createRemoveButton(_('Remove'), () => removeCustomItem(settings, this.id)));

        const update = changes => updateCustomItem(settings, this.id, changes);
        this._entries = new Map();
        const addEntry = (field, title, tooltip = null) => {
            const entry = new Adw.EntryRow({title});
            if (tooltip)
                entry.tooltip_text = tooltip;
            entry.connect('changed', () => {
                if (!this._syncing)
                    update({[field]: entry.text});
            });
            this.row.add_row(entry);
            this._entries.set(field, entry);
        };
        addEntry('name', _('Name'));

        this._iconImage = new Gtk.Image({valign: Gtk.Align.CENTER});
        const iconButton = new Gtk.Button({label: _('Choose…'), valign: Gtk.Align.CENTER});
        iconButton.connect('clicked', () => {
            const dialog = new SymbolicIconChooserDialog({
                parent: iconButton.get_root() ?? parentWindow,
                onChosen: icon => update({icon}),
            });
            dialog.present();
        });
        this._iconRow = new Adw.ActionRow({title: _('Icon')});
        this._iconRow.add_suffix(this._iconImage);
        this._iconRow.add_suffix(iconButton);
        this._iconRow.activatable_widget = iconButton;
        this.row.add_row(this._iconRow);

        if (item.type === CUSTOM_SLIDER) {
            addEntry('getCommand', _('Get Command'),
                _('Prints the current value; the first number in its output is used'));
            addEntry('setCommand', _('Set Command'),
                _('{value} is replaced by the value of the slider'));
            this._spins = new Map();
            for (const [field, title] of [['min', _('Minimum')], ['max', _('Maximum')]]) {
                const spin = Adw.SpinRow.new_with_range(-SPIN_LIMIT, SPIN_LIMIT, 1);
                spin.title = title;
                spin.connect('notify::value', () => {
                    if (!this._syncing)
                        update({[field]: Math.round(spin.value)});
                });
                this.row.add_row(spin);
                this._spins.set(field, spin);
            }
        } else {
            addEntry('command', _('Command'));
        }

        this._shellRow = new Adw.SwitchRow({
            title: _('Run in Shell'),
            subtitle: _('Run the command with /bin/sh -c, for pipes, variables and quoting'),
        });
        this._shellRow.connect('notify::active', () => {
            if (!this._syncing)
                update({shell: this._shellRow.active});
        });
        this.row.add_row(this._shellRow);
        this.sync(item);
    }

    sync(item) {
        this._syncing = true;
        this.row.title = customItemTitle(item);
        this.row.subtitle = customItemSubtitle(item);
        for (const [field, entry] of this._entries) {
            if (entry.text !== item[field])
                entry.text = item[field];
        }
        this._iconImage.icon_name = item.icon || null;
        this._iconRow.subtitle = item.icon || _('No icon chosen');
        for (const [field, spin] of this._spins ?? []) {
            if (spin.value !== item[field])
                spin.value = item[field];
        }
        this._shellRow.active = item.shell;
        this._syncing = false;
    }
}

// The custom buttons and sliders, and the rows that add them.
export function addCustomControlsGroup({addGroup, connectSettings}, settings, parentWindow) {
    const group = addGroup({
        title: _('Custom Controls'),
        description: _('Buttons and sliders that run your own commands'),
    });
    const addRows = [
        [CUSTOM_BUTTON, _('Add Button')],
        [CUSTOM_SLIDER, _('Add Slider')],
    ].map(([type, title]) => {
        const row = new Adw.ButtonRow({title, start_icon_name: 'list-add-symbolic'});
        row.connect('activated', () => {
            settings.set_strv(CUSTOM_ITEMS_KEY, [
                ...settings.get_strv(CUSTOM_ITEMS_KEY),
                encodeCustomItem(newCustomItem(type)),
            ]);
        });
        return row;
    });
    const rows = new Map();
    const sync = () => {
        const items = parseCustomItems(settings.get_strv(CUSTOM_ITEMS_KEY));
        const ids = new Set(items.map(item => item.id));
        for (const [id, customRow] of rows) {
            if (!ids.has(id)) {
                group.remove(customRow.row);
                rows.delete(id);
            }
        }
        for (const row of addRows)
            group.remove(row);
        for (const item of items) {
            let customRow = rows.get(item.id);
            if (customRow?._type !== item.type) {
                if (customRow)
                    group.remove(customRow.row);
                customRow = new CustomItemRow(settings, item, parentWindow);
                rows.set(item.id, customRow);
                group.add(customRow.row);
            } else {
                customRow.sync(item);
            }
        }
        for (const row of addRows)
            group.add(row);
    };
    connectSettings(settings, `changed::${CUSTOM_ITEMS_KEY}`, sync);
    group.add(addRows[0]);
    group.add(addRows[1]);
    sync();
    return group;
}
