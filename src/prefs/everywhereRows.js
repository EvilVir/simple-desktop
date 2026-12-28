// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';

import {gettext as _, ngettext} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {chosenHighlightEffect} from '../shared/highlightEffects/index.js';
import {FONT_WEIGHTS, MAX_BORDER_WIDTH, MAX_CORNER_RADIUS, MAX_FONT_SIZE, MIN_FONT_SIZE} from '../shared/styles.js';
import {colorButton, comboRow, sliderRow, switchFoldRow} from './styleEditorRows.js';
import {separateList} from './styleSectionRows.js';
import {surfaceEffectRow} from './surfaceEffectRow.js';
import {wrapCutLabels, wrappingLabel} from './wrappingLabels.js';

const N_ = text => text;
const KEEP = ['keep', N_('Keep as it is')];
const THEME = ['theme', N_('Theme')];
const ACCENT = ['accent', N_('Accent')];
const CUSTOM = ['custom', N_('Custom')];

export function elements(count) {
    return ngettext('%d element', '%d elements', count).replace('%d', count);
}

function check(title, subtitle, active, changed, count = null, group = null) {
    const row = new Adw.ActionRow({title, subtitle, sensitive: count !== 0});
    const box = new Gtk.CheckButton({valign: Gtk.Align.CENTER});
    if (group)
        box.group = group;
    box.active = active && count !== 0;
    row.add_prefix(box);
    row.activatable_widget = box;
    if (count !== null)
        row.add_suffix(wrappingLabel({label: count ? elements(count) : _('None'), css_classes: ['dim-label']}));
    box.connect('toggled', () => changed(box.active));
    return row;
}

function shadows({group, count, options, queue}) {
    const rows = group(_('What to turn off'));
    options.fields = [];
    for (const [field, title, subtitle] of [
        ['shadow', _('Shadows of elements'), _('Around bars, popups, buttons and cards')],
        ['iconShadow', _('Icon shadows'), ''],
        ['textShadow', _('Text shadows'), ''],
        ['glow', _('Glows'), _('Light inside the edge, not a shadow')],
    ]) {
        const active = field !== 'glow' && count(field) > 0;
        if (active)
            options.fields.push(field);
        rows.add(check(title, subtitle, active, on => {
            options.fields = options.fields.filter(name => name !== field);
            if (on)
                options.fields.push(field);
            queue();
        }, count(field)));
    }
}

function buttons({group, options, queue}) {
    const rows = group(_('Style to copy'),
        _('Color, border, corners, shadows, text and surface effect in each state. Size, spacing and indicators stay as they are.'));
    options.source = 'appButtons';
    const choose = source => active => {
        if (active) {
            options.source = source;
            queue();
        }
    };
    const apps = check(_('App, folder and Start menu buttons'), '', true, choose('appButtons'));
    rows.add(apps);
    rows.add(check(_('Other buttons'), _('Clock, system menu, tray and other items'), false,
        choose('otherButtons'), null, apps.activatable_widget));
    const extra = group(_('Also change'));
    for (const [key, title] of [['folders', _('Items in folder popups')], ['tray', _('Items in the tray menu')]])
        extra.add(check(title, '', false, on => {
            options[key] = on;
            queue();
        }));
}

function colorRow(title, target, choices, queue, initial = 'keep') {
    const button = colorButton(title, target.color ?? 'rgb(255,255,255)', value => {
        target.color = value;
        queue();
    });
    button.visible = initial === 'custom';
    const row = comboRow(title, choices, initial, value => {
        button.visible = value === 'custom';
        if (value === 'keep')
            delete target.source;
        else
            target.source = value;
        if (button.visible)
            target.color = button.rgba.to_string();
        else
            delete target.color;
        queue();
    });
    row.add_suffix(button);
    return row;
}

function surface({group, count, options, queue, connect}) {
    const list = separateList(group(_('Bars, popups and tooltips')));
    options.highlightEffect = chosenHighlightEffect('mica');
    list.append(surfaceEffectRow(options, {connectSettings: connect, queueSave: queue, revert: () => {}}));
    const fold = switchFoldRow({title: _('Background'), subtitle: _('Off keeps the background each surface has')});
    const background = {source: 'custom', color: 'rgb(0,0,0)', transparency: 40};
    fold.add_row(colorRow(_('Color'), background, [CUSTOM, ACCENT], queue, 'custom'));
    fold.add_row(sliderRow(_('Transparency'), 40, value => {
        background.transparency = value;
        queue();
    }, connect));
    fold.connect('notify::enable-expansion', () => {
        options.background = fold.enable_expansion ? background : null;
        fold.expanded = fold.enable_expansion;
        queue();
    });
    list.append(fold);
    list.append(check(_('Also buttons, items and window cards'),
        _('Only where they have a surface effect now: %s').replace('%s', elements(count('extra'))), false, on => {
            options.extra = on;
            queue();
        }));
}

