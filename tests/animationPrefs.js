// SPDX-License-Identifier: GPL-2.0-or-later
import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk?version=4.0';

Gio.resources_register(Gio.Resource.load(
    '/usr/share/gnome-shell/org.gnome.Shell.Extensions.src.gresource'));
const {ExtensionPreferences} = await import('resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js');
const {default: Preferences} = await import('../prefs.js');
const {folderHoverTargets} = await import('../src/shared/folderHoverAnimation.js');

function check(condition, message) {
    if (!condition)
        throw new Error(message);
}

function findAll(widget, matches, found = []) {
    if (matches(widget))
        found.push(widget);
    for (let child = widget.get_first_child(); child; child = child.get_next_sibling())
        findAll(child, matches, found);
    return found;
}

function wait(ms) {
    return new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
}

// The hover animations of the folder popup, on a row of three and a 3×3 grid.
const row = [0, 1, 2].map(index => ({item: index, x: index * 80, y: 0, size: 40}));
const at = (targets, item) => targets.get(item);
const simple = folderHoverTargets('simple', {zoom: 1.5, travel: 0.5, rotation: 0}, row,
    {pointer: {x: 80, y: 0}, hovered: 1, position: 'bottom'});
check(at(simple, 1).scale === 1.5 && at(simple, 1).translationY === -20 &&
    at(simple, 0).scale === 1 && at(simple, 2).scale === 1,
'Simple enlarges and raises only the hovered application, away from a bottom panel');
const ripple = folderHoverTargets('ripple', {zoom: 2, travel: 0, rotation: 0, convexity: 1, extent: 3}, row,
    {pointer: {x: 80, y: 0}, hovered: 1, position: 'top'});
check(at(ripple, 1).scale === 2 && at(ripple, 0).scale > 1 && at(ripple, 0).scale < 2,
    'Ripple enlarges the neighbours within its extent less than the hovered one');
const grid = [];
for (let index = 0; index < 9; index++)
    grid.push({item: index, x: index % 3 * 80, y: Math.floor(index / 3) * 80, size: 40,
        room: {left: 0, right: 0, top: 0, bottom: 0}});
const magnify = folderHoverTargets('magnify', {zoom: 2, travel: 0, rotation: 0, convexity: 1, extent: 4}, grid,
    {pointer: {x: 80, y: 80}, hovered: 4, position: 'bottom'});
check(at(magnify, 4).scale === 2 && at(magnify, 1).scale > 1.2 && at(magnify, 1).translationY < -5 &&
    at(magnify, 7).translationY > 5 && at(magnify, 3).translationX < -5 && at(magnify, 5).translationX > 5,
'Magnify enlarges the grid around the pointer and pushes the others away from it in both directions');
check(at(magnify, 1).pushY === 0, 'A name without room stays where the popup shows it');
const away = folderHoverTargets('magnify', {zoom: 2, travel: 0, rotation: 0, convexity: 1, extent: 4}, grid,
    {pointer: null, hovered: null, position: 'bottom'});
check([...away.values()].every(target => target.scale === 1 && !target.translationX && !target.translationY),
    'Everything rests once the pointer left the popup');
const none = folderHoverTargets('none', {}, row, {pointer: {x: 80, y: 0}, hovered: 1, position: 'bottom'});
check([...none.values()].every(target => target.scale === 1), 'None animates nothing');

Adw.init();
Gtk.Settings.get_default().gtk_enable_animations = false;
const path = GLib.get_current_dir();
const dir = Gio.File.new_for_path(path);
const [, data] = dir.get_child('metadata.json').load_contents(null);
const prefs = new Preferences({...JSON.parse(new TextDecoder().decode(data)), dir, path});
prefs.initTranslations();
ExtensionPreferences.lookupByURL = () => prefs;
const window = new Adw.PreferencesWindow();
prefs.fillPreferencesWindow(window);
window.present();
await wait(100);
const settings = window._settings;
const expanders = title => findAll(window, widget => widget instanceof Adw.ExpanderRow && widget.title === title);
const rowIn = (parent, title) => findAll(parent, widget => widget instanceof Adw.PreferencesRow &&
    widget.title === title)[0];

// The open and close animation folds its duration, which opens only with an animation.
const [openClose] = expanders('Open and Close Animation');
check(openClose && rowIn(openClose, 'Animation Duration'), 'The open and close animation folds its duration');
settings.set_string('app-folder-popup-animation', 'none');
await wait(50);
check(!openClose.enable_expansion, 'No open and close animation leaves its fold closed');
settings.set_string('app-folder-popup-animation', 'pop');
await wait(50);
check(openClose.enable_expansion && openClose.expanded, 'Choosing an open and close animation opens its fold');

// The folder popup and the taskbar each have a hover animation of their own.
const hoverFolds = expanders('Hover Animation');
const folderFold = hoverFolds.find(fold => fold.subtitle === 'Animation of the applications under the pointer');
const taskbarFold = hoverFolds.find(fold => fold !== folderFold);
check(folderFold && taskbarFold, 'Both hover animations are folds');
settings.set_string('animate-appicon-hover-animation-type', 'ripple');
settings.set_string('app-folder-popup-appicon-hover-animation-type', 'none');
await wait(50);
check(!folderFold.enable_expansion && taskbarFold.enable_expansion,
    'The folder popup hover animation is set apart from the taskbar one');
settings.set_string('app-folder-popup-appicon-hover-animation-type', 'magnify');
await wait(50);
const folderAdvanced = expanders('Advanced Options').find(fold => fold.get_parent().get_ancestor(Adw.ExpanderRow) === folderFold);
check(folderFold.enable_expansion && folderAdvanced?.visible && rowIn(folderAdvanced, 'Extent')?.visible,
    'The folder popup hover animation has the Advanced Options');
const folderZoom = rowIn(folderFold, 'Zoom');
folderZoom.set_value(150);
await wait(50);
check(settings.get_value('app-folder-popup-appicon-hover-animation-zoom').deepUnpack().magnify === 1.5 &&
    settings.get_value('animate-appicon-hover-animation-zoom').deepUnpack().magnify !== 1.5,
'The zoom of the folder popup leaves the taskbar zoom alone');

// The highlight transition comes before the folds of its card.
const transition = rowIn(window, 'Highlight transition duration');
const card = transition.get_ancestor(Adw.PreferencesGroup);
const order = findAll(card, widget => widget instanceof Adw.PreferencesRow).map(widget => widget.title);
check(order.indexOf('Highlight transition duration') < order.indexOf('Click Animation') &&
    order.indexOf('Click Animation') < order.indexOf('Hover Animation'),
`The highlight transition duration opens the card: ${order.join(', ')}`);
window.destroy();
