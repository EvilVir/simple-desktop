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
import {groupStyleFields} from '../src/shared/styleGroups.js';
import {effectiveStyle, parentStyleId} from '../src/shared/styleInheritance.js';
import {stylePlace} from '../src/shared/stylePlaces.js';
import {createRoutedSettings} from '../src/shared/routedSettings.js';
import {parseColor} from '../src/shared/surfaceStyle.js';
import {StyleSetCapture, dropPreview, endPreview, startPreview} from '../src/shared/styleSetState.js';
import {
    INHERIT_FIELDS,
    applySet,
    builtinSetRef,
    inheritableValue,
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
// The other buttons draw the theme with their menu open, so the sets have
// no style for it (their Open state went, N8).
for (const id of Object.keys(ORIGINAL_SETS)) {
    const styles = normalizeSet(ORIGINAL_SETS[id]).styles;
    for (const styleId of ['appButtons-buttons-focusedHover', 'appButtons-buttons-open',
        'appPopups-items-focusedHover'])
        assert(styles[styleId], `${id} has no ${styleId}`);
    assert(!ORIGINAL_SETS[id].styles['otherButtons-buttons-open'] && !styles['otherButtons-buttons-open'] &&
        !Object.keys(styles).some(styleId => styleId.startsWith('otherButtons-buttons-')),
    `${id} styles the other buttons: ${Object.keys(styles).filter(styleId => styleId.startsWith('otherButtons-'))}`);
}

// Unlike a fresh install, the folder icon draws no tile behind its member
// icons (user decision 2026-12-21): Background and Border are off.
for (const id of Object.keys(ORIGINAL_SETS))
    assertNoFolderTile(id);

// A state with a parent inherits every field it does not set itself, as the
// editor stores a new state, so a change of Normal reaches it. The fields
// kept own would change the look if inherited: an open application button
// keeps its square corners under the Hover radius, and the Show desktop
// hover draws no line and no margin of its own.
const KEPT_OWN = {
    'appButtons-buttons-open': ['radius'],
    'otherButtons-showDesktop-hover': ['border', 'margin'],
};
const blank = newStyle('');
for (const id of Object.keys(ORIGINAL_SETS)) {
    const styles = normalizeSet(ORIGINAL_SETS[id]).styles;
    for (const [styleId, style] of Object.entries(styles)) {
        if (!parentStyleId(styleId))
            continue;
        const unset = INHERIT_FIELDS.filter(field => !(KEPT_OWN[styleId] ?? []).includes(field) &&
            sameValue(inheritableValue(style, field), inheritableValue(blank, field)));
        assert(sameValue(style.inherit ?? [], unset),
            `${id} ${styleId} inherits ${style.inherit}, expected ${unset}`);
    }
    // A new text of Normal reaches Hover and Pressed of each part the set
    // styles under the pointer; a hovered close button keeps its own icon
    // colour, white on red.
    const red = {source: 'custom', color: 'rgb(255,0,0)', transparency: 0};
    const parts = [...new Set(Object.keys(styles).filter(styleId => /-(hover|pressed)$/.test(styleId))
        .map(styleId => styleId.replace(/-[a-zA-Z]+$/, '')))];
    assert(parts.length >= 5, `${id} styles the pointer states of ${parts}`);
    for (const part of parts) {
        if (!groupStyleFields(`${part}-normal`).has('text') || part.endsWith('-closeButtons'))
            continue;
        const edited = {...styles, [`${part}-normal`]: {...styles[`${part}-normal`] ?? newStyle(''), text: red}};
        for (const state of ['hover', 'pressed']) {
            const text = effectiveStyle(edited, `${part}-${state}`)?.text;
            assert(sameValue(text, red), `${id} ${part}-${state} draws text ${JSON.stringify(text)}, not Normal's`);
        }
    }
}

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

// A preview shows the theme of the set as Apply does, and its end puts the
// user's own theme settings back exactly, unset ones included. Before, a
// previewed Original Light drew its light styles in the dark theme of the
// set in use, with white text.
const userValue = key => settings.get_user_value(key)?.deepUnpack() ?? null;
const userThemes = () => THEME_KEYS.map(userValue);
const preview = id => startPreview(settings, builtinSetRef(id), librarySet(parseLibrary(''), builtinSetRef(id)));
const inUseSettings = () => librarySet(parseLibrary(settings.get_string('style-library')), builtinSetRef('darkAcrylic')).settings;
apply('darkAcrylic');
const assignments = JSON.stringify(settings.get_value('style-assignments').deepUnpack());
// Follow system stored at its default, the Dock theme stored, the others
// unset.
settings.set_boolean('panel-theme-follow-system', true);
settings.set_string('dock-panel-theme', 'dark');
const own = [true, null, null, 'dark'];
assert(sameValue(userThemes(), own), `The user's themes are ${userThemes()}`);
preview('originalLight');
assert(sameValue(themeValues(), [false, 'light', false, 'light']), `A preview of Original Light shows ${themeValues()}`);
// A preview replacing another keeps the user's values to put back.
preview('originalDark');
assert(sameValue(themeValues(), [false, 'dark', false, 'dark']), `A preview of Original Dark shows ${themeValues()}`);
// The set in use does not take the previewed themes: the theme settings
// are options of the bar style, which sets do not carry.
const capture = new StyleSetCapture(settings);
capture.capture();
capture.destroy();
const captured = THEME_KEYS.map(key => inUseSettings()[key] ?? null);
assert(sameValue(captured, [null, null, null, null]), `The set in use took the themes ${captured}`);
// Preferences that were killed leave the marker; the next ones end it.
const restarted = createRoutedSettings(new Gio.Settings({schema_id: schema}),
    new Gio.Settings({schema_id: `${schema}.legacy`}));
endPreview(restarted);
restarted.destroy();
assert(sameValue(userThemes(), own), `Ending the preview gave the themes ${userThemes()}`);
assert(JSON.stringify(settings.get_value('style-assignments').deepUnpack()) === assignments &&
    !settings.get_string('style-preview'), 'Ending the preview did not bring back the set in use');
// A marker stored before previews showed the theme ends cleanly and leaves
// the theme alone.
settings.set_string('panel-theme', 'light');
settings.set_string('style-preview', JSON.stringify({ref: builtinSetRef('originalLight'),
    restore: settings.get_value('style-assignments').deepUnpack()}));
endPreview(settings);
assert(userValue('panel-theme') === 'light' && !settings.get_string('style-preview'),
    `An old marker ended with panel theme ${userValue('panel-theme')}`);
settings.reset('panel-theme');
// Apply after a preview ends with the applied set's theme.
preview('originalLight');
dropPreview(settings);
apply('originalDark');
assert(sameValue(themeValues(), [false, 'dark', false, 'dark']), `Apply after a preview gave ${themeValues()}`);
apply('darkAcrylic');
// Under the Windows XP look the theme stays the look's.
settings.set_boolean('windows-xp-theme-enabled', true);
settings.set_string('panel-theme', 'dark');
preview('originalLight');
assert(settings.get_string('panel-theme') === 'dark', 'A preview changed the theme of the Windows XP look');
endPreview(settings);
assert(settings.get_string('panel-theme') === 'dark', 'Ending a preview changed the theme of the Windows XP look');
settings.reset('windows-xp-theme-enabled');
for (const key of THEME_KEYS)
    settings.reset(key);

// Original Light draws every text black, in every state (user decision
// 2026-12-22), as the Shell reads it from the styles in use
// (styleKeyBackend.js). The parts a style cannot draw like the stock look
// stay unstyled and keep the theme's text: the bars, the other buttons, the
// Start menu buttons and footer, the tooltips and the Alt-Tab cards. The
// close buttons colour an icon, not text. The search box has no style, since a
// style without a background would take its pill away: it draws the text of
// the popup (startMenuItemStyles.js:_text).
const THEME_TEXT_PARTS = new Set(['taskbar-bar', 'dock-bar', 'otherButtons-buttons', 'startMenu-buttons',
    'startMenu-footer', 'startMenu-search', 'tooltips-tooltips', 'altTab-cards', 'windowPopups-closeButtons', 'altTab-closeButtons']);
apply('originalLight');
const notBlack = [];
for (const entry of GROUP_STYLES) {
    if (THEME_TEXT_PARTS.has(`${entry.group.id}-${entry.part.id}`) || !groupStyleFields(entry.id).has('text'))
        continue;
    for (const placeId of entry.places) {
        for (const [key, field] of stylePlace(placeId).entries) {
            const name = field.replace(/^(element|own):/, '');
            const value = settings.get_value(key).deepUnpack();
            if ((name === 'hasText' && value !== true) ||
                (name === 'text' && !sameValue(parseColor(value), [0, 0, 0, 1])))
                notBlack.push(`${entry.id} ${placeId} ${key}=${value}`);
        }
    }
}
assert(!notBlack.length, `Original Light draws text that is not black:\n${notBlack.join('\n')}`);
for (const key of ['style-assignments', 'style-library', ...THEME_KEYS])
    settings.reset(key);
settings.destroy();

globalThis.print('PASS originalSets');
