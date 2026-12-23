// SPDX-License-Identifier: GPL-2.0-or-later
// The Normalize icon sizes switches of the style editor: one after each Icon
// Size row of the taskbar buttons, the folder popup and the tray menu,
// writing an option of the style.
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
const options = style => librarySet(parseLibrary(settings.get_string('style-library')), 'builtin:darkAcrylic')
    .styles[style].options;

activate('Dark Acrylic');
await wait(100);
const places = [
    ['Taskbar app, folder and Start menu buttons', 'appButtons-buttons-normal', 'normalize-icon-sizes'],
    ['Folder popups', 'appPopups-popups-normal', 'app-folder-popup-normalize-icon-sizes'],
    ['Overflow and tray popups', 'trayPopups-popups-normal', 'tray-overflow-menu-normalize-icon-sizes'],
];
for (const [group, style, key] of places) {
    activate(group);
    await wait(100);
    const rows = findAll(navigation.visible_page, widget => widget instanceof Adw.PreferencesRow);
    const titles = rows.map(widget => widget.title);
    const switches = rows.filter(widget => widget.title === 'Normalize icon sizes');
    check(switches.length === 1, `${group} has ${switches.length} Normalize icon sizes rows`);
    const [row] = switches;
    // It follows the Icon Size row it belongs to.
    check(titles[titles.indexOf(row.title) - 1] === 'Icon Size',
        `${group}: Normalize icon sizes follows ${titles[titles.indexOf(row.title) - 1]}`);
    check(row instanceof Adw.SwitchRow &&
        row.subtitle === 'Draw icons with transparent margins larger, so each fills the icon size',
    `${group}: the row is a switch with its subtitle`);
    // Dark Acrylic has it on; the switch writes the option of the style.
    check(row.active && options(style)[key] === true, `${group}: Dark Acrylic does not normalize`);
    row.active = false;
    await wait(800);
    check(options(style)[key] === false, `${group}: off wrote ${JSON.stringify(options(style))}`);
    row.active = true;
    await wait(800);
    check(options(style)[key] === true, `${group}: on wrote ${JSON.stringify(options(style))}`);
    navigation.pop();
    await wait(100);
}
window.destroy();
