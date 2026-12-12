// SPDX-License-Identifier: GPL-2.0-or-later
import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk?version=4.0';

Gio.resources_register(Gio.Resource.load(
    '/usr/share/gnome-shell/org.gnome.Shell.Extensions.src.gresource'));
const {ExtensionPreferences} = await import('resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js');
const {default: Preferences} = await import('../prefs.js');

function find(widget, matches) {
    if (matches(widget))
        return widget;

    for (let child = widget.get_first_child(); child; child = child.get_next_sibling()) {
        const match = find(child, matches);
        if (match)
            return match;
    }
    return null;
}

function wait(ms) {
    return new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
}

Adw.init();
Gtk.Settings.get_default().gtk_enable_animations = false;
const path = GLib.get_current_dir();
const dir = Gio.File.new_for_path(path);
const [, data] = dir.get_child('metadata.json').load_contents(null);
const prefs = new Preferences({...JSON.parse(new TextDecoder().decode(data)), dir, path});
prefs.initTranslations();
// Supply the extension lookup normally provided by the preferences service.
ExtensionPreferences.lookupByURL = () => prefs;
const window = new Adw.PreferencesWindow();
prefs.fillPreferencesWindow(window);
window.present();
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
