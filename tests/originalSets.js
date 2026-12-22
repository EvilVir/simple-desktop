// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// Original Dark and Original Light, the built-in sets that look like a
// fresh install (src/shared/builtinOriginalSets.js): they load, survive
// normalisation unchanged, are listed with the built-in sets and carry no
// settings, so applying one returns the carried settings to their defaults.
// Each sets the panel, Dock and Start menu theme of its name, whatever the
// system theme (set.theme, styles.js:applySet).
// tests/shell/originalSets.sh checks their look against a fresh install.

import Gio from 'gi://Gio';

import {ORIGINAL_SETS} from '../src/shared/builtinOriginalSets.js';
import {GROUP_STYLES} from '../src/shared/styleGroupData.js';
import {createRoutedSettings} from '../src/shared/routedSettings.js';
import {
    applySet,
    builtinSetRef,
    librarySet,
    listSets,
    newStyle,
    normalizeSet,
    parseLibrary,
    sameValue,
    serializeLibrary,
} from '../src/shared/styles.js';
import {assertNoFolderTile} from './folderIconTile.js';

function assert(condition, message) {
    if (!condition)
        throw new Error(message);
}

const STYLE_IDS = new Set(GROUP_STYLES.map(entry => entry.id));
const EXPECTED = {originalDark: 'Original Dark', originalLight: 'Original Light'};

assert(sameValue(Object.keys(ORIGINAL_SETS).sort(), Object.keys(EXPECTED).sort()),
    `Original sets are ${Object.keys(ORIGINAL_SETS)}`);

const library = parseLibrary(serializeLibrary({sets: {}, builtinSets: {}}));
const listed = listSets(library);

for (const [id, name] of Object.entries(EXPECTED)) {
    const raw = ORIGINAL_SETS[id];
    assert(raw.name === name, `${id} is named ${raw.name}`);
    assert(sameValue(raw.settings, {}), `${id} carries settings: ${JSON.stringify(raw.settings)}`);

    // Every style is a state of a part and draws something: normalisation
    // drops a style equal to a new one, so none may go missing.
    const normalized = normalizeSet(raw);
    for (const styleId of Object.keys(raw.styles)) {
        assert(STYLE_IDS.has(styleId), `${id} styles an unknown state ${styleId}`);
        assert(styleId in normalized.styles, `${id} loses ${styleId} when normalised`);
        assert(!sameValue(normalized.styles[styleId], newStyle()), `${id} ${styleId} draws nothing`);
    }
    assert(sameValue(Object.keys(normalized.styles).sort(), Object.keys(raw.styles).sort()),
        `${id} normalises to other states: ${Object.keys(normalized.styles)}`);
    assert(sameValue(normalizeSet(normalized), normalized), `${id} changes when normalised again`);

    // The set list shows it as an unchanged built-in set, and the library
    // gives it as shipped.
    const ref = builtinSetRef(id);
    const entry = listed.find(item => item.ref === ref);
    assert(entry, `${id} is not in the set list`);
    assert(entry.builtin && !entry.changed && entry.name === name,
        `${id} is listed as ${JSON.stringify({builtin: entry.builtin, changed: entry.changed, name: entry.name})}`);
    assert(sameValue(librarySet(library, ref), normalized), `${id} differs in the library`);
}

// Each variant keeps the colours of its own theme: the hover highlight of the
// application buttons is white on the dark panel and black on the light one.
const hoverColor = id => normalizeSet(ORIGINAL_SETS[id]).styles['appButtons-buttons-hover'].background.color;
assert(hoverColor('originalDark').startsWith('rgba(255,255,255,'), `Dark hover is ${hoverColor('originalDark')}`);
assert(hoverColor('originalLight').startsWith('rgba(0,0,0,'), `Light hover is ${hoverColor('originalLight')}`);

// The focused hover and open looks of the stylesheet have styles of their
// own, as a focused button under the pointer and an open menu draw them.
for (const id of Object.keys(ORIGINAL_SETS)) {
    const styles = normalizeSet(ORIGINAL_SETS[id]).styles;
    for (const styleId of ['appButtons-buttons-focusedHover', 'appButtons-buttons-open',
        'otherButtons-buttons-open', 'appPopups-items-focusedHover'])
        assert(styles[styleId], `${id} has no ${styleId}`);
}

// Unlike a fresh install, the folder icon draws no tile behind its member
// icons (user decision 2026-12-21): Background and Border are off.
for (const id of Object.keys(ORIGINAL_SETS))
    assertNoFolderTile(id);

// Applying a set gives the panel and the Dock the theme the set names, also
// against the system theme, and a set that names none (Dark Acrylic, which
// sets the theme in its bar style) the stored defaults back. Under the
// Windows XP look the theme is the look's own.
const schema = 'org.gnome.shell.extensions.simple-taskbar';
const settings = createRoutedSettings(new Gio.Settings({schema_id: schema}),
    new Gio.Settings({schema_id: `${schema}.legacy`}));
const THEME_KEYS = ['panel-theme-follow-system', 'panel-theme', 'dock-panel-theme-follow-system', 'dock-panel-theme'];
const themeValues = () => THEME_KEYS.map(key => settings.get_value(key).deepUnpack());
const apply = id => applySet(settings, builtinSetRef(id), librarySet(parseLibrary(''), builtinSetRef(id)));
for (const [id, theme] of [['originalLight', 'light'], ['originalDark', 'dark'], ['originalLight', 'light']]) {
    assert(normalizeSet(ORIGINAL_SETS[id]).theme === theme, `${id} names the theme ${normalizeSet(ORIGINAL_SETS[id]).theme}`);
    apply(id);
    assert(sameValue(themeValues(), [false, theme, false, theme]), `${id} applies the themes ${themeValues()}`);
}
apply('darkAcrylic');
const stored = THEME_KEYS.filter(key => settings.get_user_value(key));
assert(!stored.length, `Dark Acrylic keeps the stored themes ${stored}`);
settings.set_boolean('windows-xp-theme-enabled', true);
settings.set_string('panel-theme', 'dark');
apply('originalLight');
assert(settings.get_string('panel-theme') === 'dark', 'Original Light changes the theme of the Windows XP look');
settings.reset('windows-xp-theme-enabled');
for (const key of THEME_KEYS)
    settings.reset(key);
settings.destroy();

globalThis.print('PASS originalSets');
