// SPDX-License-Identifier: GPL-2.0-or-later
// Fix list F37: a mode card wrote 377 keys of one path in one change, and
// GSettings ends a process that sees 256 or more at once
// (gsettings.c:settings_backend_keys_changed). In the real preferences
// window, every mode card from every mode and every Position of the bar in
// every mode: no change holds more than 255 keys of a path, the process
// lives, and the stored values equal those of the functions run in one
// unsplit delayed change. Then the parts themselves
// (settingsUtils.js:writeChanges): the profile transition on in the first,
// the keys the Shell rebuilds for and the transition back in the last.
// Last, Reset and Import of a profile with more values than one change holds.
import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk?version=4.0';
import {find, findAll, openPreferences, wait} from './prefsWindow.js';

const {applyMode} = await import('../src/prefs/panelModeGroup.js');
const {alternativePanelPosition} = await import('../src/shared/panelPositionUtils.js');
const {PANEL_PROFILE_STATE_KEYS, setDockPosition, setPanelPosition} = await import('../src/shared/panelModeProfiles.js');
const {createRoutedSettings} = await import('../src/shared/routedSettings.js');
const {THEMED_VALUES_MIGRATED_KEY} = await import('../src/shared/themedKeys.js');
const {LAST_WRITTEN_KEYS, writeChanges} = await import('../src/shared/settingsUtils.js');

function check(condition, message) {
    if (!condition)
        throw new Error(message);
}

const window = openPreferences();
await wait(100);
const settings = window._settings;
const main = settings.mainSettings;

// The largest change of each path seen by a watcher of its own.
const largest = new Map();
const watchers = [main, main.get_child('dock'), main.get_child('default-panel')].map(watched => {
    const watcher = new Gio.Settings({settings_schema: watched.settings_schema, path: watched.path});
    watcher.connect('change-event', (_settings, keys, count) => {
        largest.set(watched.path, Math.max(largest.get(watched.path) ?? 0, count ?? keys?.length ?? 0));
        return false;
    });
    return watcher;
});

const noLegacy = {settings_schema: {list_keys: () => []}};
const fresh = () => createRoutedSettings(new Gio.Settings({settings_schema: main.settings_schema, path: main.path}),
    noLegacy);
const stored = target => Object.fromEntries(target.settings_schema.list_keys()
    .map(key => [key, target.get_user_value(key)?.print(true) ?? null]));
const differences = (expected, actual) => Object.keys(expected)
    .filter(key => expected[key] !== actual[key])
    .map(key => `${key}: ${actual[key]} (expected ${expected[key]})`);

// The values of write() run in one delayed change, as the preferences did
// before, with what the window does after a change of the panel position or
// the Dock mode (dockAppearanceGroup.js:syncPanelPositionConflict).
function unsplit(write) {
    const scratch = fresh();
    scratch.delay();
    const before = [scratch.get_string('panel-position'), scratch.get_boolean('dock-mode')];
    write(scratch);
    const panelPosition = scratch.get_string('panel-position');
    const dockShown = scratch.get_boolean('dock-mode') && scratch.get_boolean('default-gnome-panel');
    if ((panelPosition !== before[0] || scratch.get_boolean('dock-mode') !== before[1]) &&
        dockShown && scratch.get_string('dock-position') === panelPosition)
        setDockPosition(scratch, alternativePanelPosition(panelPosition));
    // Dropped unapplied: revert() reports every key in one change.
    const values = stored(scratch);
    scratch.destroy();
    return values;
}

