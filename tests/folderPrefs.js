// SPDX-License-Identifier: GPL-2.0-or-later
// The per-folder name rows of Preferences > Folders.
import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk?version=4.0';
import {find, findAll, openPreferences, wait} from './prefsWindow.js';

const {decodePinnedFolder, encodePinnedFolder} = await import('../src/shared/pinnedItemFormat.js');

function check(condition, message) {
    if (!condition)
        throw new Error(message);
}

const window = openPreferences();
await wait(100);
const settings = window._settings;
const FOLDERS_KEY = 'taskbar-app-folders';
settings.set_strv(FOLDERS_KEY, [
    encodePinnedFolder('first', 'First', ['org.gnome.Calculator.desktop', 'org.gnome.Settings.desktop']),
    encodePinnedFolder('second', 'Second', ['org.gnome.Weather.desktop', 'org.gnome.Maps.desktop'],
        {layout: 'list'}),
]);
await wait(100);
const folder = id => settings.get_strv(FOLDERS_KEY).map(decodePinnedFolder).find(entry => entry.id === id);
const rowIn = (parent, title) => findAll(parent, widget => widget instanceof Adw.PreferencesRow &&
    widget.title === title)[0];
const [firstRow] = findAll(window, widget => widget instanceof Adw.ExpanderRow && widget.title === 'First');
check(firstRow, 'The folder has its row under Folders');
const choose = (row, label) => {
    const dropDown = find(row, widget => widget instanceof Gtk.DropDown);
    const labels = [];
    for (let index = 0; index < dropDown.model.get_n_items(); index++)
        labels.push(dropDown.model.get_string(index));
    dropDown.selected = labels.indexOf(label);
};
const shown = row => {
    const dropDown = find(row, widget => widget instanceof Gtk.DropDown);
    return dropDown.model.get_string(dropDown.selected);
};

// The rows come after Popup layout, start at Default and write or clear the
// field of this folder only.
const titles = findAll(firstRow, widget => widget instanceof Adw.PreferencesRow).map(widget => widget.title);
check(titles.indexOf('Popup layout') >= 0 &&
    titles.indexOf('Show app names') === titles.indexOf('Popup layout') + 1 &&
    titles.indexOf('Show folder name') === titles.indexOf('Popup layout') + 2,
`The name rows follow Popup layout: ${titles.join(', ')}`);
const names = rowIn(firstRow, 'Show app names');
const title = rowIn(firstRow, 'Show folder name');
check(names.subtitle === 'Overrides the setting on the Appearance page' &&
    shown(names) === 'Default' && shown(title) === 'Default', 'The name rows start at Default');
choose(names, 'Off');
await wait(50);
check(folder('first').showAppNames === false && !('showFolderName' in folder('first')) &&
    !('showAppNames' in folder('second')), `Off stores false for this folder: ${JSON.stringify(folder('first'))}`);
choose(title, 'On');
await wait(50);
check(folder('first').showFolderName === true, 'On stores true');
choose(names, 'Default');
await wait(50);
check(!('showAppNames' in folder('first')) && folder('first').showFolderName === true,
    `Default clears the field: ${JSON.stringify(folder('first'))}`);
const second = findAll(window, widget => widget instanceof Adw.ExpanderRow && widget.title === 'Second')[0];
settings.set_strv(FOLDERS_KEY, settings.get_strv(FOLDERS_KEY).map(value => {
    const entry = decodePinnedFolder(value);
    const {id, name, apps, ...fields} = entry;
    return entry.id === 'second' ? encodePinnedFolder(id, name, apps, {...fields, showAppNames: false}) : value;
}));
await wait(50);
check(shown(rowIn(second, 'Show app names')) === 'Off' && folder('second').layout === 'list',
    'A field written elsewhere shows in its row, and the other fields stay');

window.destroy();
