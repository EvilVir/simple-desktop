// SPDX-License-Identifier: GPL-2.0-or-later
// The timing sliders of Window Attention.
import Adw from 'gi://Adw';
import {findAll, openPreferences, wait} from './prefsWindow.js';

function check(condition, message) {
    if (!condition)
        throw new Error(message);
}

const window = openPreferences();
await wait(100);
const settings = window._settings;
const rowIn = (parent, title) => findAll(parent, widget => widget instanceof Adw.PreferencesRow &&
    widget.title === title)[0];

// Repeat runs 1 to 50, then Until focused at the right end (stored as 0).
const attention = findAll(window, widget => widget instanceof Adw.ExpanderRow &&
    widget.title === 'Window Attention')[0];
const repeat = rowIn(attention, 'Repeat');
const interval = rowIn(attention, 'Interval Between Repeats');
const label = row => row._valueLabel.label;
repeat.set_value(50);
await wait(50);
check(settings.get_int('window-attention-repeat-count') === 50 && label(repeat) === '50', 'Repeat reaches 50');
repeat.set_value(repeat.get_adjustment().get_upper());
await wait(50);
check(settings.get_int('window-attention-repeat-count') === 0 && label(repeat) === '∞ (until focused)',
    `The right end repeats until focused: ${settings.get_int('window-attention-repeat-count')} ${label(repeat)}`);
settings.set_int('window-attention-repeat-count', 7);
await wait(50);
check(repeat.get_value() === 7, 'A stored count moves the slider');
settings.set_int('window-attention-repeat-count', 0);
await wait(50);
check(repeat.get_value() === 51 && repeat.get_adjustment().get_lower() === 1,
    `A stored 0 sits at the right end: ${repeat.get_value()}`);
interval.set_value(0);
await wait(50);
check(settings.get_int('window-attention-repeat-interval') === 0 && interval.get_adjustment().get_lower() === 0,
    'The interval can be 0');
window.destroy();
