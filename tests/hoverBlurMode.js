// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The hover cards of Alt-Tab and the window previews blur in the Blur Mode
// of their style: the editor shows the row and the card reads its key
// (highlightBlur.js:HighlightBlur._defaultOptions). Before, the row was
// hidden and the cards always drew the dynamic blur.

import GLib from 'gi://GLib';
import Gio from 'gi://Gio';

import {createRoutedSettings} from '../src/shared/routedSettings.js';
import {groupStyleId} from '../src/shared/styleGroupData.js';
import {groupStyleFields} from '../src/shared/styleGroups.js';
import {
    SET_PARTS_REVISION,
    STYLE_LIBRARY_KEY,
    addSet,
    applySet,
    librarySet,
    parseLibrary,
    serializeLibrary,
} from '../src/shared/styles.js';

function assert(condition, message) {
    if (!condition)
        throw new Error(message);
}

const schema = 'org.gnome.shell.extensions.simple-taskbar';
const settings = createRoutedSettings(new Gio.Settings({schema_id: schema}),
    new Gio.Settings({schema_id: `${schema}.legacy`}));
const flush = () => {
    const context = GLib.MainContext.default();
    while (context.pending())
        context.iteration(false);
};

const CARDS = [
    ['altTab', 'grid-alt-tab-highlight-blur-mode'],
    ['windowPopups', 'window-preview-highlight-blur-mode'],
];
const checked = [];
for (const [group, key] of CARDS) {
    const id = groupStyleId(group, 'cards', 'hover');
    assert(groupStyleFields(id).has('blurMode'), `${id} shows no Blur Mode row`);
    for (const mode of ['static', 'dynamic']) {
        const {library, ref} = addSet(parseLibrary(settings.get_string(STYLE_LIBRARY_KEY)), {name: `Blur ${mode}`,
            partsRevision: SET_PARTS_REVISION, styles: {[id]: {blur: {enabled: true, radius: 12, mode}}}});
        settings.set_string(STYLE_LIBRARY_KEY, serializeLibrary(library));
        applySet(settings, ref, librarySet(library, ref));
        flush();
        assert(settings.get_string(key) === mode, `${id} with ${mode} blur draws ${settings.get_string(key)}`);
    }
    checked.push(id);
}
globalThis.print(`PASS hoverBlurMode: ${checked.join(', ')} show and draw their Blur Mode`);
