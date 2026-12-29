// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// Per-field state inheritance as the Shell draws it (styleKeyBackend.js
// resolves the keys from styleInheritance.js:effectiveStyle and
// stylePlaces.js:drawnPlaceStyle), over every state with a parent and every
// field its editor shows (GROUP_STYLES x groupStyleFields):
// A. a field inherited from a styled state draws the value of that state;
// B. a field inherited from states without any style draws the look of the
//    theme for the state, as if the field had no style (user report
//    2026-12-22: a Hover with only its own corners lost the theme's hover
//    background and border);
// C. a field the state itself switched off still draws nothing (off means
//    off), also over states without a style.

import Gio from 'gi://Gio';

import {createRoutedSettings} from '../src/shared/routedSettings.js';
import {GROUP_STYLES, OPEN_STYLED_KEY, parentStyleId} from '../src/shared/styleGroupData.js';
import {groupStyleFields} from '../src/shared/styleGroups.js';
import {GRID_ALT_TAB_THEME_BORDER_KEY, PANEL_TRANSPARENCY_KEYS, STYLE_PLACES, drawnPlaceStyle} from '../src/shared/stylePlaces.js';
import {SURFACE_PLACES} from '../src/shared/surfaceEffectPlaces.js';
import {effectiveStyle, isUntouchedStyle} from '../src/shared/styleInheritance.js';
import {
    INHERIT_FIELDS,
    SET_PARTS_REVISION,
    applySet,
    builtinSetRef,
    inheritableValue,
    librarySet,
    newStyle,
    normalizeSet,
    parseLibrary,
    setInheritableValue,
} from '../src/shared/styles.js';

function assert(condition, message) {
    if (!condition)
        throw new Error(message);
}

const schema = 'org.gnome.shell.extensions.simple-taskbar';
const settings = createRoutedSettings(new Gio.Settings({schema_id: schema}),
    new Gio.Settings({schema_id: `${schema}.legacy`}));

// The keys and the overridden settings the Shell draws a set with.
function resolve(styles) {
    const set = normalizeSet({name: 'Inheritance', partsRevision: SET_PARTS_REVISION, styles});
    settings.set_string('style-library', JSON.stringify({version: 2, sets: {test: set}}));
    applySet(settings, 'user:test', set);
    const [values, overrides] = settings._styleKeys._resolve();
    return new Map([...values, ...[...overrides].map(([key, value]) => [`override ${key}`, value])]
        .map(([key, value]) => [key, JSON.stringify(value)]));
}

// A style with the given own fields; with `inherit`, every other field
// comes from the state it inherits from, as the editor stores it.
function style(fields, {inherit = true} = {}) {
    const result = newStyle('');
    for (const [field, value] of Object.entries(fields))
        setInheritableValue(result, field, value);
    const inherited = INHERIT_FIELDS.filter(field => !(field in fields));
    if (inherit && inherited.length)
        result.inherit = inherited;
    return result;
}

const EFFECT = {color: 'rgb(255,0,255)', transparency: 0, size: 4, spread: 6, offset: 3, angle: 90};
// A value of each field that differs from a new style's, and the editor rows
// that show it (groupStyleFields).
const FIELDS = {
    background: [['hasBg', 'bg', 'bgSource', 'transparency', 'bgAlpha'], {source: 'custom', color: 'rgb(10,20,200)',
        transparency: 20, gradient: {enabled: true, source: 'custom', color: 'rgb(200,20,10)', angle: 90, midpoint: 50}}],
    border: [['hasBorder', 'border', 'borderWidth', 'borderAlpha'],
        {source: 'custom', color: 'rgb(0,220,0)', width: 3, transparency: 10}],
    text: [['hasText', 'text', 'themeTextTransparency'], {source: 'custom', color: 'rgb(255,0,0)', transparency: 0}],
    font: [['font', 'fontFace', 'fontSize'], {family: 'Serif', size: 19, weight: 700, italic: true}],
    textAlign: [['textHalign', 'textValign'], {textHalign: 'right', textValign: 'bottom'}],
    blur: [['blurEnabled'], {enabled: true, radius: 7, mode: 'static'}],
    radius: [['radius'], 17],
    padding: [['padding'], {top: 9, right: 8, bottom: 7, left: 6}],
    margin: [['margin'], {top: 2, right: 3, bottom: 4, left: 5}],
    iconSize: [['iconSize'], 40],
    shadow: [['shadow'], EFFECT],
    glow: [['glow'], EFFECT],
    iconShadow: [['iconShadow'], EFFECT],
    textShadow: [['textShadow'], EFFECT],
    highlightEffect: [['highlightEffect'], {id: 'liquid-glass', options: {}}],
};
const SHAPE_FIELDS = ['radius', 'padding', 'margin', 'iconSize'];
// The fields with an off switch, and the key fields that say whether one of
// them draws.
const SWITCHED = ['background', 'border', 'text', 'blur', 'shadow', 'glow', 'iconShadow', 'textShadow',
    'highlightEffect'];

