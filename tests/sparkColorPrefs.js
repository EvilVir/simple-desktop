// SPDX-License-Identifier: GPL-2.0-or-later
// The Spark color (Custom, Icon Dominant, Accent or None) and the Spark path (Button edge or
// Icon edge) of the Attention styles, kept per place.
import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import {applySet, librarySet, parseLibrary} from '../src/shared/styles.js';
import {ACCENT_COLOR_KEY, accentColor} from '../src/shared/stylePlaces.js';
import {find, findAll, openPreferences, wait} from './prefsWindow.js';

function check(condition, message) {
    if (!condition)
        throw new Error(message);
}

const window = openPreferences();
await wait(100);
const settings = window._settings;
const library = () => parseLibrary(settings.get_string('style-library'));
applySet(settings, 'builtin:darkAcrylic', librarySet(library(), 'builtin:darkAcrylic'));
const navigation = window._stylesNavigation;
window._preferencesLayout.showPage(navigation);
await wait(100);
const activate = title => find(navigation.visible_page,
    widget => widget instanceof Adw.ActionRow && !(widget instanceof Adw.ExpanderRow) && widget.title === title)
    .emit('activated');
const toggle = (from, to) => {
    find(navigation.visible_page, widget => widget instanceof Adw.ToggleGroup && widget.active_name === from)
        .active_name = to;
};
const unfold = (parent, title) => {
    const row = find(parent, widget => widget instanceof Adw.ExpanderRow && widget.title === title);
    check(row, `No ${title} row`);
    row.expanded = true;
    return row;
};
const styleOptions = id => library().builtinSets.darkAcrylic?.styles[id]?.options ?? {};

// Each place with a spark: its group, its part, the style that holds the
// options and the keys of its spark.
const places = [
    {group: 'Taskbar app, folder and Start menu buttons', part: 'buttons', state: 'normal',
        style: 'appButtons-buttons-attention', prefix: 'window-attention-'},
    {group: 'Folder popups', part: 'popups', next: 'items', state: 'normal',
        style: 'appPopups-items-attention', prefix: 'folder-item-attention-'},
];
activate('Dark Acrylic');
await wait(100);
for (const place of places) {
    activate(place.group);
    await wait(100);
    if (place.next) {
        toggle(place.part, place.next);
        await wait(100);
    }
    toggle(place.state, 'attention');
    await wait(100);
    const attention = unfold(navigation.visible_page, 'Attention');
    const spark = unfold(attention, 'Spark');
    spark.enable_expansion = true;
    const path = findAll(spark, widget => widget instanceof Adw.ComboRow && widget.title === 'Spark path')[0];
    const pathKey = `${place.prefix}spark-path`;
    const paths = Array.from({length: path?.model.get_n_items() ?? 0}, (_, index) => path.model.get_string(index));
    check(JSON.stringify(paths) === JSON.stringify(['Button edge', 'Icon edge']) && path.selected === 0,
        `${place.prefix}: the Spark path offers ${paths}`);
    path.selected = 1;
    await wait(400);
    check(styleOptions(place.style)[pathKey] === 'icon' && settings.get_string(pathKey) === 'icon',
        `${pathKey} was not stored: ${JSON.stringify(styleOptions(place.style))}`);
    if (place === places[0])
        check(settings.get_string(`${places[1].prefix}spark-path`) === 'button', 'The other place changed its path');
    const sparkColor = unfold(spark, 'Spark color');
    const source = findAll(sparkColor, widget => widget instanceof Adw.ComboRow)[0];
    check(source?.title === 'Source', `${place.prefix}: no Source row`);
    const choices = Array.from({length: source.model.get_n_items()}, (_, index) => source.model.get_string(index));
    check(JSON.stringify(choices) === JSON.stringify(['Custom', 'Icon Dominant', 'Accent', 'None']),
        `${place.prefix}: the Spark color offers ${choices}`);
    sparkColor.enable_expansion = true;
    await wait(100);
    source.selected = 1;
    await wait(400);
    const key = `${place.prefix}spark-color-source`;
    check(styleOptions(place.style)[key] === 'dominant' && settings.get_string(key) === 'dominant',
        `${key} was not stored: ${JSON.stringify(styleOptions(place.style))}`);
    // The color row shows only for Custom.
    const colorRow = findAll(sparkColor, widget => widget.title === 'Color')[0];
    check(colorRow && !colorRow.visible, `${place.prefix}: the Color row shows for Icon Dominant`);
    source.selected = 2;
    await wait(400);
    check(styleOptions(place.style)[key] === 'accent' && settings.get_string(key) === 'accent' && !colorRow.visible,
        `${key} did not take the accent: ${JSON.stringify(styleOptions(place.style))}`);
    // Dark Acrylic gives the folder items Icon Dominant, so the accent tells.
    if (place === places[0])
        check(settings.get_string(`${places[1].prefix}spark-color-source`) === 'dominant', 'The other place changed its source');
    source.selected = 0;
    await wait(400);
    check(colorRow.visible && settings.get_string(key) === 'custom', `${key} did not go back to Custom`);
    source.selected = 1;
    await wait(400);
    // Off is the automatic color: Custom with no color.
    sparkColor.enable_expansion = false;
    await wait(400);
    check(settings.get_string(key) === 'custom' && settings.get_string(`${place.prefix}spark-color`) === '',
        `${place.prefix}: off did not mean the automatic color`);
    sparkColor.enable_expansion = true;
    await wait(400);
    check(settings.get_string(key) === 'dominant',
        `${place.prefix}: on did not bring the last source back: ${settings.get_string(key)}`);
    navigation.pop();
    await wait(100);
}
// Each place keeps its own source.
check(places.every(place => settings.get_string(`${place.prefix}spark-color-source`) === 'dominant'),
    'A place lost its source');
// The spark reads the accent color of GNOME from a key that follows it.
const accents = [];
const accentId = settings.connect(`changed::${ACCENT_COLOR_KEY}`,
    () => accents.push(settings.get_string(ACCENT_COLOR_KEY)));
const desktop = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
for (const name of ['orange', 'blue']) {
    desktop.set_string('accent-color', name);
    await wait(100);
}
settings.disconnect(accentId);
desktop.reset('accent-color');
check(JSON.stringify(accents) === JSON.stringify([accentColor('orange'), accentColor('blue')]),
    `The accent color followed as ${accents}`);
window.destroy();
