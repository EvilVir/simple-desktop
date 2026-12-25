// SPDX-License-Identifier: GPL-2.0-or-later
// A slider redraws when it turns insensitive or takes the focus, and the
// preferences window closed while another window has the focus leaves no
// slider that runs code while the garbage collector frees it: GTK changes
// the state of those widgets then, and the state_flags_changed vfunc of
// sliderRow.js:SliderArea logged "Attempting to run a JS callback during
// garbage collection" for each slider at the exit of the process (A15).
// tests/shell/prefs.sh fails on that line in the output.
import Gtk from 'gi://Gtk?version=4.0';
import {find, openPreferences, wait} from './prefsWindow.js';

const window = openPreferences();
await wait(1500);
// The first page that shows a slider.
const layout = window._preferencesLayout;
const shownSlider = () => find(window, widget => widget.constructor.name === 'SliderRow' && widget.get_mapped());
let row = shownSlider();
for (const page of new Set([...layout._rows.values()].map(entry => entry.page).filter(page => page instanceof Gtk.Widget))) {
    if (row)
        break;
    layout.showPage(page);
    await wait(300);
    row = shownSlider();
}
if (!row)
    throw new Error('No page shows a slider');
const area = find(row, widget => widget.constructor.name === 'SliderArea');
let drawn = 0;
const draw = row._draw.bind(row);
row._draw = (...args) => {
    drawn++;
    draw(...args);
};
const redraws = async (what, change) => {
    await wait(200);
    const before = drawn;
    change();
    await wait(300);
    if (drawn === before)
        throw new Error(`The slider did not redraw when ${what}`);
};
await redraws('it turned insensitive', () => row.set_sensitive(false));
await redraws('it turned sensitive again', () => row.set_sensitive(true));
await redraws('it took the focus', () => area.grab_focus());
row._draw = draw;
// Another window takes the focus; the preferences close behind it.
const other = new Gtk.Window({title: 'Other window'});
other.present();
await wait(1000);
if (window.is_active)
    throw new Error('The other window did not take the focus');
window.close();
await wait(500);
other.destroy();
print('Closed the preferences window behind another window');
