// SPDX-License-Identifier: GPL-2.0-or-later
// Fix list F24: the Transparency rows show what is drawn. The Original sets
// keep the stock alpha in their colours (0.851 on the folder popup of
// Original Dark, 0.8197 on the tray popup of Original Light) with a
// Transparency of 0; the row shows the two together, opening a page writes
// nothing, and one step of the row draws one step.
import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gtk from 'gi://Gtk?version=4.0';
import {find, openPreferences, wait} from './prefsWindow.js';

const {isBuiltinSetChanged, librarySet, parseLibrary, putSet, serializeLibrary} =
    await import('../src/shared/styles.js');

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
const library = () => parseLibrary(settings.get_string('style-library'));
const alpha = text => {
    const color = new Gdk.RGBA();
    return color.parse(text) ? color.alpha : 1;
};
// The alpha the background of a style draws at, the more opaque end.
const drawnAlpha = background => Math.max(alpha(background.color),
    background.gradient.enabled ? alpha(background.gradient.color) : 0) * (1 - background.transparency / 100);

for (const [setTitle, setId, groupTitle, styleId, stock] of [
    ['Original Dark', 'originalDark', 'Folder popups', 'appPopups-popups-normal', 0.851],
    ['Original Light', 'originalLight', 'Overflow and tray popups', 'trayPopups-popups-normal', 0.8197],
]) {
    const ref = `builtin:${setId}`;
    const before = settings.get_string('style-library');
    activate(setTitle);
    await wait(100);
    activate(groupTitle);
    await wait(800);
    check(settings.get_string('style-library') === before && !isBuiltinSetChanged(library(), ref),
        `Opening the ${groupTitle} of ${setTitle} wrote the set`);
    const row = find(navigation.visible_page, widget => widget.title === 'Transparency' && 'get_adjustment' in widget);
    const background = () => librarySet(library(), ref).styles[styleId].background;
    const shown = row.get_value();
    check(Math.abs(drawnAlpha(background()) - stock) < 0.001 && shown === Math.round(100 - stock * 100),
        `${setTitle} draws ${drawnAlpha(background())} and shows a Transparency of ${shown}`);
    row.set_value(shown + 1);
    await wait(800);
    const moved = background();
    check(Math.abs(drawnAlpha(moved) - (1 - (shown + 1) / 100)) < 0.001 && alpha(moved.color) === 1 &&
        moved.transparency === shown + 1,
    `One step of the row drew ${drawnAlpha(moved)}: ${JSON.stringify(moved)}`);
    navigation.pop();
    await wait(100);
    navigation.pop();
    await wait(100);
}

// A colour of alpha 0 draws nothing at any transparency: moving the row
// from 100 makes it draw at the value shown, and an opacity picked in the
// colour dialog is taken as it is. A gradient end of alpha 0 beside one that
// is not keeps its ratio (0).
const zeroRef = 'builtin:originalDark';
const zeroId = 'appPopups-popups-normal';
const openZero = async background => {
    const set = librarySet(library(), zeroRef);
    const style = JSON.parse(JSON.stringify(set.styles[zeroId]));
    Object.assign(style.background, background);
    style.background.gradient = {...style.background.gradient, ...background.gradient};
    settings.set_string('style-library', serializeLibrary(putSet(library(), zeroRef,
        {...set, styles: {...set.styles, [zeroId]: style}})));
    await wait(100);
    activate('Original Dark');
    await wait(100);
    activate('Folder popups');
    await wait(800);
    return find(navigation.visible_page, widget => widget.title === 'Transparency' && 'get_adjustment' in widget);
};
const closeZero = async () => {
    navigation.pop();
    await wait(100);
    navigation.pop();
    await wait(100);
};
const zeroBackground = () => librarySet(library(), zeroRef).styles[zeroId].background;
const hidden = {source: 'custom', color: 'rgba(10,20,30,0)', transparency: 0, gradient: {enabled: false}};
{
    const row = await openZero(hidden);
    check(row.get_value() === 100, `A colour of alpha 0 shows a Transparency of ${row.get_value()}`);
    row.set_value(40);
    await wait(800);
    const moved = zeroBackground();
    check(alpha(moved.color) === 1 && moved.transparency === 40 && Math.abs(drawnAlpha(moved) - 0.6) < 0.001,
        `Moving the row of a colour of alpha 0 to 40 drew ${drawnAlpha(moved)}: ${JSON.stringify(moved)}`);
    await closeZero();
}
{
    await openZero(hidden);
    const colorRow = find(navigation.visible_page, widget => widget instanceof Adw.ComboRow &&
        widget.title === 'Background Color');
    const button = find(colorRow, widget => widget instanceof Gtk.ColorDialogButton);
    const picked = new Gdk.RGBA();
    picked.parse('rgba(200,100,50,0.5)');
    button.rgba = picked;
    await wait(800);
    const stored = zeroBackground();
    check(Math.abs(alpha(stored.color) - 0.5) < 0.01,
        `Picking an opacity of 0.5 over a colour of alpha 0 stored ${stored.color}`);
    await closeZero();
}
{
    const row = await openZero({...hidden, gradient: {enabled: true, source: 'custom', color: 'rgba(40,50,60,0.5)'}});
    check(row.get_value() === 50, `A gradient of alpha 0 and 0.5 shows a Transparency of ${row.get_value()}`);
    row.set_value(20);
    await wait(800);
    const moved = zeroBackground();
    check(alpha(moved.color) === 0 && alpha(moved.gradient.color) === 1 && moved.transparency === 20,
        `Moving the row of a gradient of alpha 0 and 0.5 stored ${JSON.stringify(moved)}`);
    await closeZero();
}
window.destroy();
