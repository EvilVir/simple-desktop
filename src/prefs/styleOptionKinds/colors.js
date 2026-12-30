// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// Option rows of colours (see ../styleOptionRows.js:CUSTOM_KINDS). Each shows
// its color as the sections of a style do (../colorSourceRows.js), with the
// slider of its transparency: the option of kind color-transparency its
// transparency names, whose row stands where that option is listed, or
// without one the alpha of the color, right below the color.

import Adw from 'gi://Adw';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {optionKeys} from '../../shared/styleOptions.js';
import {NO_COLOR} from '../../shared/stylePlaces.js';
import {COLOR_SOURCE} from '../../shared/styles.js';
import {colorSourceRows, revertColor} from '../colorSourceRows.js';
import {fieldColorChanged, fieldTransparencyChanged} from '../colorTransparency.js';
import {switchFoldRow} from '../styleEditorRows.js';

const N_ = text => text;

const {ACCENT, CUSTOM, DOMINANT, NONE, THEME} = COLOR_SOURCE;

// The automatic value of a color.
const AUTOMATIC = '';

const PLAIN_SOURCES = [[CUSTOM, N_('Custom')], [NONE, N_('None')]];
// The sources of a colour with followKey: on, the colour of the running
// indicators of each icon; off, the colour of the key. With iconKey on,
// the colour of each icon itself (fix list F9: the choice that drew the
// indicators' colour was named Icon Dominant). None is a colour of the key
// that paints nothing. The indicators' colour has no color of its own to hold
// an alpha, like the accent color of a style, whose place it takes here.
const INDICATORS = ACCENT;
const FILL_SOURCES = [[DOMINANT, N_('Icon Dominant')], [INDICATORS, N_('Running indicators')], ...PLAIN_SOURCES];

const colorSource = color => color === NO_COLOR ? NONE : color === AUTOMATIC ? THEME : CUSTOM;
const colorText = ({source, color}) => ({[NONE]: NO_COLOR, [THEME]: AUTOMATIC})[source] ?? color;

// How each kind stores the source of its color: read(value of a key) gives
// it, write(field) the keys that hold it with the color.
const STORED = {
    'color': option => ({
        read: value => colorSource(value(option.key)),
        write: field => ({[option.key]: colorText(field)}),
    }),
    'source-color': option => ({
        read: value => value(option.iconKey) ? DOMINANT : value(option.followKey) ? INDICATORS
            : colorSource(value(option.key)),
        write: field => ({
            [option.key]: colorText(field),
            [option.followKey]: field.source === INDICATORS,
            [option.iconKey]: field.source === DOMINANT,
        }),
    }),
    // The source is the setting of relatedKeys[0]; Custom without a color is
    // the automatic color.
    'color-source': option => {
        const [{key: sourceKey}] = option.relatedKeys;
        return {
            read: value => value(sourceKey) === CUSTOM && value(option.key) === AUTOMATIC ? THEME : value(sourceKey),
            write: field => ({
                [option.key]: field.source === THEME ? AUTOMATIC : field.color,
                [sourceKey]: field.source === THEME ? CUSTOM : field.source,
            }),
        };
    },
};
STORED['plain-color'] = STORED.color;

// The sliders of the colors, by the option that holds the transparency, until
// that option takes its row.
const sliders = new WeakMap();

