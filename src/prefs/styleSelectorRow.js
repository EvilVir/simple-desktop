// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';
import Pango from 'gi://Pango';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {
    STYLE_ASSIGNMENTS_KEY,
    STYLE_LIBRARY_KEY,
    libraryStyle,
    listSets,
    parseLibrary,
    readAssignments,
    setElementStyle,
    setStyles,
    splitStyleRef,
    librarySet,
} from '../shared/styles.js';
import {PLACE_DEFAULT, highlightStatePlaceId, stylePlace} from '../shared/stylePlaces.js';

export function readLibrary(settings) {
    return parseLibrary(settings.get_string(STYLE_LIBRARY_KEY));
}

export function setName(set, builtin) {
    if (!set.name)
        return _('Unnamed Set');
    return builtin ? _(set.name) : set.name;
}

export function styleName(style, builtin) {
    if (!style.name)
        return _('Unnamed Style');
    return builtin ? _(style.name) : style.name;
}

// What an element without a style of its own looks like.
export function defaultStyleLabel(elementId) {
    switch (stylePlace(elementId)?.inherits) {
    case PLACE_DEFAULT.POPUPS:
        return _('Same as Other Menus and Popups');
    case PLACE_DEFAULT.SYSTEM:
        return _('System Theme Style');
    case PLACE_DEFAULT.HIGHLIGHT:
        return _('Same as Application Icon Highlight');
    case PLACE_DEFAULT.STATE:
        return _('Same as Highlight');
    case PLACE_DEFAULT.PANEL:
        return elementId === 'dockTouched' ? _('Same as Dock') : _('Same as Taskbar');
    default:
        return _('Default');
    }
}

// "Set › Style" for a style reference, or the default look for none.
function styleRefLabel(library, ref, elementId) {
    const style = libraryStyle(library, ref);
    if (!style)
        return defaultStyleLabel(elementId);

    const {setRef} = splitStyleRef(ref);
    const builtin = setRef.startsWith('builtin:');
    return `${setName(librarySet(library, setRef), builtin)} › ${styleName(style, builtin)}`;
}

// A menu with Default first and a submenu of styles for each set.
function styleMenu(library, action, elementId) {
    const menu = new Gio.Menu();
    const top = new Gio.Menu();
    top.append_item(Gio.MenuItem.new(defaultStyleLabel(elementId), `${action}::`));
    menu.append_section(null, top);
    const sets = new Gio.Menu();
    for (const entry of listSets(library)) {
        const styles = setStyles(entry.ref, entry.set);
        if (!styles.length)
            continue;

        const submenu = new Gio.Menu();
        for (const {ref, style} of styles) {
            const item = Gio.MenuItem.new(styleName(style, entry.builtin), null);
            item.set_action_and_target_value(action, new GLib.Variant('s', ref));
            submenu.append_item(item);
        }
        sets.append_submenu(setName(entry.set, entry.builtin), submenu);
    }
    menu.append_section(null, sets);
    return menu;
}


const LABEL_MAX_CHARS = 32;
// A row that picks the style of an element, from a menu of the sets and
// their styles. Styles are made and changed on the Styles page.
export function createStyleSelectorRow(settings, connectSettings, elementId, {
    title = _('Style'),
    subtitle = '',
} = {}) {
    const base = settings.baseSettings ?? settings;
    const row = new Adw.ActionRow({title, subtitle});
    const label = new Gtk.Label({
        ellipsize: Pango.EllipsizeMode.END,
        max_width_chars: LABEL_MAX_CHARS,
    });
    const button = new Gtk.MenuButton({
        valign: Gtk.Align.CENTER,
        child: label,
        tooltip_text: _('Choose a style of a style set from the Styles page'),
    });
    row.add_suffix(button);
    row.activatable_widget = button;

    const actions = new Gio.SimpleActionGroup();
    const select = new Gio.SimpleAction({
        name: 'select',
        parameter_type: new GLib.VariantType('s'),
        state: new GLib.Variant('s', ''),
    });
    select.connect('activate', (_action, parameter) => {
        setElementStyle(base, elementId, parameter.unpack() || null);
    });
    actions.add_action(select);
    row.insert_action_group('style', actions);

    const sync = () => {
        const library = readLibrary(base);
        const ref = readAssignments(base, library)[elementId] ?? '';
        select.set_state(new GLib.Variant('s', ref));
        label.label = styleRefLabel(library, ref, elementId);
        // A long subtitle would otherwise squeeze the name down to a few
        // letters.
        label.width_chars = Math.min(label.label.length, LABEL_MAX_CHARS);
        button.menu_model = styleMenu(library, 'style.select', elementId);
    };
    connectSettings(base, `changed::${STYLE_LIBRARY_KEY}`, sync);
    connectSettings(base, `changed::${STYLE_ASSIGNMENTS_KEY}`, sync);
    sync();
    return row;
}

export function addStyleSelectorRow(group, settings, connectSettings, elementId, options) {
    const row = createStyleSelectorRow(settings, connectSettings, elementId, options);
    group.add(row);
    return row;
}

// The style rows of a highlight: its style, and the styles it has while its
// element is hovered and while it is pressed.
export function addHighlightStyleRows(group, settings, connectSettings, placeId, {
    title = _('Style'),
    hoverTitle = _('Hover Style'),
    pressedTitle = _('Pressed Style'),
} = {}) {
    return [
        addStyleSelectorRow(group, settings, connectSettings, placeId, {title}),
        addStyleSelectorRow(group, settings, connectSettings, highlightStatePlaceId(placeId, 'hover'), {
            title: hoverTitle,
            subtitle: _('While the pointer is over it'),
        }),
        addStyleSelectorRow(group, settings, connectSettings, highlightStatePlaceId(placeId, 'pressed'), {
            title: pressedTitle,
            subtitle: _('While it is clicked and held'),
        }),
    ];
}
