// SPDX-License-Identifier: GPL-2.0-or-later
// The Spark color of the Attention styles: Custom or Icon Dominant, kept per place.
import Adw from 'gi://Adw';
import {applySet, librarySet, parseLibrary} from '../src/shared/styles.js';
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
    const sparkColor = unfold(spark, 'Spark color');
    const source = findAll(sparkColor, widget => widget instanceof Adw.ComboRow)[0];
    check(source?.title === 'Source', `${place.prefix}: no Source row`);
    const choices = Array.from({length: source.model.get_n_items()}, (_, index) => source.model.get_string(index));
    check(JSON.stringify(choices) === JSON.stringify(['Custom', 'Icon Dominant']),
        `${place.prefix}: the Spark color offers ${choices}`);
    sparkColor.enable_expansion = true;
    await wait(100);
    source.selected = 1;
    await wait(400);
    const key = `${place.prefix}spark-color-source`;
    check(styleOptions(place.style)[key] === 'dominant' && settings.get_string(key) === 'dominant',
        `${key} was not stored: ${JSON.stringify(styleOptions(place.style))}`);
    if (place === places[0])
        check(settings.get_string(`${places[1].prefix}spark-color-source`) === 'custom', 'The other place changed its source');
    // The color row shows only for Custom.
    const colorRow = findAll(sparkColor, widget => widget.title === 'Color')[0];
    check(colorRow && !colorRow.visible, `${place.prefix}: the Color row shows for Icon Dominant`);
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
window.destroy();
