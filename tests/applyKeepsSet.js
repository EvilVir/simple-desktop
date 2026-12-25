// SPDX-License-Identifier: GPL-2.0-or-later
// The set the preferences make the one in use stays in use when the window
// closes and when the preferences open again, in the real window (N44: a
// preview left over from an Apply that never happened put Dark Acrylic back
// at the next opening; the cause, a store of half a change, needs the Shell
// and is tests/captureWaitsForChange.js). A mode card chosen
// while a preview shows ends in the set in use, and so do Duplicate, Delete
// and Restore Original of the set in use. Runs on the GSettings backend it
// is given (the gate gives memory; it passes on dconf too).
import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk?version=4.0';
import {find, openPreferences, wait} from './prefsWindow.js';

const presented = [];
const present = Adw.AlertDialog.prototype.present;
Adw.AlertDialog.prototype.present = function (...args) {
    presented.push(this);
    return present.apply(this, args);
};

const {addSet, applySet, builtinSetRef, librarySet, listSets, normalizeSet, parseAssignments, parseLibrary,
    putSet, serializeLibrary, setAssignments} = await import('../src/shared/styles.js');

let window = null;
let settings = null;
const library = () => parseLibrary(settings.get_string('style-library'));
const sorted = object => JSON.stringify(Object.keys(object).sort().map(key => [key, object[key]]));
// The stored styles as the desktop reads them (a reference to no style of
// the library draws nothing).
const stored = () => parseAssignments(library(), settings.get_value('style-assignments').deepUnpack());
// The set whose styles the stored assignments are, or what they are.
const storedSet = () => {
    const assignments = sorted(stored());
    const entry = listSets(library()).find(({ref, set}) =>
        sorted(parseAssignments(library(), setAssignments(ref, set))) === assignments);
    return entry?.ref ?? (Object.keys(stored()).length ? `other styles ${assignments.slice(0, 120)}` : 'no styles');
};

async function open() {
    window = openPreferences();
    settings = window._settings;
    window._preferencesLayout.showPage(window._stylesNavigation);
    await wait(200);
}
async function close() {
    window.close();
    await wait(200);
}
const navigation = () => window._stylesNavigation;
const page = () => navigation().visible_page;
async function activate(title) {
    const row = find(page(), widget => widget instanceof Adw.ActionRow && !(widget instanceof Adw.ExpanderRow) &&
        widget.get_mapped() && widget.title === title);
    if (!row)
        throw new Error(`No row ${title} on ${page().title}`);
    row.emit('activated');
    await wait(200);
}
async function back() {
    navigation().pop();
    await wait(200);
}
async function answer(response) {
    const dialog = presented.at(-1);
    dialog.emit('response', response);
    dialog.force_close();
    await wait(200);
}
async function press(label, response = null) {
    const count = presented.length;
    const button = find(page(), widget => widget instanceof Gtk.Button && widget.get_mapped() &&
        (widget.label === label || widget.tooltip_text === label));
    if (!button?.sensitive)
        throw new Error(`${page().title}: no ${label} button to press`);
    button.emit('clicked');
    await wait(200);
    if (response) {
        if (presented.length === count)
            throw new Error(`${page().title}: ${label} asked nothing`);
        await answer(response);
    }
}
async function card(label) {
    const toggle = find(window, widget => widget instanceof Gtk.ToggleButton &&
        widget.has_css_class('simple-taskbar-thumbnail') &&
        find(widget, child => child instanceof Gtk.Label && child.label === label) !== null);
    if (!toggle)
        throw new Error(`No card ${label}`);
    toggle.active = true;
    await wait(300);
}

const DARK = builtinSetRef('darkAcrylic');
const LIGHT = builtinSetRef('lightAcrylic');
// Each case starts on the taskbar with Dark Acrylic as it ships, in use.
async function start() {
    await open();
    await card('Taskbar');
    settings.reset('style-preview');
    settings.set_string('style-library', serializeLibrary(parseLibrary('')));
    applySet(settings, DARK, librarySet(library(), DARK));
    await wait(200);
}

const problems = [];
async function check(name, steps, expected) {
    await start();
    try {
        await steps();
    } catch (error) {
        problems.push(`${name}: ${error.message}`);
    }
    await close();
    const after = [storedSet(), settings.get_string('style-preview')];
    await open();
    const reopened = storedSet();
    await close();
    const want = typeof expected === 'function' ? expected() : expected;
    if (after[0] !== want || after[1] || reopened !== want) {
        problems.push(`${name}: after the close ${after[0]}${after[1] ? ` with the preview ${after[1].slice(0, 80)}` : ''}, ` +
            `opened again ${reopened}; expected ${want}`);
    }
}

await check('Apply, close', async () => {
    await activate('Light Acrylic');
    await press('Apply');
}, LIGHT);
await check('Apply, back to the list, close', async () => {
    await activate('Light Acrylic');
    await press('Apply');
    await back();
}, LIGHT);
await check('Apply, a mode card, close', async () => {
    await activate('Light Acrylic');
    await press('Apply');
    await card('Dock');
    await card('Taskbar');
}, LIGHT);
await check('Apply on a changed built-in set, Save as new set, close', async () => {
    const set = librarySet(library(), LIGHT);
    const bar = set.styles['taskbar-bar-normal'];
    settings.set_string('style-library', serializeLibrary(putSet(library(), LIGHT, {...set,
        styles: {...set.styles, 'taskbar-bar-normal': {...bar, background: {...bar.background, transparency: 40}}}})));
    await wait(200);
    await activate('Light Acrylic');
    await press('Apply', 'save');
}, LIGHT);
await check('a mode card while Light Acrylic is previewed, close', async () => {
    await activate('Light Acrylic');
    await card('Dock');
    await card('Taskbar');
}, DARK);
await check('Duplicate of the set in use, close', async () => {
    await activate('Dark Acrylic');
    await press('Duplicate');
}, DARK);
await check('Restore Original of the set in use, close', async () => {
    const set = librarySet(library(), DARK);
    const bar = set.styles['taskbar-bar-normal'];
    settings.set_string('style-library', serializeLibrary(putSet(library(), DARK, {...set,
        styles: {...set.styles, 'taskbar-bar-normal': {...bar, background: {...bar.background, transparency: 40}}}})));
    await wait(200);
    await activate('Dark Acrylic');
    await press('Restore Original', 'confirm');
}, DARK);
let mine = null;
await check('Delete of the set in use, close', async () => {
    const added = addSet(library(), normalizeSet({...librarySet(library(), LIGHT), name: 'Mine'}));
    mine = added.ref;
    settings.set_string('style-library', serializeLibrary(added.library));
    applySet(settings, mine, librarySet(library(), mine));
    await wait(200);
    await activate('Mine');
    await press('Delete', 'confirm');
}, 'no styles');

if (problems.length)
    throw new Error(`${problems.length} problems:\n${problems.join('\n')}`);
print('PASS applyKeepsSet: Apply, back, a mode card, Save as new set, Duplicate, Delete and Restore Original ' +
    'keep the set in use after the close and the next opening');
