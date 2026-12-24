// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// Option rows of colours (see ../styleOptionRows.js:CUSTOM_KINDS).

import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';

import {colorButton, comboRow, selectChoice} from '../styleEditorRows.js';

const N_ = text => text;

// The sources of a colour with followKey: on, the colour of the running
// indicators of each icon; off, the colour of the key. With iconKey on,
// the colour of each icon itself (fix list F9: the choice that drew the
// indicators' colour was named Icon Dominant).
const SOURCES = [['indicators', N_('Running indicators')], ['custom', N_('Custom')]];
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
            : shownOf(option.followKey) ? 'indicators' : 'custom';
        const button = colorButton(title, shown(), color => writeAll({[option.key]: color}));
        const row = comboRow(title, sources, source(), value => {
            button.visible = value === 'custom';
            writeAll({
                [option.followKey]: value === 'indicators',
                ...option.iconKey ? {[option.iconKey]: value === 'dominant'} : {},
            });
        });
        button.visible = source() === 'custom';
        row.add_suffix(button);
        return {row, show: value => {
            showColor(button, value);
            selectChoice(row, sources, source());
            button.visible = source() === 'custom';
        }};
    },

    // A colour of its own, with no automatic value.
    'plain-color'(option, {title, shown, write}) {
        const row = new Adw.ActionRow({title});
        const button = colorButton(title, shown(), write);
        row.add_suffix(button);
        row.activatable_widget = button;
        return {row, show: value => showColor(button, value)};
    },
};
