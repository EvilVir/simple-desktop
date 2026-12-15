// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {STYLE_LIBRARY_KEY, parseLibrary} from '../shared/styles.js';

// The names the preferences show for style sets and styles.

export function readLibrary(settings) {
    return parseLibrary(settings.get_string(STYLE_LIBRARY_KEY));
}

export function setName(set, builtin) {
    if (!set.name)
        return _('Unnamed Set');
    return builtin ? _(set.name) : set.name;
}
