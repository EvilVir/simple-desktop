// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The rows of a color of a style: its source with the color beside it, and
// the slider of its transparency. The sections of the style editor
// (styleSectionRows.js) and the option pages (styleOptionKinds/colors.js)
// share them.

import Gdk from 'gi://Gdk';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {COLOR_SOURCE} from '../shared/styles.js';
import {
    fieldAlpha,
    fieldColorChanged,
    fieldTransparency,
    fieldTransparencyChanged,
    pickFieldColor,
    restoreFieldColor,
    restoreFieldTransparency,
    setFieldTransparency,
    sourceOf,
    switchFieldSource,
} from './colorTransparency.js';
import {colorButton, comboRow, insertChoice, removeChoice, selectChoice, sliderRow} from './styleEditorRows.js';

const {CUSTOM, DOMINANT, NONE, THEME} = COLOR_SOURCE;

// field() gives the color ({source, color, colorTransparency}) and
// update(change) changes it and saves. The button shows the color opaque, on
// buttonRow while the source is Custom; its dialog starts from the alpha the
// slider shows and gives the slider a new one. With whole the slider is the
// one Transparency of the part (colorTransparency.js). It shows for each source
// that fades(source). The caller adds both rows.
// Icon Dominant is offered while dominant.offered(), checked again by
// dominant.watch(callback); a style that holds it keeps showing it until
// another source is picked, and opening the page writes nothing. While the
// color is the theme's, the list shows the last source of its own, source().
export function colorSourceRows({title, colorTitle, sources, field, update, connectSettings, buttonRow = null,
    dominant = {offered: () => true, watch: () => {}}, sliderTitle = _('Color transparency'), whole = false,
    fades = source => source !== NONE}) {
    let syncing = false;
    let picked = sourceOf(field()) === THEME ? CUSTOM : sourceOf(field());
    let memory = {};
    const quietly = change => {
        const before = syncing;
        syncing = true;
        change();
        syncing = before;
    };
    const offers = source => source !== DOMINANT || picked === source || dominant.offered();
    const choices = sources.filter(([source]) => offers(source));
    const button = colorButton(colorTitle, field().color, color => {
        if (syncing)
            return;
        update(target => pickFieldColor(target, color, whole));
        sync();
    });
    const transparency = sliderRow(sliderTitle, fieldTransparency(field(), whole), value => {
        if (syncing)
            return;
        update(target => setFieldTransparency(target, value, whole));
        sync();
    }, connectSettings);
    const row = comboRow(title, choices, picked, source => {
        if (syncing)
            return;
        update(target => switchFieldSource(target, source, memory, whole));
        sync();
    });
    (buttonRow ?? row).add_suffix(button);
    if (buttonRow)
        buttonRow.activatable_widget = button;
    const syncChoices = () => quietly(() => {
        const at = choices.findIndex(([source]) => source === DOMINANT);
        const shown = sources.some(([source]) => source === DOMINANT) && offers(DOMINANT);
        // The place of the selected choice may move, not the choice.
        if (shown && at < 0) {
            const before = sources.findIndex(([source]) => source === DOMINANT);
            insertChoice(row, choices, before, sources[before]);
        } else if (!shown && at >= 0) {
            removeChoice(row, choices, at);
        }
        selectChoice(row, choices, picked);
    });
    // Shows what the style holds.
    const sync = () => {
        const now = field();
        const source = sourceOf(now);
        if (source !== THEME)
            picked = source;
        syncChoices();
        quietly(() => {
            const color = new Gdk.RGBA();
            if (color.parse(now.color)) {
                if (whole)
                    color.alpha = fieldAlpha(now, whole);
                button.rgba = color;
            }
            transparency.set_value(fieldTransparency(now, whole));
        });
        (buttonRow ?? button).visible = picked === CUSTOM;
        transparency.visible = fades(source);
    };
    sync();
    dominant.watch(syncChoices);
    // Puts back what the list and the button set, or what the slider sets.
    const restore = original => {
        update(target => restoreFieldColor(target, original, whole));
        memory = {};
        sync();
    };
    const restoreTransparency = original => {
        update(target => restoreFieldTransparency(target, original, whole));
        sync();
    };
    return {row, transparency, restore, restoreTransparency, sync, source: () => picked};
}

// Restore Default on the list of a color and on its slider; pick gives the
// color of the original.
export function revertColor(revert, color, field, pick, whole = false) {
    revert(color.row, original => field().source !== THEME && pick(original).source !== THEME &&
        fieldColorChanged(field(), pick(original)), original => color.restore(pick(original)));
    revert(color.transparency, original => fieldTransparencyChanged(field(), pick(original), whole),
        original => color.restoreTransparency(pick(original)));
}
