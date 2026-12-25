// SPDX-License-Identifier: GPL-2.0-or-later
// Apply on another set right after a change of a setting: the Shell stores
// a change in the set in use only a moment after the last one, and a
// rebuild of the bar waits again (styleSetState.js:StyleSetCapture). Apply
// stores the change in the set in use first (stylesSetList.js:_applyShown),
// so the other set does not overwrite it. No Shell runs here, so nothing
// else stores it. The other set keeps its own value and gives it to the
// desktop.
import Adw from 'gi://Adw';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk?version=4.0';
import {find, openPreferences, wait} from './prefsWindow.js';

const window = openPreferences();
const settings = window._settings;
const {applySet, builtinSetRef, isCarriedKey, librarySet, parseLibrary} = await import('../src/shared/styles.js');
const library = () => parseLibrary(settings.get_string('style-library'));

const KEY = 'taskbar-show-minimized-windows';
if (!isCarriedKey(KEY))
    throw new Error(`${KEY} is not carried by a set`);
const kept = builtinSetRef('originalDark');
const other = builtinSetRef('originalLight');
applySet(settings, kept, librarySet(library(), kept));
await wait(100);
const otherValue = librarySet(library(), other).settings[KEY];
const changed = !settings.get_boolean(KEY);
settings.set_boolean(KEY, changed);
const changedText = settings.get_default_value(KEY).equal(new GLib.Variant('b', changed))
    ? undefined : `${changed}`;

const navigation = window._stylesNavigation;
window._preferencesLayout.showPage(navigation);
await wait(200);
const page = () => navigation.visible_page;
const row = find(page(), widget => widget instanceof Adw.ActionRow && !(widget instanceof Adw.ExpanderRow) &&
    widget.get_mapped() && widget.title === 'Original Light');
if (!row)
    throw new Error(`No row Original Light on ${page().title}`);
row.emit('activated');
await wait(200);
const apply = find(page(), widget => widget instanceof Gtk.Button && widget.label === 'Apply');
if (!apply?.sensitive)
    throw new Error(`${page().title}: no Apply button to press`);
apply.emit('clicked');
await wait(200);

const problems = [];
const keptValue = librarySet(library(), kept).settings[KEY];
if (keptValue !== changedText)
    problems.push(`Original Dark holds ${KEY} ${keptValue} (changed to ${changedText} before Apply)`);
if (librarySet(library(), other).settings[KEY] !== otherValue)
    problems.push(`Original Light holds ${KEY} ${librarySet(library(), other).settings[KEY]} (its own ${otherValue})`);
const shown = settings.get_value(KEY).print(true);
const otherShown = otherValue ?? settings.get_default_value(KEY).print(true);
if (shown !== otherShown)
    problems.push(`The desktop has ${KEY} ${shown} after Apply (Original Light holds ${otherShown})`);

window.close();
await wait(100);
if (problems.length)
    throw new Error(`${problems.length} problems:\n${problems.join('\n')}`);
globalThis.print(`PASS applyStoresChanges: Original Dark keeps ${KEY} ${changedText ?? 'default'}, Original Light gives ${otherShown}`);
