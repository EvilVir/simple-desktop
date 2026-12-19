// SPDX-License-Identifier: GPL-2.0-or-later
// A window that Shell lists before it draws: it maps, then holds its first
// frame back until the file named by the first argument exists.
import Gdk from 'gi://Gdk?version=4.0';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk?version=4.0';
import System from 'system';

const [release] = System.programArgs;
GLib.set_prgname('simple-taskbar-test-01');
Gtk.init();
const loop = new GLib.MainLoop(null, false);
const window = new Gtk.Window({title: 'Undrawn window', default_width: 320, default_height: 200});
window.connect('close-request', () => {
    loop.quit();
    return false;
});
window.present();
Gdk.Display.get_default().flush();
while (!GLib.file_test(release, GLib.FileTest.EXISTS))
    GLib.usleep(50000);
loop.run();