// The style field a key field of a place draws.
const KEY_FIELDS = {
    background: ['hasBg', 'customSource', 'dominantSource', 'bgSource', 'gradientSource', 'angle', 'midpoint', 'bg',
        'bgAlpha', 'hasGradient', 'gradient', 'direction', 'transparency', 'opacity'],
    border: ['hasBorder', 'hasBorderColor', 'borderSource', 'border', 'borderTransparency', 'borderAlpha',
        'borderWidth'],
    text: ['hasText', 'themeTextTransparency', 'text'],
    font: ['font', 'hasFontFace', 'fontFace', 'hasFontSize', 'fontSize'],
    textAlign: ['textAlign'],
    blur: ['blurEnabled', 'blurRadius', 'blurMode'],
    radius: ['radius'],
    padding: ['padding', 'barPadding'],
    margin: ['margin'],
    iconSize: ['iconSize'],
    shadow: ['shadow'],
    glow: ['glow'],
    iconShadow: ['iconShadow'],
    textShadow: ['textShadow'],
    highlightEffect: ['highlightEffect'],
};
const OWNER = new Map(Object.entries(KEY_FIELDS).flatMap(([owner, names]) => names.map(name => [name, owner])));
const placeOf = new Map(STYLE_PLACES.map(place => [place.id, place]));

// The keys of the places of a state with the style field each draws.
function stateKeys(id) {
    const entry = GROUP_STYLES.find(candidate => candidate.id === id);
    return entry.places.flatMap(placeId => (placeOf.get(placeId)?.entries ?? [])
        .map(([key, field]) => [key, field.replace(/^(element|own):/, '')]));
}

const shownFields = id => {
    const rows = groupStyleFields(id);
    return Object.keys(FIELDS).filter(field => FIELDS[field][0].some(row => rows.has(row)));
};

// The nearest state a state inherits from whose editor shows the field.
function holder(id, field) {
    let parent = parentStyleId(id);
    while (parentStyleId(parent) && !shownFields(parent).includes(field))
        parent = parentStyleId(parent);
    return parent;
}

function differences(got, expected, keys) {
    return keys.filter(key => got.get(key) !== expected.get(key))
        .map(key => `${key}: ${got.get(key)} (expected ${expected.get(key)})`);
}

// The bars keep following the windows while Window touching has a style; a
// touched look that keeps the bar's transparency gives the same level
// touched or not.
const BAR_DYNAMIC_KEYS = Object.values(PANEL_TRANSPARENCY_KEYS).flatMap(keys =>
    [keys.dynamicLevel, `override ${keys.dynamic}`]);

// Every key of a field, in any place.
const MARKER_KEYS = Object.fromEntries(SHAPE_FIELDS.map(field => [field, new Set(STYLE_PLACES.flatMap(place =>
    place.entries.filter(([, name]) => OWNER.get(name.replace(/^(element|own):/, '')) === field)
        .map(([key]) => key)))]));

const empty = resolve({});
const failures = [];
let checks = 0;
const check = (problems, what) => {
    checks++;
    if (problems.length)
        failures.push(`${what}: ${problems.slice(0, 4).join('; ')}`);
};

