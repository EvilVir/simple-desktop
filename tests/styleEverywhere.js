// SPDX-License-Identifier: GPL-2.0-or-later
import Gio from 'gi://Gio';
import {GROUP_STYLES, groupStyleFields} from '../src/shared/styleGroups.js';
import {effectiveStyle, unstyledFields} from '../src/shared/styleInheritance.js';
import {drawnPlaceStyle, styleFieldValue} from '../src/shared/stylePlaces.js';
import {
    INHERIT_FIELDS, exportSet, importSet, inheritableValue, librarySet, listSets, newSet, newStyle,
    parseLibrary, putSet, sameValue, serializeLibrary, setAssignments, writeAssignments,
} from '../src/shared/styles.js';
import {chosenHighlightEffect} from '../src/shared/highlightEffects/index.js';
import {SURFACE_PLACES} from '../src/shared/surfaceEffectPlaces.js';
import {
    applyEverywhere, planEverywhere, previewEverywhere, readEverywhere, undoEverywhere, undoStyles,
} from '../src/shared/styleEverywhere.js';
import {applyPreviewedSet, setInUse} from '../src/shared/styleSetState.js';

const library = parseLibrary('');
const original = serializeLibrary(library);
const effect = chosenHighlightEffect('mica');
const shadows = ['shadow', 'glow', 'iconShadow', 'textShadow'];
const look = ['background', 'border', 'radius', 'shadow', 'glow', 'iconShadow', 'textShadow', 'text', 'font', 'blur',
    'highlightEffect'];
const actions = [
    ['font', {font: {family: 'Monospace', size: 17}}, ['font']],
    ['text', {text: {source: 'accent'}}, ['text']],
    ['radius', {radius: 7, surfaces: true, items: true}, ['radius']],
    ['shadows', {fields: shadows}, shadows],
    ['surface', {highlightEffect: effect}, ['highlightEffect']],
    ['borders', {border: {width: 3}}, ['border']],
    ['borders', {off: true}, ['border']],
    ['gradients', {off: true}, ['background']],
    ...['appButtons', 'otherButtons'].map(source => ['buttons', {source, folders: true, tray: true}, look]),
];
function equal(actual, expected, message) {
    if (!sameValue(actual, expected))
        throw new Error(message);
}
for (const {ref, set} of listSets(library)) {
    for (const [action, options, targets] of actions) {
        const plan = planEverywhere(set, action, options, () => 6);
        const changed = parseLibrary(serializeLibrary(putSet(library, ref, {...set, styles: plan.styles})));
        const after = librarySet(changed, ref);
        const restored = undoStyles(after.styles, plan.states);
        equal(serializeLibrary(putSet(changed, ref, {...after, styles: restored})), original, ref + ' undo ' + action);
        for (const {id, part, group, state, places} of GROUP_STYLES) {
            const old = effectiveStyle(set.styles, id) ?? newStyle();
            const now = effectiveStyle(after.styles, id) ?? newStyle();
            const fields = groupStyleFields(id);
            const where = [ref, action, id].join(' ');
            for (const field of INHERIT_FIELDS.filter(name => !targets.includes(name)))
                equal(inheritableValue(now, field), inheritableValue(old, field), where + ' changed ' + field);
            equal(now.options, old.options, where + ' options');
            if (action === 'font' && ['font', 'fontFace', 'fontSize'].some(name => fields.has(name)))
                equal(now.font, {...old.font, family: 'Monospace', size: part.fontSizeHidden ? old.font.size : 17}, where);
            if (action === 'text' && (fields.has('text') || fields.has('hasText')))
                equal(now.text.source, part.id === 'closeButtons' ? old.text.source : 'accent', where);
            if (action === 'radius' && fields.has('radius'))
                equal(now.radius, 7, where);
            if (action === 'surface')
                equal(now.highlightEffect, places.some(place => SURFACE_PLACES.includes(place)) ? effect : old.highlightEffect, where);
            if (action === 'shadows')
                shadows.forEach(field => equal(now[field], null, where + ' ' + field));
            if (action === 'gradients' && fields.has('hasGradient'))
                equal(now.background.gradient.enabled, false, where);
            if (action === 'borders' && fields.has('border') && old.border.source !== 'theme')
                equal(now.border, options.off ? {...old.border, source: 'theme'} : {...old.border, width: 3}, where);
            if (action !== 'buttons')
                continue;
            const source = options.source;
            const copy = part.id === 'buttons' && group.id !== source && ['appButtons', 'otherButtons'].includes(group.id) ||
                ['showDesktop', 'items', 'trayItems'].includes(part.id);
            const mapped = source === 'otherButtons' ? {running: 'normal', focusedHover: 'hover', open: 'active'}
                : part.id === 'items' ? {} : {active: 'open'};
            const from = source + '-buttons-' + (mapped[state] ?? state);
            const donor = effectiveStyle(set.styles, from) ?? newStyle();
            for (const field of look) {
                const take = copy && state !== 'attention' && fields.has(field) && groupStyleFields(from).has(field) &&
                    !(part.id === 'showDesktop' && field === 'border');
                if (take && field !== 'radius')
                    equal(now[field], donor[field], where + ' copy ' + field);
                if (!copy || state === 'attention')
                    equal(now[field], old[field], where + ' kept ' + field);
            }
        }
    }
}

