// SPDX-License-Identifier: GPL-2.0-or-later
// A colour is stored exactly as picked, with its alpha, which the Color
// transparency below it shows and sets; the button shows it opaque and the
// Transparency row the transparency of the style alone. The Original
// sets keep the stock alpha in their colours (0.851 on the folder popup of
// Original Dark, 0.8197 on the tray popup of Original Light). Accent has the
// Color transparency too, None has not. A border has one slider, its
// Transparency, which takes a picked alpha. Opening a page writes nothing.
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
    const slider = row('Color transparency');
    check(slider.visible && slider.get_value() === Math.round((1 - stock) * 100) &&
        button.get_first_child().get_first_child().rgba.alpha === 1,
    `${setTitle} shows a Color transparency of ${slider.get_value()}`);

    // Picking 50 % is 50 %, however often, and leaves the Transparency.
    for (const color of ['rgba(200,100,50,0.5)', 'rgba(200,100,51,0.5)']) {
        const picked = new Gdk.RGBA();
        picked.parse(color);
        button.rgba = picked;
        await wait(400);
        check(near(alpha(background().color), 0.5) && button.rgba.equal(picked) && background().transparency === 0 &&
            slider.get_value() === 50,
        `Picking ${color} stored ${JSON.stringify(background())} and shows ${button.rgba.to_string()}`);
    }
    row('Transparency').set_value(40);
    await wait(400);
    check(near(alpha(background().color), 0.5) && background().transparency === 40,
        `A Transparency of 40 stored ${JSON.stringify(background())}`);

    // The slider changes the alpha alone.
    slider.set_value(25);
    await wait(400);
    const custom = background().color;
    check(custom.startsWith('rgba(200,100,51,') && Math.abs(alpha(custom) - 0.75) < 0.004 &&
        background().transparency === 40 && near(button.rgba.alpha, alpha(custom)),
    `A Color transparency of 25 stored ${JSON.stringify(background())}`);

    // Accent has no dialog; its slider keeps the value, and going back brings
    // back the color. None has nothing to fade.
    const choose = async label => {
        const {model} = list;
        list.selected = Array.from({length: model.get_n_items()}, (_, index) => model.get_string(index)).indexOf(label);
        await wait(400);
    };
    await choose('Accent');
    check(slider.visible && slider.get_value() === 25 && !button.visible && background().colorTransparency === 25,
        `Accent took ${JSON.stringify(background())}`);
    await choose('Custom');
    check(background().source === 'custom' && background().color === custom && !background().colorTransparency,
        `Custom again stored ${JSON.stringify(background())}`);
    await choose('Accent');
    slider.set_value(30);
    await wait(400);
    check(background().source === 'accent' && background().colorTransparency === 30 && background().transparency === 40,
        `Accent at a Color transparency of 30 stored ${JSON.stringify(background())}`);
    await choose('None');
    check(background().source === 'none' && !row('Color transparency').visible && !button.visible,
        `None stored ${JSON.stringify(background())}`);

    // The border: a picked alpha goes to its one slider, and Restore Default
    // brings back exactly what the set ships.
    const borderStyle = () => librarySet(library(), ref).styles[styleId].border;
    const shippedBorder = JSON.stringify(borderStyle());
    const borderSection = find(page, widget => widget instanceof Adw.ExpanderRow && widget._styleInherit?.field === 'border' ||
        widget instanceof Adw.ExpanderRow && widget.title === 'Border');
    const borderList = find(borderSection, widget => widget.title === 'Border Color');
    const fade = find(borderSection, widget => widget.title === 'Border Transparency' && 'get_adjustment' in widget);
    const borderButton = find(borderList, widget => widget instanceof Gtk.ColorDialogButton);
    check(!find(borderSection, widget => widget.title === 'Color transparency') &&
        fade.get_value() === Math.round((1 - alpha(borderStyle().color) * (1 - borderStyle().transparency / 100)) * 100),
    `The border ${shippedBorder} shows ${fade.get_value()}`);
    const green = new Gdk.RGBA();
    green.parse('rgba(10,200,30,0.4)');
    borderButton.rgba = green;
    await wait(400);
    check(borderStyle().color === 'rgb(10,200,30)' && borderStyle().transparency === 60 && fade.get_value() === 60 &&
        near(borderButton.rgba.alpha, 0.4), `Picking 40 % stored ${JSON.stringify(borderStyle())}`);
    for (const reverted of [fade, borderList]) {
        find(reverted, widget => widget instanceof Gtk.Button && widget.tooltip_text === 'Restore Default').emit('clicked');
        await wait(300);
    }
    check(JSON.stringify(borderStyle()) === shippedBorder,
        `Restore Default of ${shippedBorder} stored ${JSON.stringify(borderStyle())}`);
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
