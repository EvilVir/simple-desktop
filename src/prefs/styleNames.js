// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {STYLE_LIBRARY_KEY, parseLibrary} from '../shared/styles.js';
import {PLACE_DEFAULT, stylePlace} from '../shared/stylePlaces.js';

// The names the preferences show for style sets and styles.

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
