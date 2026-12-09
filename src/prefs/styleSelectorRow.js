// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {
    STYLE_ASSIGNMENTS_KEY,
    STYLE_LIBRARY_KEY,
    listStyles,
    parseAssignments,
    parseLibrary,
    setPlaceStyle,
} from '../shared/styleLibrary.js';
import {PLACE_DEFAULT, stylePlace} from '../shared/stylePlaces.js';

export function readLibrary(settings) {
    return parseLibrary(settings.get_string(STYLE_LIBRARY_KEY));
}

export function readAssignments(settings, library = readLibrary(settings)) {
    return parseAssignments(library, settings.get_value(STYLE_ASSIGNMENTS_KEY).deepUnpack());
}

export function placeDefaultLabel(placeId) {
    switch (stylePlace(placeId).inherits) {
    case PLACE_DEFAULT.POPUPS:
        return _('Same as Menus and Popups');
    case PLACE_DEFAULT.HIGHLIGHT:
        return _('Same as Application Icon Highlight');
    default:
        return _('Default');
    }
}

// The name of a style with the name of its set.
export function styleLabel(entry) {
    const name = entry.name || _('Unnamed Style');
    return entry.setName ? `${entry.setName} › ${name}` : name;
}

// A row that picks the named style of a place. Styles are made and changed
// on the Styles page.
export function createStyleSelectorRow(settings, connectSettings, placeId, {
    title = _('Style'),
    subtitle = _('Choose a style of a style set from the Styles page'),
} = {}) {
    const base = settings.baseSettings ?? settings;
    const model = new Gtk.StringList();
    const row = new Adw.ComboRow({title, subtitle, model});
    let refs = [];
    let syncing = false;
    const sync = () => {
        const library = readLibrary(base);
        const styles = listStyles(library);
        refs = [null, ...styles.map(style => style.ref)];
        syncing = true;
        model.splice(0, model.get_n_items(), [
            placeDefaultLabel(placeId),
            ...styles.map(style => styleLabel(style)),
        ]);
        const current = readAssignments(base, library)[placeId] ?? null;
        row.selected = Math.max(refs.indexOf(current), 0);
        syncing = false;
    };
    row.connect('notify::selected', () => {
        if (!syncing)
            setPlaceStyle(base, placeId, refs[row.selected] ?? null);
    });
    connectSettings(base, `changed::${STYLE_LIBRARY_KEY}`, sync);
    connectSettings(base, `changed::${STYLE_ASSIGNMENTS_KEY}`, sync);
    sync();
    return row;
}

export function addStyleSelectorRow(group, settings, connectSettings, placeId, options) {
    const row = createStyleSelectorRow(settings, connectSettings, placeId, options);
    group.add(row);
    return row;
}
