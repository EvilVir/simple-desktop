// SPDX-License-Identifier: GPL-2.0-or-later
// One stored state gives one picture, whatever was touched last (N9): a
// Hover of the other buttons with its Text on and its Background switched
// on and off again (own and off: no highlight) stores the same style after
// its Font Family is set and restored with Restore Default as before, so it
// draws the same. Restoring a row inherits again only the fields that row
// restored, not the Background, whose theme highlight would then show again.
import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';
import {find, findAll, openPreferences, wait} from './prefsWindow.js';

const window = openPreferences();
const settings = window._settings;
const {SET_PARTS_REVISION, addSet, librarySet, parseLibrary, serializeLibrary} =
    await import('../src/shared/styles.js');
const {drawnPlaceStyle} = await import('../src/shared/stylePlaces.js');
const {effectiveStyle} = await import('../src/shared/styleInheritance.js');

const library = () => parseLibrary(settings.get_string('style-library'));
const added = addSet(library(), {name: 'Revert test', partsRevision: SET_PARTS_REVISION, styles: {}});
settings.set_string('style-library', serializeLibrary(added.library));
await wait(100);

// The font dialog answers at once with Serif.
Gtk.FontDialog.prototype.choose_family = function (parent, initial, cancellable, callback) {
    callback(this, null);
};
Gtk.FontDialog.prototype.choose_family_finish = () => ({get_name: () => 'Serif'});

const navigation = window._stylesNavigation;
window._preferencesLayout.showPage(navigation);
await wait(100);
const activate = title => find(navigation.visible_page, widget => widget instanceof Adw.ActionRow &&
    !(widget instanceof Adw.ExpanderRow) && widget.visible && widget.title === title).emit('activated');
const pick = name => {
    const toggles = findAll(navigation.visible_page, widget => widget instanceof Adw.ToggleGroup &&
        Boolean(widget.get_toggle_by_name(name)));
    if (toggles.length)
        toggles[0].active_name = name;
    return toggles.length > 0;
};
const id = 'otherButtons-buttons-hover';
const stored = () => librarySet(library(), added.ref).styles[id] ?? null;
// What the clock draws hovered: its Background and Border sources.
const drawn = () => {
    const style = drawnPlaceStyle('menuButtonHover', effectiveStyle(librarySet(library(), added.ref).styles, id));
    return JSON.stringify([style?.background.source, style?.border.source]);
};

activate('Revert test');
await wait(100);
activate('Taskbar other buttons');
await wait(100);
if (!pick('buttons') || !pick('hover'))
    throw new Error('No toggle for the Buttons part or its Hover state');
await wait(150);
const textRow = find(navigation.visible_page, widget => widget instanceof Adw.ExpanderRow &&
    widget._styleInherit?.field === 'text');
textRow.enable_expansion = true;
await wait(400);
const backgroundRow = find(navigation.visible_page, widget => widget instanceof Adw.ExpanderRow &&
    widget._styleInherit?.field === 'background');
backgroundRow.enable_expansion = true;
await wait(400);
backgroundRow.enable_expansion = false;
await wait(400);
if (stored()?.inherit?.includes('background'))
    throw new Error(`Background off did not store an own Background: ${JSON.stringify(stored())}`);
const before = JSON.stringify(stored());
const drawnBefore = drawn();

const familyRow = find(navigation.visible_page, widget => widget instanceof Adw.ActionRow && widget.title === 'Font Family');
const familyButton = find(familyRow, widget => widget instanceof Gtk.Button && widget.label === 'Theme');
familyButton.emit('clicked');
await wait(400);
if (stored()?.font?.family !== 'Serif')
    throw new Error(`Font Family did not store Serif: ${JSON.stringify(stored()?.font)}`);
const restore = find(familyRow, widget => widget instanceof Gtk.Button && widget.tooltip_text === 'Restore Default' &&
    widget.visible);
restore.emit('clicked');
await wait(400);
const after = JSON.stringify(stored());
const drawnAfter = drawn();
window.close();
if (after !== before || drawnAfter !== drawnBefore)
    throw new Error(`Restoring Font Family changed the Hover style:\n${before} draws ${drawnBefore}\n${after} draws ${drawnAfter}`);
print(`PASS the Hover style is the same after Font Family is restored (draws ${drawnAfter})`);