// One choice and its optional control. Keep as it is omits the property
// entirely so two elements can keep different weights, sizes or alphas.
function optional(rows, title, choices, target, field, queue, control = null) {
    const row = comboRow(title, [KEEP, ...choices], 'keep', value => {
        if (control)
            control.row.visible = value === 'one';
        if (value === 'keep')
            delete target[field];
        else
            target[field] = value === 'one' ? control.get() : value === 'theme' ? null : value;
        queue();
    });
    rows.append(row);
    if (control) {
        control.row.visible = false;
        rows.append(control.row);
    }
}

function number(rows, context, target, field, title, label, name, value, limits, theme = false) {
    const {queue, connect} = context;
    const row = sliderRow(name, value, changed => {
        target[field] = changed;
        queue();
    }, connect, limits);
    optional(rows, title, [...theme ? [THEME] : [], ['one', label]], target, field, queue,
        {row, get: () => Math.round(row.get_value())});
}

function font(context) {
    const {card, options, queue} = context;
    const font = options.font = {};
    let family = 'Sans';
    const label = wrappingLabel({label: family});
    const button = new Gtk.Button({child: label, valign: Gtk.Align.CENTER});
    const row = new Adw.ActionRow({title: _('Font'), activatable_widget: button});
    row.add_suffix(button);
    button.connect('clicked', () => {
        const dialog = new Gtk.FontDialog({title: _('Font family')});
        dialog.choose_family(row.get_root(), null, null, (_dialog, result) => {
            try {
                const picked = dialog.choose_family_finish(result);
                if (context.closed)
                    return;
                label.label = font.family = family = picked.get_name();
                queue();
            } catch (error) {
                if (!error.matches(Gtk.DialogError, Gtk.DialogError.DISMISSED))
                    logError(error);
            }
        });
    });
    optional(card(), _('Font family'), [THEME, ['one', N_('One font')]], font, 'family', queue,
        {row, get: () => family});
    number(card(), context, font, 'size', _('Font size'), N_('One size'), _('Size'), 12,
        {unit: 'pt', lower: MIN_FONT_SIZE, upper: MAX_FONT_SIZE}, true);
    optional(card(), _('Font weight'), [THEME, ...FONT_WEIGHTS.map(weight => [weight, String(weight)])],
        font, 'weight', queue);
    optional(card(), _('Italic'), [[true, N_('On')], [false, N_('Off')]], font, 'italic', queue);
}

function colors(context, border) {
    const {card, options, queue} = context;
    const target = {};
    if (border) {
        options.border = target;
        card().append(check(_('Turn off all borders'), '', false, on => {
            options.off = on;
            rows.sensitive = !on;
            queue();
        }));
    } else {
        options.text = target;
    }
    const rows = card();
    rows.append(colorRow(border ? _('Border color') : _('Text color'), target,
        border ? [KEEP, ACCENT, CUSTOM] : [KEEP, THEME, ACCENT, CUSTOM], queue));
    if (border)
        number(rows, context, target, 'width', _('Border width'), N_('One width'), _('Width'), 2,
            {lower: 1, upper: MAX_BORDER_WIDTH, unit: 'px'});
    number(rows, context, target, 'transparency', border ? _('Border transparency') : _('Text transparency'),
        N_('One transparency'), _('Transparency'), 0, {});
}

function radius({group, options, queue, connect}) {
    const rows = group();
    options.radius = 4;
    rows.add(sliderRow(_('Corner radius'), options.radius, value => {
        options.radius = value;
        queue();
    }, connect, {upper: MAX_CORNER_RADIUS, unit: 'px'}));
    for (const [key, title] of [['surfaces', _('Bars, popups and tooltips')], ['items', _('Buttons, items and cards')]]) {
        options[key] = true;
        rows.add(check(title, '', true, on => {
            options[key] = on;
            queue();
        }));
    }
}

function gradients({group, options, queue, count}) {
    options.off = true;
    group(_('What to turn off')).add(check(_('Gradients'), '', true, on => {
        options.off = on;
        queue();
    }, count('gradients')));
}

export function addEverywhereRows(page, action, context) {
    const groups = [];
    context.group = (title = '', description = '') => {
        const group = new Adw.PreferencesGroup({title, description});
        groups.push(group);
        page.add(group);
        return group;
    };
    // Short lists of one setting each, closer together than groups.
    let cards = null;
    context.card = () => {
        const list = new Gtk.ListBox({
            selection_mode: Gtk.SelectionMode.NONE,
            css_classes: ['boxed-list'],
            margin_top: cards ? 12 : 0,
        });
        cards ??= context.group();
        cards.add(list);
        return list;
    };
    const builders = {shadows, surface, font, buttons, radius, gradients,
        borders: ctx => colors(ctx, true), text: ctx => colors(ctx, false)};
    builders[action](context);
    groups.forEach(group => wrapCutLabels(group));
}
