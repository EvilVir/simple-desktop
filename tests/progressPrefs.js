// SPDX-License-Identifier: GPL-2.0-or-later
// The rows of the Progress part of the app buttons in the style editor.
import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gtk from 'gi://Gtk?version=4.0';
import {find, findAll, openPreferences, wait} from './prefsWindow.js';

const {groupStyleFields} = await import('../src/shared/styleGroups.js');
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
activate('Dark Acrylic');
await wait(100);
activate('Taskbar app, folder and Start menu buttons');
await wait(100);
find(navigation.visible_page, widget => widget instanceof Adw.ToggleGroup && widget.active_name === 'buttons')
    .active_name = 'progress';
await wait(100);
const page = navigation.visible_page;
const rowIn = (parent, title) => findAll(parent, widget => widget instanceof Adw.PreferencesRow &&
    widget.title === title)[0];
const options = () => librarySet(parseLibrary(settings.get_string('style-library')), 'builtin:darkAcrylic')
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

// The part has no Look: the track and fill colors are its options.
const fields = [...groupStyleFields('appButtons-progress-normal')];
check(JSON.stringify(fields) === '["options"]', `The Progress style draws ${JSON.stringify(fields)}`);
check(!findAll(page, widget => widget instanceof Adw.PreferencesGroup && widget.title === 'Look').length &&
    !rowIn(page, 'Background') && !rowIn(page, 'Effects'), 'The Progress part shows a Look');

// The four pages are fold-out sections alike, though Progress bars and
// Track hold one option each.
const sections = ['Progress bars', 'Track', 'Border', 'Fill'];
const sectionRows = findAll(page, widget => widget instanceof Adw.ExpanderRow && !widget._enableSwitch &&
    sections.includes(widget.title));
const order = sectionRows.map(widget => widget.title);
check(JSON.stringify(order) === JSON.stringify(sections), `The sections are ${JSON.stringify(order)}`);
// The rows inside a section, without the color row of a color switch.
const titlesIn = row => [...new Set(findAll(row, widget => widget instanceof Adw.PreferencesRow &&
    widget.title !== row.title && widget.title !== 'Color').map(widget => widget.title))];
const [bars, track, border] = sectionRows;
check(rowIn(bars, 'Show Progress Bars') && JSON.stringify(titlesIn(track)) === '["Track color","Color transparency"]',
    `Progress bars and Track hold ${titlesIn(bars)} and ${titlesIn(track)}`);
const fill = rowIn(page, 'Fill');
const borderRows = ['Track border color', 'Track border width', 'Track border transparency', 'Corner radius'];
// A color without a transparency of its own in the settings has the slider of
// its alpha right below it (once in the list: the fill has one too).
const fillRows = ['Fill color', 'Color transparency', 'Gradient', 'Second color', 'Mid point', 'Fill border color', 'Fill border width',
    'Fill border transparency'];
check(JSON.stringify(titlesIn(border)) === JSON.stringify(borderRows), `Border holds ${titlesIn(border)}`);
check(JSON.stringify(titlesIn(fill)) === JSON.stringify(fillRows), `Fill holds ${titlesIn(fill)}`);

// Fill color is the colour of each icon, that of its running indicators
// (the stored default; fix list F9: this choice was named Icon Dominant) or
// a color of its own.
const fillColor = rowIn(fill, 'Fill color');
const choices = [0, 1, 2, 3].map(index => fillColor.model.get_string(index));
check(JSON.stringify(choices) === '["Icon Dominant","Running indicators","Custom","None"]' && fillColor.selected === 1,
    `Fill color offers ${choices}, shows ${fillColor.selected}`);
const button = row => find(row, widget => widget instanceof Gtk.ColorDialogButton);
const rgba = text => {
    const color = new Gdk.RGBA();
    color.parse(text);
    return color;
};
check(!button(fillColor).visible, 'Running indicators shows no color');
// The fill takes the indicators' colour only while their style sets one
// (audit item N10), which the row says while that choice is on.
check(fillColor.subtitle === 'Background of the Indicators, or blue while it is off',
    `Running indicators says "${fillColor.subtitle}"`);
fillColor.selected = 0;
await wait(800);
check(fillColor.subtitle === '', `Icon Dominant says "${fillColor.subtitle}"`);
check(!button(fillColor).visible && options()['progress-bar-fill-icon-color'] === true &&
    options()['progress-bar-follow-indicator-colors'] === false,
    `Icon Dominant wrote ${options()['progress-bar-fill-icon-color']} ${options()['progress-bar-follow-indicator-colors']}`);
fillColor.selected = 2;
button(fillColor).rgba = rgba('rgb(255,0,0)');
const gradient = rowIn(fill, 'Gradient');
gradient.enable_expansion = true;
button(rowIn(fill, 'Second color')).rgba = rgba('rgb(0,0,255)');
const midpoint = rowIn(fill, 'Mid point');
check(JSON.stringify(range(midpoint)) === '[1,99]', `Mid point runs ${range(midpoint)}`);
midpoint.set_value(25);
await wait(800);
const fillOptions = Object.fromEntries(['follow-indicator-colors', 'fill-icon-color', 'color', 'gradient-enabled',
    'gradient-color', 'gradient-midpoint'].map(name => [name, options()[`progress-bar-${name}`]]));
check(button(fillColor).visible && JSON.stringify(fillOptions) === JSON.stringify({
    'follow-indicator-colors': false, 'fill-icon-color': false, 'color': 'rgb(255,0,0)', 'gradient-enabled': true,
    'gradient-color': 'rgb(0,0,255)', 'gradient-midpoint': 25,
}), `The Fill rows wrote ${JSON.stringify(fillOptions)}`);
// A picked alpha goes to the slider of the color: the alpha of the fill, the
// Track border transparency of the track border.
const sliderIn = (parent, title) => findAll(parent, widget => widget.title === title && 'get_adjustment' in widget)[0];
button(fillColor).rgba = rgba('rgba(255,0,0,0.4)');
const trackBorder = rowIn(border, 'Track border color');
trackBorder.enable_expansion = true;
button(trackBorder).rgba = rgba('rgba(0,255,0,0.3)');
await wait(800);
check(options()['progress-bar-color'] === 'rgba(255,0,0,0.4)' && sliderIn(fill, 'Color transparency').get_value() === 60 &&
    options()['progress-bar-track-border-color'] === 'rgb(0,255,0)' &&
    options()['progress-bar-track-border-transparency'] === 70 &&
    sliderIn(border, 'Track border transparency').get_value() === 70,
`The picked alphas wrote ${JSON.stringify(options())}`);
sliderIn(fill, 'Color transparency').set_value(0);
await wait(800);
check(options()['progress-bar-color'] === 'rgb(255,0,0)', `No transparency wrote ${options()['progress-bar-color']}`);
// None is a color that paints nothing; Custom brings the last one back.
fillColor.selected = 3;
await wait(400);
check(options()['progress-bar-color'] === 'rgba(0,0,0,0)' && !button(fillColor).visible,
    `None wrote ${options()['progress-bar-color']}`);
fillColor.selected = 2;
await wait(400);
check(options()['progress-bar-color'] === 'rgb(255,0,0)', `Custom after None wrote ${options()['progress-bar-color']}`);
window.destroy();
