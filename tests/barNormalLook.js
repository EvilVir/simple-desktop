// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The Normal state of a bar keeps the look of the theme while it has no
// look of its own: a style only in Window touching leaves it the theme's
// see-through level (fix list F45), and so does a Normal style of only
// options, such as its Theme (F46). Each state's page shows only the
// option rows its own style holds, so its Reset to Defaults undoes them.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {DockPanelSettings} from '../src/dock/dockPanelSettings.js';
import {createRoutedSettings} from '../src/shared/routedSettings.js';
import {GROUP_STYLES, groupStyleId} from '../src/shared/styleGroupData.js';
import {optionKeys, optionStyleId, stateOptionPages} from '../src/shared/styleOptions.js';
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
const dock = new DockPanelSettings(settings);
const flush = () => {
    const context = GLib.MainContext.default();
    while (context.pending())
        context.iteration(false);
};
function apply(styles) {
    const {library, ref} = addSet(parseLibrary(settings.get_string(STYLE_LIBRARY_KEY)), {name: 'Bars',
        partsRevision: SET_PARTS_REVISION, styles});
    settings.set_string(STYLE_LIBRARY_KEY, serializeLibrary(library));
    applySet(settings, ref, librarySet(library, ref));
    flush();
}

// The opacity of each bar while no window touches it, and while one does.
const opacity = barSettings => {
    const level = barSettings.get_boolean('transparency-enabled') ? barSettings.get_int('transparency-level') : 0;
    if (!barSettings.get_boolean('transparency-on-unmaximized'))
        return [100 - level, 100 - level];
    return [100 - barSettings.get_int('transparency-dynamic-level'), 100 - level];
};
const drawn = () => ({taskbar: opacity(settings), dock: opacity(dock)});
const results = [];
const expect = (title, wanted) => {
    const found = drawn();
    results.push(title);
    assert(JSON.stringify(found) === JSON.stringify(wanted), `${title}: ${JSON.stringify(found)}`);
};
const pink = {source: 'custom', color: 'rgb(255,0,255)', transparency: 0};
const theme = drawn();
assert(theme.taskbar[0] > 0 && theme.taskbar[0] < 100, `The theme bar is not see-through: ${JSON.stringify(theme)}`);

// Window touching alone has a style: Normal keeps the theme's level.
apply({'taskbar-bar-touched': {background: pink}, 'dock-bar-touched': {background: pink}});
expect('Only Window touching styled', {taskbar: [theme.taskbar[0], 100], dock: [theme.dock[0], 100]});
// Normal alone has a style: it draws it in both, as before.
apply({'taskbar-bar-normal': {background: {...pink, transparency: 30}},
    'dock-bar-normal': {background: {...pink, transparency: 30}}});
expect('Only Normal styled', {taskbar: [70, 70], dock: [70, 70]});
// Normal's Background switched off over a parked colour still draws none.
apply({
    'taskbar-bar-normal': {background: {source: 'theme', color: 'rgb(1,2,3)', transparency: 0}, radius: 4},
    'taskbar-bar-touched': {background: pink},
    'dock-bar-normal': {background: {source: 'theme', color: 'rgb(1,2,3)', transparency: 0}, radius: 4},
    'dock-bar-touched': {background: pink},
});
expect('Normal Background off', {taskbar: [0, 100], dock: [0, 100]});
// A Normal of only options keeps the theme's level, alone and beside
// Window touching.
apply({'dock-bar-normal': {options: {'dock-panel-theme-follow-system': true}},
    'taskbar-bar-normal': {options: {'panel-theme-follow-system': true}}});
expect('Normal of only options', theme);
apply({
    'dock-bar-normal': {options: {'dock-panel-theme-follow-system': true}},
    'dock-bar-touched': {background: pink},
    'taskbar-bar-normal': {options: {'panel-theme-follow-system': true}},
    'taskbar-bar-touched': {background: pink},
});
expect('Normal of only options, Window touching styled', {taskbar: [theme.taskbar[0], 100],
    dock: [theme.dock[0], 100]});
dock.destroy();

// Every state's page shows only option rows its own style holds.
let pages = 0;
for (const {group, part, state} of GROUP_STYLES) {
    const id = groupStyleId(group.id, part.id, state);
    for (const page of stateOptionPages(group.id, part.id, state)) {
        pages++;
        for (const option of page.groups.flatMap(entry => entry.options)) {
            for (const key of optionKeys(option))
                assert(optionStyleId(key) === id, `${id} shows ${key}, which ${optionStyleId(key)} holds`);
        }
    }
}
assert(pages > 10, `Only ${pages} option pages`);
globalThis.print(`PASS barNormalLook: ${results.join(', ')}; ${pages} option pages show only the rows of their state`);