for (const {id} of GROUP_STYLES.filter(entry => parentStyleId(entry.id))) {
    const fields = shownFields(id);
    if (!fields.length)
        continue;
    const keys = stateKeys(id);
    const shape = SHAPE_FIELDS.find(field => fields.includes(field));
    const look = ['text', 'background', 'border'].find(field => fields.includes(field));

    // A. Each field held by the nearest styled state that shows it, the
    // states between inheriting it, against the child holding it itself.
    for (const marker of [shape ?? look ?? fields[0]]) {
        const parents = {};
        for (const field of fields.filter(name => name !== marker)) {
            const at = holder(id, field);
            parents[at] = {...parents[at], [field]: FIELDS[field][1]};
        }
        const styles = Object.fromEntries(Object.entries(parents).map(([at, own]) =>
            [at, style(own, {inherit: Boolean(parentStyleId(at))})]));
        for (let at = parentStyleId(id); at; at = parentStyleId(at))
            styles[at] ??= style({}, {inherit: true});
        // A state that inherits every field has no style; give it one of
        // its own that changes nothing drawn.
        const inherited = resolve({...styles, [id]: style({[marker]: FIELDS[marker][1]})});
        const own = {...Object.fromEntries(fields.map(field => [field, FIELDS[field][1]]))};
        const explicit = resolve({...styles, [id]: style(own)});
        check(differences(inherited, explicit, keys.map(([key]) => key)), `${id} inherits from styled states`);
    }

    // B. Every field but one inherited from states without any style draws
    // as without a style: with a corner (or padding, …) of its own every
    // key but that field's is the empty set's; with a look field of its
    // own the keys of every other field are.
    for (const marker of [shape, look].filter(Boolean)) {
        const got = resolve({[id]: style({[marker]: FIELDS[marker][1]})});
        // The states below inherit the marker too.
        const compared = marker === shape
            ? [...empty.keys()].filter(key => !MARKER_KEYS[marker].has(key) && !BAR_DYNAMIC_KEYS.includes(key) &&
                key !== OPEN_STYLED_KEY)
            : keys.filter(([, name]) => OWNER.has(name) && OWNER.get(name) !== marker).map(([key]) => key);
        check(differences(got, empty, compared), `${id} with an own ${marker} over states without a style`);
        if (marker === shape && id.endsWith('-touched')) {
            const bar = PANEL_TRANSPARENCY_KEYS[id.startsWith('dock-') ? 'dock-' : ''];
            check(got.get(bar.dynamicLevel) === empty.get(bar.level) && got.get(bar.level) === empty.get(bar.level)
                ? [] : [`${bar.level} ${got.get(bar.level)}, ${bar.dynamicLevel} ${got.get(bar.dynamicLevel)}`],
            `${id} keeps the bar's transparency`);
        }
    }

    // C. A field the state switched off itself draws nothing over states
    // without a style, as in a style that holds every field itself. A
    // Border off is checked over an inherited Background, the Background
    // off on its own.
    const switched = SWITCHED.filter(field => fields.includes(field));
    const marker = shape ?? 'font';
    for (const off of [switched.filter(field => field !== 'background'), switched.filter(field => field === 'background')]) {
        if (!off.length || (marker === 'font' && !fields.includes('font')))
            continue;
        const own = {[marker]: FIELDS[marker][1],
            ...Object.fromEntries(off.map(field => [field, inheritableValue(newStyle(''), field)]))};
        const got = resolve({[id]: style(own)});
        const whole = resolve({[id]: style(own, {inherit: false})});
        const compared = keys.filter(([key, name]) => off.includes(OWNER.get(name)) ||
            (/assigned|style-override|custom-enabled$/.test(key) && off.some(field => ['background', 'border'].includes(field))))
            .map(([key]) => key);
        check(differences(got, whole, compared), `${id} with ${off.join(', ')} switched off over states without a style`);
    }
}

