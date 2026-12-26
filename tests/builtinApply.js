// SPDX-License-Identifier: GPL-2.0-or-later
// Apply on a built-in set gives the set as it ships, the state the user sets
// up more from (user report 2026-12-24): afterwards no page, part or state
// of any of the built-in sets shows a restore button, nor does Manage
// Set. A set the user changed warns first and can keep the changes as a
// new set. One edit then offers the restore of exactly that row, its page
// and the set, and restoring hides them again.
//
// Environment: APPLY_SHOTS (a folder for screenshots of the dialog, the
// restore button of a page and the Manage Set row); WALK (a regular
// expression: the sets whose pages are all opened, about 12 s each. By
// default those that ever held stored copies and the two new ones that
// change the most besides looks).
import Adw from 'gi://Adw';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk?version=4.0';
import {GROUP_STYLES, STYLE_GROUPS} from '../src/shared/styleGroups.js';
import {find, findAll, openPreferences, wait} from './prefsWindow.js';

const SHOTS = GLib.getenv('APPLY_SHOTS');
const WALK = new RegExp(GLib.getenv('WALK') ?? 'Acrylic|Original|Signal Light|Outline Dark');
const presented = [];
const present = Adw.AlertDialog.prototype.present;
Adw.AlertDialog.prototype.present = function (...args) {
    presented.push(this);
    return present.apply(this, args);
};

const window = openPreferences();
const settings = window._settings;
const {builtinSetRef, isBuiltinSetChanged, isSetInUse, librarySet, listSets, parseLibrary} =
    await import('../src/shared/styles.js');
const {inUseAssignments} = await import('../src/shared/styleSetState.js');
const library = () => parseLibrary(settings.get_string('style-library'));

// The user's library of 2026-12-24: Light Acrylic and Original Light changed.
const dump = new GLib.KeyFile();
dump.load_from_file(`${GLib.get_current_dir()}/tests/fixtures/user-library-2026-12-24.ini`, GLib.KeyFileFlags.NONE);
const dumped = key => GLib.Variant.parse(null, dump.get_value('/', key), null, null);
settings.set_string('style-library', dumped('style-library').deepUnpack());
settings.set_value('style-assignments', dumped('style-assignments'));

const navigation = window._stylesNavigation;
window._preferencesLayout.showPage(navigation);
await wait(200);
const page = () => navigation.visible_page;
const activate = title => {
    const row = find(page(), widget => widget instanceof Adw.ActionRow && !(widget instanceof Adw.ExpanderRow) &&
        widget.get_mapped() && widget.title === title);
    if (!row)
        throw new Error(`No row ${title} on ${page().title}`);
    row.emit('activated');
};
const back = async () => {
    navigation.pop();
    await wait(100);
};

function screenshot(widget, name) {
    if (!SHOTS)
        return;
    const snapshot = new Gtk.Snapshot();
    new Gtk.WidgetPaintable({widget}).snapshot(snapshot, widget.get_width(), widget.get_height());
    const node = snapshot.to_node();
    if (node)
        widget.get_native().get_renderer().render_texture(node, null).save_to_png(`${SHOTS}/${name}.png`);
}

// Every restore button shown on the visible page: the revert of a row,
// Restore original at the bottom of a style page and Restore Original of
// Manage Set. A row folded away still counts: unfolding it shows it.
const RESTORE_TOOLTIPS = ['Restore Default', 'Restore Original'];
function restoreButtons() {
    return findAll(page(), widget => widget.is_visible() &&
        ((widget instanceof Gtk.Button && RESTORE_TOOLTIPS.includes(widget.tooltip_text)) ||
            (widget instanceof Adw.ButtonRow && widget.title === 'Restore original')));
}
const rowOf = widget => {
    let row = widget;
    while (row && !(row instanceof Adw.PreferencesRow && row.title))
        row = row.get_parent();
    return row?.title ?? widget.title ?? widget.tooltip_text;
};

// The part and state switchers of the group page shown.
const switchers = () => findAll(page(), widget => widget.constructor.$gtype.name.endsWith('WrappingToggleGroup'));
async function pick(name) {
    const switcher = switchers().find(widget => widget._names.includes(name));
    if (!switcher)
        throw new Error(`No switcher toggle ${name}`);
    switcher.active_name = name;
    await wait(20);
}

// Every page, part and state of the set open: what restore buttons show.
async function shownRestores(setTitle) {
    const found = restoreButtons().map(button => `${setTitle}: ${rowOf(button)}`);
    for (const group of STYLE_GROUPS.filter(entry => entry.parts.length)) {
        if (group.mode)
            settings.set_boolean('dock-mode', group.mode === 'dock');
        await wait(50);
        activate(group.title);
        await wait(100);
        for (const {part, state} of GROUP_STYLES.filter(entry => entry.group === group)) {
            if (group.parts.length > 1)
                await pick(part.id);
            if (Object.keys(part.states).length > 1)
                await pick(state);
            found.push(...restoreButtons().map(button => `${setTitle} › ${group.title} › ${part.id} ${state}: ${rowOf(button)}`));
        }
        await back();
    }
    settings.reset('dock-mode');
    return found;
}

