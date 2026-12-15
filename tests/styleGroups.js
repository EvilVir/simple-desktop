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
const settings = window._settings;
const {applySet, librarySet, parseLibrary} = await import('../src/shared/styles.js');
const library = () => parseLibrary(settings.get_string('style-library'));
applySet(settings, 'builtin:midnight', librarySet(library(), 'builtin:midnight'));
const assigned = () => settings.get_value('style-assignments').deepUnpack();
if (assigned().iconPressedIdle)
    throw new Error('Midnight Glass should leave pressed app buttons alone');

// Edit a state the set in use has no style for yet.
const navigation = window._stylesNavigation;
window._preferencesLayout.showPage(navigation);
await wait(100);
const activate = title => find(navigation.visible_page,
    widget => widget instanceof Adw.ActionRow && widget.title === title).emit('activated');
activate('Midnight Glass');
await wait(100);
activate('Taskbar app, folder and Start menu buttons');
await wait(100);
find(navigation.visible_page, widget => widget instanceof Adw.ToggleGroup && widget.active_name === 'normal')
    .active_name = 'pressed';
await wait(100);
const color = find(navigation.visible_page,
    widget => widget instanceof Adw.ComboRow && widget.title === 'Background Color');
color.selected = 1;
await wait(400);
const pressed = 'builtin:midnight/appButtons-buttons-pressed';
if (assigned().iconPressedIdle !== pressed || assigned().highlightPressed !== pressed)
    throw new Error(`The edit did not reach the desktop: ${JSON.stringify(assigned())}`);
if (library().builtinSets.midnight?.styles['appButtons-buttons-pressed']?.background.source !== 'custom')
    throw new Error('The edit was not saved in the set');

// Back at the default look, the state stops styling its places.
find(navigation.visible_page, widget => widget instanceof Adw.ButtonRow &&
    widget.title === 'Reset to Defaults').emit('activated');
await wait(100);
if (assigned().iconPressedIdle || library().builtinSets.midnight)
    throw new Error('Reset to Defaults did not give the state its default look back');
window.close();
