// SPDX-License-Identifier: GPL-2.0-or-later
import Gio from 'gi://Gio';

imports.gi.versions.Gtk = '4.0';
imports.gi.versions.Gdk = '4.0';
Gio.resources_register(Gio.Resource.load(
    '/usr/share/gnome-shell/org.gnome.Shell.Extensions.src.gresource'));
const {sampleIconColor} = await import('../src/prefs/previewIcons.js');
let draws = 0;
const image = {
    size: 32,
    node: {
        draw(cr) {
            draws++;
            cr.setSourceRGB(1, 0, 0);
            cr.paint();
        },
    },
};
const first = sampleIconColor(image);
if (!first || sampleIconColor(image) !== first || draws !== 1)
    throw new Error(`Sampled an unchanged icon ${draws} times`);
sampleIconColor({...image});
if (draws !== 2)
    throw new Error('Replacement image reused stale colour');
