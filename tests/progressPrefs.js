// SPDX-License-Identifier: GPL-2.0-or-later
// The rows of the Progress part of the app buttons in the style editor.
import Adw from 'gi://Adw';
import {find, findAll, openPreferences, wait} from './prefsWindow.js';

const {librarySet, parseLibrary} = await import('../src/shared/styles.js');

function check(condition, message) {
    if (!condition)
        throw new Error(message);
}

const window = openPreferences();
await wait(100);
const settings = window._settings;
const navigation = window._stylesNavigation;
window._preferencesLayout.showPage(navigation);
await wait(100);
const activate = title => find(navigation.visible_page,
    widget => widget instanceof Adw.ActionRow && !(widget instanceof Adw.ExpanderRow) && widget.title === title)
    .emit('activated');
activate('Midnight Glass');
await wait(100);
activate('Taskbar app, folder and Start menu buttons');
await wait(100);
find(navigation.visible_page, widget => widget instanceof Adw.ToggleGroup && widget.active_name === 'buttons')
    .active_name = 'progress';
await wait(100);
const page = navigation.visible_page;
const rowIn = (parent, title) => findAll(parent, widget => widget instanceof Adw.PreferencesRow &&
    widget.title === title)[0];
const options = () => librarySet(parseLibrary(settings.get_string('style-library')), 'builtin:midnight')
    .styles['appButtons-progress-normal'].options;

// Show Progress Bars holds the height of the bar on the taskbar and in the
// folder popup, its length and its vertical position.
const show = rowIn(page, 'Show Progress Bars');
check(show, 'The Progress part has Show Progress Bars');
// The switch row of the fold has the title of the fold too.
const titles = findAll(show, widget => widget instanceof Adw.PreferencesRow && widget.title !== show.title)
    .map(widget => widget.title);
const wanted = ['Height on the taskbar', 'Height in the folder popup', 'Length', 'Vertical position'];
check(JSON.stringify(titles) === JSON.stringify(wanted), `Show Progress Bars holds ${JSON.stringify(titles)}`);
const range = row => [row.get_adjustment().get_lower(), row.get_adjustment().get_upper()];
const length = rowIn(show, 'Length');
const offset = rowIn(show, 'Vertical position');
// Length: Default one step of 5 below 10 %, up to 100 %.
check(JSON.stringify(range(length)) === '[5,100]' && length.subtitle === 'Percentage of the icon width',
    `Length runs ${range(length)}: ${length.subtitle}`);
check(JSON.stringify(range(offset)) === '[-32,32]' && offset.subtitle === 'Negative values move the bar up',
    `Vertical position runs ${range(offset)}: ${offset.subtitle}`);
check(rowIn(show, 'Height on the taskbar').tooltip_text === 'Automatic scales the height with the icon size' &&
    rowIn(show, 'Height in the folder popup').subtitle === 'Default uses the height of the taskbar',
'The height rows say what their default does');

// The rows write the options of the Progress style.
length.set_value(50);
offset.set_value(-6);
await wait(800);
check(options()['progress-bar-length'] === 50 && options()['progress-bar-offset-y'] === -6,
    `The rows wrote ${JSON.stringify(options())}`);
length.set_value(5);
await wait(800);
check(options()['progress-bar-length'] === 0, `Default writes 0: ${JSON.stringify(options())}`);
window.destroy();
