// SPDX-License-Identifier: GPL-2.0-or-later
// The preferences window of the preference tests, filled as the preferences
// service fills it, and the helpers that look into it.
import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gettext from 'gettext';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk?version=4.0';

Gio.resources_register(Gio.Resource.load(
    '/usr/share/gnome-shell/org.gnome.Shell.Extensions.src.gresource'));
const {ExtensionPreferences} = await import('resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js');
const {default: Preferences} = await import('../prefs.js');

// The first widget, depth first, that matches, or null.
export function find(widget, matches) {
    if (matches(widget))
        return widget;

    for (let child = widget.get_first_child(); child; child = child.get_next_sibling()) {
        const match = find(child, matches);
        if (match)
            return match;
    }
    return null;
}

// Every widget that matches, depth first.
export function findAll(widget, matches, found = []) {
    if (matches(widget))
        found.push(widget);
    for (let child = widget.get_first_child(); child; child = child.get_next_sibling())
        findAll(child, matches, found);
    return found;
}

export function wait(ms) {
    return new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
}

// A new preferences window of the extension in the current directory,
// filled and shown, with animations off; localeDir gives the compiled
// catalogues of its translations.
export function openPreferences({localeDir = null} = {}) {
    Adw.init();
    Gtk.Settings.get_default().gtk_enable_animations = false;
    const path = GLib.get_current_dir();
    const dir = Gio.File.new_for_path(path);
    const [, data] = dir.get_child('metadata.json').load_contents(null);
    const prefs = new Preferences({...JSON.parse(new TextDecoder().decode(data)), dir, path});
    prefs.initTranslations();
    if (localeDir)
        Gettext.bindtextdomain(prefs.metadata['gettext-domain'], localeDir);
    // Supply the extension lookup normally provided by the preferences service.
    ExtensionPreferences.lookupByURL = () => prefs;
    const window = new Adw.PreferencesWindow();
    prefs.fillPreferencesWindow(window);
    window.present();
    return window;
}