// The color of an option as colorSourceRows takes one, with its rows.
function optionColor(option, {title, shownOf, valueIn, writeKeys, putBack, connectSettings}, sources, rows = {}) {
    const {transparency = null, first = 'rgb(255,255,255)'} = option;
    const whole = transparency?.whole ?? false;
    const stored = STORED[option.kind](option);
    // The color last held, for Custom to start from.
    let held = first;
    const read = value => {
        const color = value(option.key);
        return {
            source: stored.read(value),
            color: color === AUTOMATIC || color === NO_COLOR ? held : color,
            ...transparency ? {[whole ? 'transparency' : 'colorTransparency']: value(transparency.key)} : {},
        };
    };
    const field = () => {
        const now = read(shownOf);
        held = now.color;
        return now;
    };
    // Writes what changed; the keys of the color are kept together.
    const update = change => {
        const next = field();
        change(next);
        const values = stored.write(next);
        const written = Object.keys(values).some(key => values[key] !== shownOf(key))
            ? Object.fromEntries(optionKeys(option).map(key => [key, values[key] ?? shownOf(key)])) : {};
        if (transparency) {
            const value = (whole ? next.transparency : next.colorTransparency) ?? 0;
            if (value !== shownOf(transparency.key))
                written[transparency.key] = value;
        }
        if (Object.keys(written).length)
            writeKeys(written);
    };
    const color = colorSourceRows({title, colorTitle: title, sources, field, update, connectSettings, whole,
        ...transparency ? {sliderTitle: _(transparency.title)} : {}, ...rows});
    if (transparency)
        sliders.set(transparency, color.transparency);
    const pick = before => read(name => valueIn(before, name));
    const keys = [...optionKeys(option), ...transparency ? [transparency.key] : []];
    // Restore Default, exact where the option shows again what it did.
    const revertWith = revert => (row, changed, restore) => revert(row, changed, before => {
        restore(before);
        putBack(before, keys);
    });
    return {...color, field, update, pick, whole, revertWith};
}

// An unfolding row with a switch for a color: off is the automatic color.
function foldedColor(option, context, sources, rowsOf) {
    const row = switchFoldRow({title: context.title});
    const color = optionColor(option, {...context, title: option.kind === 'color' ? _('Color') : context.title}, sources, {
        fades: source => source !== NONE && !(option.automaticHidden && source === THEME), ...rowsOf.options});
    const own = field => field.source !== THEME;
    row.enable_expansion = own(color.field());
    row.connect('notify::enable-expansion', () => {
        if (row.enable_expansion === own(color.field()))
            return;
        color.update(field => {
            field.source = row.enable_expansion ? color.source() : THEME;
        });
        color.sync();
    });
    const show = () => {
        color.sync();
        row.enable_expansion = own(color.field());
    };
    const inside = !option.transparency;
    const revert = color.revertWith(context.revert);
    revert(row, before => own(color.field()) !== own(color.pick(before)) ||
        (own(color.field()) && (fieldColorChanged(color.field(), color.pick(before)) ||
            inside && fieldTransparencyChanged(color.field(), color.pick(before)))), before => {
        const original = color.pick(before);
        if (own(original)) {
            color.restore(original);
            if (inside)
                color.restoreTransparency(original);
        } else {
            color.update(field => {
                field.source = THEME;
            });
        }
        show();
    });
    revertColor(revert, color, color.field, color.pick, color.whole);
    context.onRefresh(show);
    return {row, show, color, inside, ownReverts: true};
}

export const OPTION_ROW_KINDS = {
    // The rows of a colour with a source; the slider is an option of its own.
    'source-color'(option, context) {
        const color = optionColor(option, context, FILL_SOURCES);
        revertColor(color.revertWith(context.revert), color, color.field, color.pick);
        context.onRefresh(color.sync);
        return {row: color.row, show: color.sync, ownReverts: true};
    },

    // A colour of its own, with no automatic value.
    'plain-color'(option, context) {
        const color = optionColor(option, context, PLAIN_SOURCES);
        revertColor(color.revertWith(context.revert), color, color.field, color.pick);
        context.onRefresh(color.sync);
        return {row: color.row, after: [color.transparency], show: color.sync, ownReverts: true};
    },

    // An automatic color or one of its own.
    'color'(option, context) {
        const {color, inside, ...built} = foldedColor(option, context, PLAIN_SOURCES, {});
        built.row.add_row(color.row);
        if (inside)
            built.row.add_row(color.transparency);
        return built;
    },

    // A color row with a source: off is the automatic color, on takes the
    // color of the source the style picks, shown beside the color while it is
    // Custom.
    'color-source'(option, context) {
        const colorRow = new Adw.ActionRow({title: _('Color')});
        const {color, inside: _inside, ...built} = foldedColor(option, context, option.choices,
            {options: {title: _('Source'), buttonRow: colorRow}});
        built.row.add_row(color.row);
        built.row.add_row(colorRow);
        return built;
    },

    // The slider of the color before it in the list whose transparency this
    // option is.
    'color-transparency'(option) {
        const row = sliders.get(option);
        sliders.delete(option);
        return {row, show: () => {}, ownReverts: true};
    },
};
