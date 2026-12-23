// SPDX-License-Identifier: GPL-2.0-or-later
// The per-folder name and icon position rows of Preferences > Folders, and
// the Icon position row of the folder icon style.
import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk?version=4.0';
import {find, findAll, openPreferences, wait} from './prefsWindow.js';

const {decodePinnedFolder, encodePinnedFolder} = await import('../src/shared/pinnedItemFormat.js');
const {librarySet, parseLibrary} = await import('../src/shared/styles.js');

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


// The icon position of a folder shows only while its arrangement shows a
// single icon, steps over 0, and follows the style until it has its own.
const position = rowIn(firstRow, 'Icon position');
const restore = find(position, widget => widget instanceof Gtk.Button && widget.icon_name === 'edit-undo-symbolic');
const automatic = rowIn(firstRow, 'Automatic icon');
check(position instanceof Adw.SpinRow && !position.visible && restore,
    'The position row is a spin row, hidden while the folder shows the grid');
check(titles.indexOf('Icon position') === titles.indexOf('Custom Icon') + 1,
    `Icon position follows the custom icon row: ${titles.join(', ')}`);
choose(automatic, 'Single icon');
await wait(50);
check(position.visible && position.value === 1 && !restore.visible &&
    position.subtitle.startsWith('Follows the Folder icons style') && !('iconPosition' in folder('first')),
`Single icon shows the position of the style: ${position.value}, ${position.subtitle}`);
position.value = 0;
await wait(50);
check(position.value === -1 && folder('first').iconPosition === -1 && restore.visible &&
    position.subtitle.startsWith('Overrides the Folder icons style'),
`Down from 1 steps over 0 to -1: ${position.value}, ${JSON.stringify(folder('first'))}`);
position.value = 0;
await wait(50);
check(position.value === 1 && folder('first').iconPosition === 1, `Up from -1 steps over 0 to 1: ${position.value}`);
position.value = 5;
await wait(50);
position.value = 0;
await wait(50);
check(position.value === 1 && folder('first').iconPosition === 1, `A typed 0 counts as 1: ${position.value}`);
position.value = 3;
await wait(50);
settings.set_int('app-folder-icon-position', -2);
await wait(50);
check(position.value === 3 && folder('first').iconPosition === 3 && !('iconPosition' in folder('second')),
    'The own position stays when the style changes, on this folder only');
restore.emit('clicked');
await wait(50);
check(!('iconPosition' in folder('first')) && position.value === -2 && !restore.visible &&
    folder('first').style === 'first', `Restore follows the style again: ${JSON.stringify(folder('first'))}`);
choose(automatic, 'Grid');
await wait(50);
check(!position.visible, 'The row hides for an arrangement of several icons');
settings.set_string('app-folder-icon-style', 'lead');
choose(automatic, 'Default');
await wait(50);
check(position.visible, 'The row shows while the style picks Single icon with counter');
settings.set_strv(FOLDERS_KEY, settings.get_strv(FOLDERS_KEY).map(value => {
    const {id, name, apps, ...fields} = decodePinnedFolder(value);
    return id === 'first' ? encodePinnedFolder(id, name, apps, {...fields, iconPosition: 0}) : value;
}));
await wait(50);
check(position.value === 1 && restore.visible, `A stored 0 shows as 1: ${position.value}`);
settings.reset('app-folder-icon-style');
settings.reset('app-folder-icon-position');

// The style editor: Icon position follows Arrangement, shows for the
// single-icon arrangements and writes the option of the folder icon style.
const navigation = window._stylesNavigation;
window._preferencesLayout.showPage(navigation);
await wait(100);
const activate = label => find(navigation.visible_page,
    widget => widget instanceof Adw.ActionRow && !(widget instanceof Adw.ExpanderRow) && widget.title === label)
    .emit('activated');
const options = () => librarySet(parseLibrary(settings.get_string('style-library')), 'builtin:darkAcrylic')
    .styles['appButtons-folderIcons-normal'].options;
activate('Dark Acrylic');
await wait(100);
activate('Taskbar app, folder and Start menu buttons');
await wait(100);
find(navigation.visible_page, widget => widget instanceof Adw.ToggleGroup && widget.active_name === 'buttons')
    .active_name = 'folderIcons';
await wait(100);
const editorRows = findAll(navigation.visible_page, widget => widget instanceof Adw.PreferencesRow);
const editorTitles = editorRows.map(widget => widget.title);
const arrangement = editorRows.find(widget => widget.title === 'Arrangement' && widget instanceof Adw.ComboRow);
const editorPosition = editorRows.find(widget => widget.title === 'Icon position');
check(arrangement && editorPosition instanceof Adw.SpinRow &&
    editorRows[editorRows.indexOf(editorPosition) - 1] === arrangement &&
    editorPosition.subtitle === 'Which app the icon shows: 1 is the first, 2 the second, -1 the last',
`The editor has Icon position under Arrangement: ${editorTitles.join(', ')}`);
check(!editorPosition.visible, 'Icon position hides for the fan of Dark Acrylic');
const labels = [];
for (let index = 0; index < arrangement.model.get_n_items(); index++)
    labels.push(arrangement.model.get_string(index));
check(labels.includes('Single icon') && labels.includes('Single icon with counter') &&
    !labels.includes('First Icon'), `The arrangements are named ${labels.join(', ')}`);
arrangement.selected = labels.indexOf('Single icon with counter');
await wait(800);
check(editorPosition.visible && editorPosition.value === 1 && options()['app-folder-icon-style'] === 'lead',
    `Icon position shows for Single icon with counter: ${editorPosition.value}`);
editorPosition.value = 0;
await wait(800);
check(editorPosition.value === -1 && options()['app-folder-icon-position'] === -1,
    `The editor steps over 0 and writes -1: ${JSON.stringify(options())}`);
editorPosition.value = 2;
await wait(800);
check(options()['app-folder-icon-position'] === 2, `The editor writes 2: ${JSON.stringify(options())}`);

window.destroy();
