// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// Option rows of colours (see ../styleOptionRows.js:CUSTOM_KINDS).

import Gdk from 'gi://Gdk';

import {NO_COLOR} from '../../shared/stylePlaces.js';
import {colorButton, colorChoiceRow, comboRow, selectChoice} from '../styleEditorRows.js';

const N_ = text => text;

// The sources of a colour with followKey: on, the colour of the running
// indicators of each icon; off, the colour of the key. With iconKey on,
// the colour of each icon itself (fix list F9: the choice that drew the
// indicators' colour was named Icon Dominant). None is a colour of the key
// that paints nothing.
const SOURCES = [['indicators', N_('Running indicators')], ['custom', N_('Custom')], ['none', N_('None')]];
const ICON_SOURCES = [['dominant', N_('Icon Dominant')], ...SOURCES];

function showColor(button, value) {
    const color = new Gdk.RGBA();
    if (color.parse(value))
        button.rgba = color;
}

export const OPTION_ROW_KINDS = {
    'source-color'(option, {title, shown, shownOf, writeAll}) {
        const sources = option.iconKey ? ICON_SOURCES : SOURCES;
        const source = () => option.iconKey && shownOf(option.iconKey) ? 'dominant'
            : shownOf(option.followKey) ? 'indicators'
                : shown() === NO_COLOR ? 'none' : 'custom';
        const button = colorButton(title, shown() === NO_COLOR ? option.first : shown(), color => writeAll({[option.key]: color}));
        const row = comboRow(title, sources, source(), value => {
            button.visible = value === 'custom';
            writeAll({
                [option.followKey]: value === 'indicators',
                ...value === 'none' ? {[option.key]: NO_COLOR} : {},
                ...value === 'custom' ? {[option.key]: button.rgba.to_string()} : {},
                ...option.iconKey ? {[option.iconKey]: value === 'dominant'} : {},
            });
        });
        button.visible = source() === 'custom';
        row.add_suffix(button);
        return {row, show: value => {
            if (value !== NO_COLOR)
                showColor(button, value);
            selectChoice(row, sources, source());
            button.visible = source() === 'custom';
        }};
    },

    // A colour of its own, with no automatic value.
    'plain-color'(option, {title, shown, write}) {
        return colorChoiceRow(title, shown(), write, option.first);
    },
};
