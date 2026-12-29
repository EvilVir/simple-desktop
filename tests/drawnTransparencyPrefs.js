// SPDX-License-Identifier: GPL-2.0-or-later
// A colour button shows and stores exactly the colour picked, with its alpha,
// and the Transparency row the transparency of the style alone. The Original
// sets keep the stock alpha in their colours (0.851 on the folder popup of
// Original Dark, 0.8197 on the tray popup of Original Light). Accent takes a
// Color transparency instead, and None neither. Opening a page writes nothing.
import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gtk from 'gi://Gtk?version=4.0';
import {find, openPreferences, wait} from './prefsWindow.js';

const {isBuiltinSetChanged, librarySet, parseLibrary} =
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

// Each page is opened on a set as it ships.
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
    const page = navigation.visible_page;
    const row = title => find(page, widget => widget.title === title && 'get_adjustment' in widget);
    const list = find(page, widget => widget instanceof Adw.ComboRow && widget.title === 'Background Color');
    const button = find(list, widget => widget instanceof Gtk.ColorDialogButton);
    const background = () => librarySet(library(), ref).styles[styleId].background;
    const near = (a, b) => Math.abs(a - b) < 0.001;
    check(near(button.rgba.alpha, stock) && row('Transparency').get_value() === 0,
        `${setTitle} shows ${button.rgba.to_string()} and a Transparency of ${row('Transparency').get_value()}`);

    // Picking 50 % is 50 %, however often, and leaves the Transparency.
    for (const color of ['rgba(200,100,50,0.5)', 'rgba(200,100,51,0.5)']) {
        const picked = new Gdk.RGBA();
        picked.parse(color);
        button.rgba = picked;
        await wait(400);
        check(near(alpha(background().color), 0.5) && button.rgba.equal(picked) && background().transparency === 0,
            `Picking ${color} stored ${JSON.stringify(background())} and shows ${button.rgba.to_string()}`);
    }
    row('Transparency').set_value(40);
    await wait(400);
    check(near(alpha(background().color), 0.5) && background().transparency === 40,
        `A Transparency of 40 stored ${JSON.stringify(background())}`);

    // Accent has no dialog but a slider of its own; None has neither.
    const choose = async label => {
        const {model} = list;
        list.selected = Array.from({length: model.get_n_items()}, (_, index) => model.get_string(index)).indexOf(label);
        await wait(400);
    };
    check(!row('Color transparency').visible, 'A Custom color has a Color transparency row');
    await choose('Accent');
    check(row('Color transparency').visible && !button.visible, 'Accent has no Color transparency row');
    row('Color transparency').set_value(30);
    await wait(400);
    check(background().source === 'accent' && background().colorTransparency === 30 && background().transparency === 40,
        `Accent at a Color transparency of 30 stored ${JSON.stringify(background())}`);
    await choose('None');
    check(background().source === 'none' && !row('Color transparency').visible && !button.visible,
        `None stored ${JSON.stringify(background())}`);
    navigation.pop();
    await wait(100);
    navigation.pop();
    await wait(100);
}

// Restore Default on the switch of a colour that is off brings its source
// back with it, though the list below still shows that source.
const hover = () => librarySet(library(), 'builtin:originalDark').styles['appButtons-buttons-hover'].border;
const shipped = hover().source;
activate('Original Dark');
await wait(100);
activate('Taskbar app, folder and Start menu buttons');
await wait(100);
find(navigation.visible_page, widget => widget instanceof Adw.ToggleGroup && Boolean(widget.get_toggle_by_name('hover')))
    .active_name = 'hover';
await wait(400);
const border = find(navigation.visible_page, widget => widget instanceof Adw.ExpanderRow &&
    widget._styleInherit?.field === 'border');
border.enable_expansion = false;
await wait(400);
const off = hover().source;
find(border, widget => widget instanceof Gtk.Button && widget.tooltip_text === 'Restore Default' && widget.visible)
    .emit('clicked');
await wait(400);
check(shipped !== 'theme' && off === 'theme' && border.enable_expansion && hover().source === shipped,
    `Restore Default of a Border of ${shipped}, off as ${off}, stored ${hover().source}`);
window.destroy();