// The Alt-Tab hover card keeps the stylesheet's accent border only for a
// Border it takes from states without a style.
const altTabBorder = styles => resolve(styles).get(GRID_ALT_TAB_THEME_BORDER_KEY);
assert(altTabBorder({}) === 'true', 'An unstyled Alt-Tab hover card keeps the theme border');
assert(altTabBorder({'altTab-cards-hover': style({radius: 4})}) === 'true',
    'A Border from states without a style keeps the theme border');
assert(altTabBorder({'altTab-cards-hover': style({radius: 4, border: newStyle('').border})}) === 'false',
    'A Border switched off draws no theme border');
assert(altTabBorder({'altTab-cards-normal': style({radius: 2}, {inherit: false}),
    'altTab-cards-hover': style({radius: 4})}) === 'false', 'A Border off inherited from a styled state draws none');

// A parent whose style holds only options draws the theme look, and so do
// the look fields a state inherits from it.
const closeHover = resolve({'altTab-closeButtons-normal': {options: {'grid-alt-tab-close-button-visible': true}},
    'altTab-closeButtons-hover': style({radius: 4})});
assert(closeHover.get('element-alt-tab-close-button-hover-assigned') === 'false' &&
    closeHover.get('element-alt-tab-close-button-hover-bg-source') === '"theme"',
'A hover with its own corners over a Normal of only options keeps the theme look');

// The hovered or selected window card draws the text of its style, so its
// editor shows the text rows and the checks above reach them.
for (const id of ['altTab-cards-hover', 'windowPopups-cards-hover']) {
    assert(['text', 'font', 'textAlign'].every(field => shownFields(id).includes(field)),
        `${id} shows no text, font or alignment`);
}

// Fix list F26 (2026-12-24): a bar or popup whose style draws only a
// surface effect, Background off, draws no background over the effect.
// The bar drew its theme colour at transparency 0 over it.
{
    const effectOnly = normalizeSet({name: 'Effect', partsRevision: SET_PARTS_REVISION,
        styles: {'taskbar-bar-normal': {highlightEffect: {id: 'acrylic', options: {}}}}}).styles['taskbar-bar-normal'];
    for (const placeId of SURFACE_PLACES) {
        checks++;
        const {background} = drawnPlaceStyle(placeId, effectOnly);
        if (background.source === 'theme' || background.transparency !== 100)
            failures.push(`${placeId} with a surface effect and Background off draws ${JSON.stringify(background)}`);
    }
    const bar = resolve({'taskbar-bar-normal': {highlightEffect: {id: 'acrylic', options: {}}}});
    checks++;
    if (bar.get('transparency-enabled') !== 'true' || bar.get('transparency-level') !== '100')
        failures.push(`The bar with only a surface effect draws transparency ${bar.get('transparency-enabled')} ` +
            `${bar.get('transparency-level')}`);
}

// Fix list F24 (2026-12-24): the bars show the Transparency row of their
// Background, as the other parts do, in each state.
for (const id of ['taskbar-bar-normal', 'taskbar-bar-touched', 'dock-bar-normal', 'dock-bar-touched']) {
    checks++;
    if (!groupStyleFields(id).has('transparency'))
        failures.push(`${id} shows no Transparency row`);
}

// Fix list F3 (2026-12-24, narrowed by the coordinator after the user rule
// of 2026-12-21: "if background is turned off then it should be
// transparent"). A style is untouched, and draws the theme look, only when
// no field is on and its Background and Border hold what a new style's
// hold. A Background or Border switched off with a colour parked keeps
// the state styled, and every state inheriting from it; a Text Color
// parked alone does not.
for (const {id} of GROUP_STYLES) {
    const children = GROUP_STYLES.filter(other => parentStyleId(other.id) === id).map(other => other.id);
    for (const [name, fields, expected] of [
        ['Background parked', {background: {source: 'theme', color: 'rgb(255,0,0)'}}, false],
        ['Border parked', {border: {source: 'theme', color: 'rgb(255,0,0)', width: 3}}, false],
        ['Text Color parked', {text: {source: 'theme', color: 'rgb(255,0,0)'}}, true],
    ]) {
        const styles = normalizeSet({name: 'Parked', partsRevision: SET_PARTS_REVISION, styles: {
            [id]: style(fields, {inherit: false}),
            ...Object.fromEntries(children.map(child => [child, style({})])),
        }}).styles;
        // A part that keeps no such field (Progress) drops the style.
        if (!styles[id])
            continue;
        for (const styleId of [id, ...children]) {
            checks++;
            const drawn = effectiveStyle(styles, styleId);
            if (Boolean(drawn && !isUntouchedStyle(drawn)) === expected)
                failures.push(`${styleId} with ${name} in ${id} counts as ${expected ? 'styled' : 'untouched'}`);
        }
    }
}

