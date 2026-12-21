// SPDX-License-Identifier: GPL-2.0-or-later
// A field a state switches off is its own and off, not inherited: for every
// state with a parent, in every style group, each switchable row of the
// editor (Background, Border, Text color, Blur, the shadows and the Surface
// effect) turned off over a parent that has it on stays off in the editor,
// is stored as the state's own value and is what the state draws.
import Adw from 'gi://Adw';
import {find, findAll, openPreferences, wait} from './prefsWindow.js';

const window = openPreferences();
const settings = window._settings;
const {SET_PARTS_REVISION, addSet, librarySet, parseLibrary, serializeLibrary} =
    await import('../src/shared/styles.js');
const {effectiveStyle} = await import('../src/shared/styleInheritance.js');
const {GROUP_STYLES, parentStyleId} = await import('../src/shared/styleGroupData.js');
const {groupStyleFields} = await import('../src/shared/styleGroups.js');
const {NO_HIGHLIGHT_EFFECT} = await import('../src/shared/highlightEffects/index.js');

const effect = {color: 'rgb(10,20,30)', transparency: 0, size: 4, spread: 4, offset: 2, angle: 90};
const ON = {
    background: {source: 'custom', color: 'rgb(255,0,0)', transparency: 0},
    border: {source: 'custom', color: 'rgb(0,0,255)', width: 2, transparency: 0},
    text: {source: 'custom', color: 'rgb(0,255,0)', transparency: 0},
    blur: {enabled: true, radius: 20, mode: 'static'},
    shadow: effect, glow: effect, iconShadow: effect, textShadow: effect,
    highlightEffect: {id: 'liquid-glass'},
};
// Whether a field of a style is off.
const OFF = {
    background: style => style.background.source === 'theme',
    border: style => style.border.source === 'theme',
    text: style => style.text.source === 'theme',
    blur: style => !style.blur.enabled,
    shadow: style => !style.shadow,
    glow: style => !style.glow,
    iconShadow: style => !style.iconShadow,
    textShadow: style => !style.textShadow,
    highlightEffect: style => !style.highlightEffect,
};

// Every state another inherits from has every field on; the states that
// inherit from no other state stay unstyled where nothing inherits from them.
const parents = new Set(GROUP_STYLES.map(({id}) => parentStyleId(id)).filter(Boolean));
const library = () => parseLibrary(settings.get_string('style-library'));
const added = addSet(library(), {name: 'Off test', partsRevision: SET_PARTS_REVISION,
    styles: Object.fromEntries([...parents].map(id => [id, ON]))});
settings.set_string('style-library', serializeLibrary(added.library));
await wait(100);

const navigation = window._stylesNavigation;
window._preferencesLayout.showPage(navigation);
await wait(100);
const activate = title => find(navigation.visible_page, widget => widget instanceof Adw.ActionRow &&
    !(widget instanceof Adw.ExpanderRow) && widget.visible && widget.title === title).emit('activated');
// Picks a toggle (a part or a state) of the group page.
const pick = name => {
    const toggles = findAll(navigation.visible_page, widget => widget instanceof Adw.ToggleGroup &&
        Boolean(widget.get_toggle_by_name(name)));
    if (!toggles.length)
        return false;
    toggles[0].active_name = name;
    return true;
};
// The switchable row of a field, and whether it is on.
const rowsOf = field => findAll(navigation.visible_page, widget => field === 'highlightEffect'
    ? Boolean(widget._surfaceEffect) : widget._styleInherit?.field === field && widget instanceof Adw.ExpanderRow);
const rowOf = field => rowsOf(field)[0] ?? null;
// The rows the fields of a state give it (groupStyleFields).
const ROW_FIELDS = {background: ['hasBg', 'bg', 'bgSource'], border: ['hasBorder', 'border'], text: ['text', 'hasText'],
    blur: ['blurEnabled'], shadow: ['shadow'], glow: ['glow'], iconShadow: ['iconShadow'],
    textShadow: ['textShadow'], highlightEffect: ['highlightEffect']};
const isOn = (field, row) => field === 'highlightEffect'
    ? row._surfaceEffect.choices[row._surfaceEffect.dropDown.selected]?.[0] !== NO_HIGHLIGHT_EFFECT
    : row.enable_expansion;
const switchOff = (field, row) => {
    if (field === 'highlightEffect') {
        const {choices, dropDown} = row._surfaceEffect;
        dropDown.selected = choices.findIndex(([id]) => id === NO_HIGHLIGHT_EFFECT);
    } else {
        row.enable_expansion = false;
    }
};
const inherited = row => row._styleInherit?.inherited();

activate('Off test');
await wait(100);
// The deepest states first, so the state each inherits from is still on.
const depth = id => {
    let count = 0;
    for (let parent = parentStyleId(id); parent; parent = parentStyleId(parent))
        count++;
    return count;
};
const states = GROUP_STYLES.filter(({id}) => parentStyleId(id)).sort((a, b) => depth(b.id) - depth(a.id));
const failures = [];
let tested = 0;
for (const {id, group, part, state} of states) {
    settings.set_boolean('dock-mode', group.mode === 'dock');
    await wait(50);
    activate(group.title);
    await wait(100);
    if ((group.parts.length > 1 && !pick(part.id)) || !pick(state)) {
        failures.push(`${id}: no toggle for the part or state`);
        navigation.pop();
        await wait(100);
        continue;
    }
    await wait(150);
    const fields = groupStyleFields(id);
    const expected = Object.keys(OFF).filter(field => ROW_FIELDS[field].some(name => fields.has(name)));
    const rows = Object.keys(OFF).map(field => [field, rowOf(field)]).filter(([, row]) => row);
    for (const field of expected.filter(field => rowsOf(field).length !== 1))
        failures.push(`${id} ${field}: ${rowsOf(field).length} rows`);
    for (const [field, row] of rows) {
        if (!isOn(field, row))
            failures.push(`${id} ${field}: not on before (the parent has it on)`);
        switchOff(field, row);
    }
    await wait(400);
    const stored = librarySet(library(), added.ref).styles[id];
    const drawn = effectiveStyle(librarySet(library(), added.ref).styles, id);
    for (const [field] of rows) {
        const row = rowOf(field);
        const wrong = [];
        if (!row || isOn(field, row))
            wrong.push('the row is on');
        if (row && inherited(row))
            wrong.push('the row shows Inherited');
        if (!stored)
            wrong.push('no style stored');
        else if (stored.inherit?.includes(field))
            wrong.push('stored as inherited');
        else if (!OFF[field](stored))
            wrong.push('stored on');
        if (!drawn || !OFF[field](drawn))
            wrong.push('drawn on');
        if (wrong.length)
            failures.push(`${id} ${field}: ${wrong.join(', ')}`);
        tested++;
    }
    navigation.pop();
    await wait(100);
}
settings.set_boolean('dock-mode', false);
window.close();
if (failures.length || !tested)
    throw new Error(`Fields switched off (${tested} rows of ${states.length} states):\n${failures.join('\n')}`);
print(`PASS ${tested} rows switched off in ${states.length} states`);
