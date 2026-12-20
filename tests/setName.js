// SPDX-License-Identifier: GPL-2.0-or-later
import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk?version=4.0';
import {find, openPreferences, wait} from './prefsWindow.js';

const window = openPreferences();
const navigation = window._stylesNavigation;
window._preferencesLayout.showPage(navigation);
await wait(100);
find(navigation, widget => widget instanceof Gtk.Button && widget.label === 'New Set').emit('clicked');
await wait(100);

const entry = () => find(navigation.visible_page,
    widget => widget instanceof Adw.EntryRow && widget.title === 'Set Name');
const row = entry();
row.grab_focus();
let writes = 0;
const settings = window._settings;
const savedName = () => Object.values(JSON.parse(settings.get_string('style-library')).sets)[0].name;
const id = settings.connect('changed::style-library', () => writes++);
row.text = '';
const name = 'Łódź & <Blue>';
for (const letter of name)
    row.set_position(row.insert_text(letter, -1, row.get_position()));
if (row.text !== name || navigation.visible_page.title !== name || !window.get_focus()?.is_ancestor(row))
    throw new Error('Editing lost the name, title or keyboard focus');
if (writes)
    throw new Error(`Typing a set name triggered ${writes} immediate library updates`);
await wait(700);
if (writes !== 1 || savedName() !== name || row !== entry() || !window.get_focus()?.is_ancestor(row))
    throw new Error('Expected one saved rename after typing stopped');

row.text = 'Rock & Roll';
navigation.pop();
await wait(100);
const saved = find(navigation.visible_page,
    widget => widget instanceof Adw.ActionRow && widget.title === 'Rock & Roll');
if (!saved || saved.use_markup || savedName() !== 'Rock & Roll' ||
    !find(saved, widget => widget instanceof Gtk.Label && widget.get_text() === 'Rock & Roll'))
    throw new Error('Back did not preserve the literal set name');
saved.emit('activated');
await wait(100);
entry().text = 'Confirmed';
entry().emit('entry-activated');
if (savedName() !== 'Confirmed')
    throw new Error('Enter did not save the rename immediately');
entry().text = 'Final edit';
settings.disconnect(id);
window.close();
await wait(100);
if (savedName() !== 'Final edit')
    throw new Error('Closing preferences lost the last edit');