const cardLabels = {
    'taskbar': 'Taskbar', 'dock': 'Dock', 'default-panel': 'Default GNOME Panel',
    'windows-xp': 'Windows XP', 'windows-10': 'Windows 10', 'macos-dock': 'macOS Dock',
};
const cards = Object.fromEntries(Object.entries(cardLabels).map(([mode, label]) => {
    const card = find(window, widget => widget instanceof Gtk.ToggleButton &&
        widget.has_css_class('simple-taskbar-thumbnail') &&
        find(widget, child => child instanceof Gtk.Label && child.label === label) !== null);
    check(card, `No card ${label}`);
    return [mode, card];
}));
const positionRow = find(window, widget => widget.title === 'Position' &&
    widget.tooltip_text !== 'Screen edge the Dock sits on' && findAll(widget, child =>
        child instanceof Gtk.ToggleButton && child.label === 'Left').length > 0);
check(positionRow, 'No Position row of the panel');
const edgeLabels = {top: 'Top', bottom: 'Bottom', left: 'Left', right: 'Right'};
// The row lays its buttons out in a few wrappings; each copy selects.
const positionButton = edge => find(positionRow,
    widget => widget instanceof Gtk.ToggleButton && widget.label === edgeLabels[edge]);

let steps = 0;
const problems = [];
async function step(name, write, press) {
    const expected = unsplit(write);
    largest.clear();
    press();
    await wait(30);
    steps++;
    for (const [path, count] of largest) {
        if (count > 255)
            problems.push(`${name}: ${count} keys of ${path} in one change`);
    }
    const wrong = differences(expected, stored(settings));
    if (wrong.length)
        problems.push(`${name}: ${wrong.length} values differ: ${wrong.slice(0, 6).join('; ')}`);
}

const choose = async mode => {
    if (!cards[mode].active) {
        await step(`card ${mode}`, target => applyMode(target, mode), () => {
            cards[mode].active = true;
        });
    }
};
let biggest = 0;
for (const from of Object.keys(cards)) {
    for (const to of Object.keys(cards)) {
        if (to === from)
            continue;
        await choose(from);
        await choose(to);
        biggest = Math.max(biggest, ...largest.values());
    }
    await choose(from);
    for (const edge of ['left', 'right', 'top', 'bottom', 'left', 'bottom']) {
        await step(`${from} position ${edge}`, target => setPanelPosition(target, edge), () => {
            positionButton(edge).active = true;
        });
    }
}
check(problems.length === 0, `${problems.length} problems:\n${problems.join('\n')}`);
check(biggest > 0, 'No change was seen');

// The parts: more keys than a part holds.
const keys = main.settings_schema.list_keys().filter(key => main.settings_schema.get_key(key)
    .get_value_type().dup_string() === 'b' && !LAST_WRITTEN_KEYS.includes(key) &&
    key !== 'panel-profile-transition').slice(0, 25);
const parts = [];
const watcher = new Gio.Settings({settings_schema: main.settings_schema, path: main.path});
const transitionOf = () => watcher.get_boolean('panel-profile-transition');
watcher.connect('change-event', (_settings, quarks, count) => {
    parts.push({count: count ?? quarks?.length ?? 0, transition: transitionOf(), mode: watcher.get_boolean('taskbar-dynamic')});
    return false;
});
const before = stored(settings);
const target = fresh();
writeChanges(target, written => {
    written.set_boolean('panel-profile-transition', true);
    for (const key of keys)
        written.set_boolean(key, !written.storedValue(key).get_boolean());
    written.set_boolean('taskbar-dynamic', !written.get_boolean('taskbar-dynamic'));
    written.set_boolean('panel-profile-transition', false);
}, {partSize: 10});
await wait(30);
const counts = parts.map(part => part.count).join(' ');
check(counts === '10 10 8', `The parts held ${counts} keys (expected 10 10 8)`);
check(parts[0].transition && parts[1].transition && !parts[2].transition,
    `The transition in the parts: ${parts.map(part => part.transition).join(' ')}`);
check(parts[0].mode === parts[1].mode && parts[2].mode !== parts[1].mode,
    'The bar shape did not change in the last part alone');