// With no style at all, a single field keeps the theme surface through a file round trip.
for (const [action, options] of actions.slice(0, 3)) {
    const set = newSet('Empty');
    const plan = planEverywhere(set, action, options);
    const imported = importSet(library, exportSet({...set, styles: plan.styles}));
    const styles = librarySet(imported.library, imported.ref).styles;
    for (const {id, places} of GROUP_STYLES) {
        const style = effectiveStyle(styles, id);
        if (!style)
            continue;
        for (const place of places) {
            const drawn = drawnPlaceStyle(place, style);
            equal(drawn.background, newStyle().background, id + ' background');
            equal(unstyledFields(drawn).has('border'), true, id + ' border');
        }
        if (id === 'taskbar-bar-normal')
            equal(styleFieldValue(style, 'barPadding', 'theme'), 'theme', 'bar padding');
    }
    const search = styles['startMenu-search-normal'];
    if (action === 'font') {
        equal(search.font.family, 'Monospace', 'search box');
        search.radius = 11;
        equal(undoStyles(styles, plan.states)['startMenu-search-normal'].radius, 11, 'later radius');
        // The theme look stays around a later edit, of the same field too.
        const {font} = search;
        search.radius = null;
        search.font = {...font, size: 21};
        const later = undoStyles(styles, plan.states);
        const kept = effectiveStyle(later, 'startMenu-search-normal');
        equal(kept.font.size, 21, 'later font');
        equal(drawnPlaceStyle('startMenuSearchRest', kept).background, newStyle().background, 'theme background after undo');
        equal(unstyledFields(kept).has('border'), true, 'theme border after undo');
        equal(Object.keys(later), ['startMenu-search-normal'], 'only the later edit stays');
    }
}
// A state a copy leaves alone keeps the theme's look over a parent that got a style.
{
    const bg = newStyle();
    bg.background.source = 'accent';
    const textShadow = {color: 'rgb(0,0,0)', transparency: 0, size: 2, spread: 0, offset: 1, angle: 180};
    const set = {...newSet('Copy'), styles: {'otherButtons-buttons-normal': bg,
        'appPopups-items-normal': {...newStyle(), textShadow}}};
    const {styles} = planEverywhere(set, 'buttons', {source: 'otherButtons', folders: true}, () => 6);
    equal(effectiveStyle(styles, 'appPopups-items-normal').textShadow, null, 'copied text shadow');
    equal(effectiveStyle(styles, 'appButtons-buttons-normal').background.source, 'accent', 'copied background');
    equal(unstyledFields(effectiveStyle(styles, 'appButtons-buttons-attention')).has('background'), true, 'attention');
}
// An action that takes the last style of the set in use leaves no
// assignment that names it: Back, the start after a crash and Undo still
// give the desktop its set, but not once another set is in use.
{
    const settings = new Gio.Settings({schema_id: 'org.gnome.shell.extensions.simple-taskbar'});
    const ref = 'user:one';
    const id = 'taskbar-bar-normal';
    const shadow = {color: 'rgb(0,0,0)', transparency: 0, size: 2, spread: 0, offset: 1, angle: 180};
    const stored = () => parseLibrary(settings.get_string('style-library'));
    const active = () => setInUse(settings, stored())?.ref;
    const write = set => {
        settings.set_string('style-library', serializeLibrary(putSet(stored(), ref, set)));
        writeAssignments(settings, setAssignments(ref, librarySet(stored(), ref)));
    };
    const start = () => {
        write({...newSet('One'), styles: {[id]: {...newStyle(), shadow}}});
        const set = librarySet(stored(), ref);
        const plan = planEverywhere(set, 'shadows', {fields: shadows});
        previewEverywhere(settings, ref, 'shadows', plan);
        write({...set, styles: plan.styles});
        equal(Object.keys(settings.get_value('style-assignments').deepUnpack()), [], 'emptied set');
        equal(active(), ref, 'the emptied set is still in use');
    };
    const back = () => librarySet(stored(), ref).styles[id]?.shadow?.size;
    for (const pending of [true, false]) {
        start();
        if (!pending)
            applyEverywhere(settings);
        undoEverywhere(settings, pending);
        equal([back(), active(), settings.get_value('style-assignments').deepUnpack().taskbar], [2, ref, `${ref}/${id}`],
            pending ? 'Back' : 'Undo');
    }
    start();
    const other = setAssignments('builtin:darkAcrylic', librarySet(stored(), 'builtin:darkAcrylic'));
    writeAssignments(settings, other);
    undoEverywhere(settings, true);
    equal([back(), active()], [2, 'builtin:darkAcrylic'], 'Back after a switch to another set');
    start();
    applyEverywhere(settings);
    settings.set_string('style-library', serializeLibrary(putSet(stored(), 'user:two', newSet('Two'))));
    applyPreviewedSet(settings, 'user:two', false);
    undoEverywhere(settings);
    equal([back(), active()], [2, undefined], 'Undo after another set without styles was applied');

    // A damaged record ends at the start; what can be read goes back.
    write({...newSet('One'), styles: {[id]: {...newStyle(), radius: 7, shadow}}});
    settings.set_string('style-everywhere', JSON.stringify({ref, action: 'radius', count: 1, pending: true, states: {
        [id]: {units: {radius: [null, {value: 7}], textAlign: [{value: null}, {value: {textHalign: null, textValign: null}}],
            shadow: [{value: null}, {value: shadow}], themeFields: [{}, {value: []}]}},
    }}));
    undoEverywhere(settings, true);
    const {radius, shadow: left} = librarySet(stored(), ref).styles[id];
    equal([radius, left, readEverywhere(settings)], [7, null, null], 'damaged record');
}
print('Change everywhere and undo preserve every shipped set and theme surfaces');