// Fix list F28 (2026-12-24): Window touching behaves as Normal. Its last
// switch off draws as without a style, Dynamic Transparency included, where
// nothing is parked in Background or Border (a parked Text Color is not
// enough to style it). Background off with a colour parked draws nothing,
// in Window touching as in Normal: one stored state, one picture.
{
    const none = resolve({});
    const textParked = resolve({'taskbar-bar-touched': {text: {source: 'theme', color: 'rgb(255,0,0)'}}});
    for (const [key, value] of none) {
        checks++;
        if (textParked.get(key) !== value)
            failures.push(`Window touching with only a Text Color parked gives ${key} ${textParked.get(key)}, ` +
                `no style ${value}`);
    }
    const parked = {border: {source: 'theme', color: 'rgb(255,220,0)', width: 2},
        background: {source: 'theme', color: 'rgb(10,10,10)'}};
    const touched = resolve({'taskbar-bar-touched': parked});
    const normal = resolve({'taskbar-bar-normal': parked});
    for (const key of ['touched-custom-panel-color-enabled', 'touched-custom-panel-color',
        'touched-custom-panel-color-light', 'transparency-level']) {
        checks++;
        if (touched.get(key) !== normal.get(key))
            failures.push(`Window touching with Background off and a colour parked gives ${key} ` +
                `${touched.get(key)}, Normal ${normal.get(key)}`);
    }
    checks++;
    if (touched.get('transparency-level') !== '100' || touched.get('override transparency-on-unmaximized') !== 'true')
        failures.push(`Window touching with Background off and a colour parked draws transparency ` +
            `${touched.get('transparency-level')} ${touched.get('override transparency-on-unmaximized')}`);
}

// A state that inherits every field and holds only parked option values
// (a section switched off, styleOptionRows.js:ownValuesRow) keeps its style
// in the set, so the values come back when the section is switched on, and
// draws exactly as without a style, alone and under Dark Acrylic.
{
    const darkAcrylic = librarySet(parseLibrary(''), builtinSetRef('darkAcrylic')).styles;
    const parked = {...newStyle(''), inherit: [...INHERIT_FIELDS], parkedOptions: {'running-indicator-size': 7}};
    for (const {id} of GROUP_STYLES.filter(entry => parentStyleId(entry.id))) {
        const base = Object.fromEntries(Object.entries(darkAcrylic).filter(([key]) => key !== id));
        for (const [name, styles] of [['no style', {}], ['Dark Acrylic', base]]) {
            const kept = normalizeSet({name: 'Parked', partsRevision: SET_PARTS_REVISION,
                styles: {...styles, [id]: parked}}).styles[id];
            checks++;
            if (kept?.parkedOptions?.['running-indicator-size'] !== 7)
                failures.push(`${id} under ${name}: a style with only parked options was dropped`);
            const without = resolve(styles);
            const withParked = resolve({...styles, [id]: parked});
            for (const [key, value] of without) {
                checks++;
                if (withParked.get(key) !== value)
                    failures.push(`${id} under ${name} with only parked options gives ${key} ` +
                        `${withParked.get(key)}, without a style ${value}`);
            }
        }
    }
}

assert(!failures.length, `${failures.length} of ${checks} inheritance checks failed:\n${failures.join('\n')}`);
globalThis.print(`PASS stateInheritance (${checks} checks)`);