const changed = Object.keys(before).filter(key => before[key] !== stored(settings)[key]);
check(changed.length === keys.length + 1, `${changed.length} keys changed (expected ${keys.length + 1})`);
// Writing what is stored changes nothing (storedValue: a style may set
// what the key reads).
parts.length = 0;
writeChanges(target, written => {
    for (const key of keys)
        written.set_boolean(key, written.storedValue(key).get_boolean());
});
await wait(30);
check(parts.length === 0, `Writing the stored values made ${parts.length} changes`);

// Export, Reset and Import go through the same helper: with about 300
// stored values, Reset stores the defaults and Import the exported values
// again, in changes GSettings allows. The file and confirm dialogs answer
// at once. Every switch turns over and every whole number moves one step.
const otherValue = key => {
    const schemaKey = main.settings_schema.get_key(key);
    const value = main.get_default_value(key);
    if (value.get_type_string() === 'b')
        return new GLib.Variant('b', !value.get_boolean());
    return [1, -1].map(step => new GLib.Variant('i', value.get_int32() + step))
        .find(next => schemaKey.range_check(next)) ?? null;
};
const toggled = main.settings_schema.list_keys().filter(key => ['b', 'i'].includes(main.settings_schema
    .get_key(key).get_value_type().dup_string()) && key !== 'panel-profile-transition' &&
    !LAST_WRITTEN_KEYS.includes(key) && !PANEL_PROFILE_STATE_KEYS.includes(key) &&
    key !== THEMED_VALUES_MIGRATED_KEY && otherValue(key));
check(toggled.length > 255, `Only ${toggled.length} values to store`);
writeChanges(target, written => {
    for (const key of toggled)
        written.set_value(key, otherValue(key));
});
await wait(100);
const exported = Object.fromEntries(toggled.map(key => [key, settings.storedValue(key).print(true)]));
const [profileFile] = Gio.File.new_tmp('simple-taskbar-profile-XXXXXX.json');
Gtk.FileDialog.prototype.save = (parent, cancellable, callback) => callback({save_finish: () => profileFile}, null);
Gtk.FileDialog.prototype.open = (parent, cancellable, callback) => callback({open_finish: () => profileFile}, null);
Adw.AlertDialog.prototype.choose = (parent, cancellable, callback) => callback({choose_finish: () => 'reset'}, null);
const button = label => find(window, widget => widget instanceof Gtk.Button && widget.label === label);
button('Export…').emit('clicked');
await wait(500);
largest.clear();
button('Reset…').emit('clicked');
await wait(300);
check(Math.max(...largest.values()) <= 255, `Reset changed ${JSON.stringify([...largest])} keys at once`);
// Some rows store the value they show again (the Opens To choice, Super
// and Super+Tab that exclude each other): the default, as before.
const unreset = toggled.filter(key => !settings.storedValue(key).equal(main.get_default_value(key)));
check(unreset.length === 0, `Reset left ${unreset.length} values: ${unreset.slice(0, 6).join(' ')}`);
// The undo of a change everywhere belongs to the sets before the import.
main.set_string('style-library', JSON.stringify({version: 2, sets: {mine: {name: 'Mine', styles: {}}}}));
main.set_string('style-everywhere', JSON.stringify({ref: 'builtin:darkAcrylic', action: 'font', count: 1, states: {}}));
largest.clear();
button('Import…').emit('clicked');
await wait(500);
check(!main.get_string('style-everywhere'), 'Import kept the undo of the sets before it');
check(Math.max(...largest.values()) <= 255, `Import changed ${JSON.stringify([...largest])} keys at once`);
const unimported = toggled.filter(key => settings.storedValue(key).print(true) !== exported[key]);
check(unimported.length === 0, `Import missed ${unimported.length} values: ${unimported.slice(0, 6).join(' ')}`);
profileFile.delete(null);
target.destroy();
for (const each of [watcher, ...watchers])
    each.run_dispose();
window.close();
globalThis.print(`PASS modeCards: ${steps} cards and positions in the preferences, the largest change ${biggest} keys, the parts, and Reset and Import of ${toggled.length} values`);
