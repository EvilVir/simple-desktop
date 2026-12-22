// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The Window touching state of the taskbar and the dock bar chooses its own
// surface effect: the editor shows the row for it, each touched place reads
// the effect through a key of its own (the dock's routed like Normal's), and
// while the state inherits the effect, or has no style, the key holds the
// effect of Normal.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {DockPanelSettings} from '../src/dock/dockPanelSettings.js';
import {createRoutedSettings} from '../src/shared/routedSettings.js';
import {groupStyleFields} from '../src/shared/styleGroups.js';
import {SURFACE_EFFECT_KEYS, placeSurfaceEffect} from '../src/shared/surfaceEffectPlaces.js';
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

// 1. The editor shows the Surface effect row for Window touching, as for
// Normal, and each touched place has a key of its own.
for (const bar of ['taskbar', 'dock']) {
    for (const state of ['normal', 'touched'])
        assert(groupStyleFields(`${bar}-bar-${state}`).has('highlightEffect'), `${bar} ${state} has no Surface effect row`);
}
assert(SURFACE_EFFECT_KEYS.taskbarTouched === 'taskbar-touched-surface-effect' &&
    SURFACE_EFFECT_KEYS.dockTouched === 'dock-touched-surface-effect',
`The touched keys are ${SURFACE_EFFECT_KEYS.taskbarTouched} and ${SURFACE_EFFECT_KEYS.dockTouched}`);

// 2. What each key holds for a set.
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
    const {library, ref} = addSet(parseLibrary(settings.get_string(STYLE_LIBRARY_KEY)), {name: 'Touched',
        partsRevision: SET_PARTS_REVISION, styles});
    settings.set_string(STYLE_LIBRARY_KEY, serializeLibrary(library));
    applySet(settings, ref, librarySet(library, ref));
    flush();
}
const effect = id => ({id, options: {}});
const background = {source: 'custom', color: 'rgb(10,20,30)', transparency: 0};
// The effect id each bar draws in each state, and whether it follows the
// windows that touch it.
const drawn = () => Object.fromEntries(['taskbar', 'dock'].map(bar => {
    const barSettings = bar === 'dock' ? dock : settings;
    return [bar, [
        placeSurfaceEffect(barSettings, 'taskbar')?.definition.id ?? null,
        placeSurfaceEffect(barSettings, 'taskbarTouched')?.definition.id ?? null,
        barSettings.get_boolean('transparency-on-unmaximized'),
    ]];
}));
const expect = (wanted, title) => {
    const found = drawn();
    assert(JSON.stringify(found) === JSON.stringify(wanted), `${title}: ${JSON.stringify(found)}`);
};

// A fresh install draws no effect.
expect({taskbar: [null, null, false], dock: [null, null, false]}, 'Fresh install');
// Without a touched style the touched keys hold Normal's effect, and the
// bars do not follow the windows.
apply({'taskbar-bar-normal': {highlightEffect: effect('aurora')}, 'dock-bar-normal': {highlightEffect: effect('mica')}});
expect({taskbar: ['aurora', 'aurora', false], dock: ['mica', 'mica', false]}, 'No touched style');
// A touched style that inherits the effect holds Normal's.
apply({
    'taskbar-bar-normal': {highlightEffect: effect('aurora')},
    'taskbar-bar-touched': {background, inherit: ['highlightEffect']},
    'dock-bar-normal': {highlightEffect: effect('mica')},
    'dock-bar-touched': {background, inherit: ['highlightEffect']},
});
expect({taskbar: ['aurora', 'aurora', true], dock: ['mica', 'mica', true]}, 'Inherited effect');
// Its own effect, or its own None.
apply({
    'taskbar-bar-normal': {highlightEffect: effect('aurora')},
    'taskbar-bar-touched': {highlightEffect: effect('iridescent')},
    'dock-bar-normal': {highlightEffect: effect('mica')},
    'dock-bar-touched': {background},
});
expect({taskbar: ['aurora', 'iridescent', true], dock: ['mica', null, true]}, 'Own effects');
// The touched state alone has an effect.
apply({'taskbar-bar-touched': {highlightEffect: effect('frosted')}, 'dock-bar-touched': {highlightEffect: effect('emboss')}});
expect({taskbar: [null, 'frosted', true], dock: [null, 'emboss', true]}, 'Touched only');
dock.destroy();
print('Touched bar surface effects: OK');
