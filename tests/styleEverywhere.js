// SPDX-License-Identifier: GPL-2.0-or-later
import {GROUP_STYLES, groupStyleFields} from '../src/shared/styleGroups.js';
import {effectiveStyle, unstyledFields} from '../src/shared/styleInheritance.js';
import {drawnPlaceStyle, styleFieldValue} from '../src/shared/stylePlaces.js';
import {
    INHERIT_FIELDS, exportSet, importSet, inheritableValue, librarySet, listSets, newSet, newStyle,
    parseLibrary, putSet, sameValue, serializeLibrary,
} from '../src/shared/styles.js';
import {chosenHighlightEffect} from '../src/shared/highlightEffects/index.js';
import {SURFACE_PLACES} from '../src/shared/surfaceEffectPlaces.js';
import {planEverywhere, undoStyles} from '../src/shared/styleEverywhere.js';

const library = parseLibrary('');
const original = serializeLibrary(library);
const effect = chosenHighlightEffect('mica');
const shadows = ['shadow', 'glow', 'iconShadow', 'textShadow'];
const look = ['background', 'border', 'radius', 'shadow', 'glow', 'iconShadow', 'text', 'font', 'blur', 'highlightEffect'];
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
    }
}
// A state a copy leaves alone keeps the theme's look over a parent that got a style.
{
    const bg = newStyle();
    bg.background.source = 'accent';
    const set = {...newSet('Copy'), styles: {'otherButtons-buttons-normal': bg}};
    const {styles} = planEverywhere(set, 'buttons', {source: 'otherButtons'}, () => 6);
    equal(effectiveStyle(styles, 'appButtons-buttons-normal').background.source, 'accent', 'copied background');
    equal(unstyledFields(effectiveStyle(styles, 'appButtons-buttons-attention')).has('background'), true, 'attention');
}
print('Change everywhere and undo preserve every shipped set and theme surfaces');