const applyButton = () => find(page(), widget => widget instanceof Gtk.Button && widget.label === 'Apply');
async function apply(response) {
    const count = presented.length;
    applyButton().emit('clicked');
    await wait(100);
    const dialog = presented.length > count ? presented.at(-1) : null;
    if (Boolean(dialog) !== Boolean(response))
        throw new Error(`${page().title}: Apply ${dialog ? 'warned' : 'did not warn'}`);
    if (!dialog)
        return;
    if (dialog.heading !== 'Apply the original set?' ||
        JSON.stringify(['cancel', 'save', 'apply'].map(id => dialog.get_response_label(id))) !==
            JSON.stringify(['Cancel', 'Save as new set', 'Apply original']) ||
        dialog.get_response_appearance('apply') !== Adw.ResponseAppearance.DESTRUCTIVE ||
        !dialog.body.includes(`“${page().title}”`))
        throw new Error(`The warning of Apply: ${dialog.heading} | ${dialog.body}`);
    if (response === 'save')
        screenshot(dialog, 'apply-dialog');
    dialog.emit('response', response);
    dialog.force_close();
    await wait(200);
}

const problems = [];
const inUse = ref => isSetInUse(ref, librarySet(library(), ref), inUseAssignments(settings, library()));
for (const {ref, name} of listSets(library()).filter(entry => entry.builtin)) {
    const changed = isBuiltinSetChanged(library(), ref);
    activate(name);
    await wait(200);
    if (ref === builtinSetRef('originalLight')) {
        // Cancel keeps the changes and the set in use.
        await apply('cancel');
        if (!isBuiltinSetChanged(library(), ref) || inUse(ref))
            problems.push('Cancel applied Original Light or dropped its changes');
    }
    await apply(changed ? (ref === builtinSetRef('lightAcrylic') ? 'save' : 'apply') : null);
    if (isBuiltinSetChanged(library(), ref) || ref.slice('builtin:'.length) in (JSON.parse(settings.get_string('style-library')).builtinSets ?? {}) ||
        !inUse(ref) || !applyButton() || applyButton().sensitive)
        problems.push(`Apply did not give ${name} as it ships, in use`);
    problems.push(...WALK.test(name) ? await shownRestores(name) : restoreButtons().map(button => `${name}: ${rowOf(button)}`));
    await back();
}

// Save as new set kept the changes of Light Acrylic under a free name.
const saved = listSets(library()).find(entry => !entry.builtin && entry.name === 'Light Acrylic (changed)');
if (saved?.set.styles['taskbar-bar-normal']?.highlightEffect?.options.grain !== 30)
    problems.push(`Save as new set did not keep the changes: ${JSON.stringify(listSets(library()).map(entry => entry.name))}`);

// One edit: exactly its row, the page and Manage Set offer a restore, and
// the restore of the row hides them all.
activate('Dark Acrylic');
await wait(200);
const taskbar = STYLE_GROUPS.find(group => group.id === 'taskbar');
settings.set_boolean('dock-mode', false);
activate(taskbar.title);
await wait(200);
const thickness = find(page(), widget => widget.title === 'Thickness' && 'get_adjustment' in widget);
thickness.set_value(thickness.get_value() + 4);
await wait(500);
// The thickness the shipped bar leaves to the stored setting: its fold
// (own values) and its slider each offer the restore of the one change.
const edited = [...new Set(restoreButtons().map(rowOf))];
if (JSON.stringify(edited.sort()) !== JSON.stringify(['Restore original', 'Thickness']))
    problems.push(`One edit shows the restores ${JSON.stringify(edited)}`);
const bottom = find(page(), widget => widget instanceof Adw.ButtonRow && widget.title === 'Restore original');
screenshot(bottom.get_parent(), 'restore-original-button');
await back();
const manage = () => find(page(), widget => widget instanceof Adw.ActionRow && widget.title === 'Manage Set');
if (JSON.stringify(restoreButtons().map(button => button.tooltip_text)) !== '["Restore Original"]')
    problems.push('Manage Set offers no Restore Original after an edit');
screenshot(manage(), 'manage-set-row');
activate(taskbar.title);
await wait(200);
for (let round = 0; round < 3 && restoreButtons().some(button => rowOf(button) === 'Thickness'); round++) {
    restoreButtons().find(button => rowOf(button) === 'Thickness').emit('clicked');
    await wait(500);
}
if (restoreButtons().length)
    problems.push(`Restoring the row left ${JSON.stringify(restoreButtons().map(rowOf))}`);
await back();
if (restoreButtons().length || isBuiltinSetChanged(library(), builtinSetRef('darkAcrylic')))
    problems.push('Restoring the only edit left Dark Acrylic changed');

window.close();
await wait(100);
if (problems.length)
    throw new Error(`${problems.length} problems:\n${problems.join('\n')}`);
print('PASS builtinApply');
