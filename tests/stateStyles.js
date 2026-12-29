// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The Focused hover and Open states: a focused application button under the
// pointer draws the Focused hover style, and a Start button with its menu open
// or a folder with its popup open the Open style.
// While a set leaves them unstyled they inherit the look each drew before:
// Hover, and Pressed for a panel button, which opens its menu on press.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {createRoutedSettings} from '../src/shared/routedSettings.js';
import {customHighlightLook} from '../src/shared/highlightSettings.js';
import {HighlightScopeSettings} from '../src/shared/highlightScopeSettings.js';
import {HIGHLIGHT_STATE_PREFIXES, HIGHLIGHT_STYLE_SCOPES, highlightStateKeys} from '../src/shared/highlightStyleScopes.js';
import {GROUP_STYLES, STYLE_STATES} from '../src/shared/styleGroupData.js';
import {elementText} from '../src/shared/elementStyle.js';
import {parentStyleId} from '../src/shared/styleInheritance.js';
import {fadedLayerOpacity} from '../src/shared/layerFade.js';
import {readHighlightEffect} from '../src/shared/highlightEffects/index.js';
import {readEffect} from '../src/shared/styleEffects.js';
import {SURFACE_KEYS, parseColor, resolveSurface} from '../src/shared/surfaceStyle.js';
import {INDICATOR_OPACITY_KEYS, STYLE_PLACES} from '../src/shared/stylePlaces.js';
import {SURFACE_EFFECT_KEYS} from '../src/shared/surfaceEffectPlaces.js';
import {
    COLOR_SOURCE,
    SET_PARTS_REVISION,
    STYLE_LIBRARY_KEY,
    addSet,
    applySet,
    librarySet,
    normalizeStyle,
    parseLibrary,
    serializeLibrary,
} from '../src/shared/styles.js';

function assert(condition, message) {
    if (!condition)
        throw new Error(message);
}

// 1. The states exist, with their titles, and inherit the look each drew
// before: Hover, and Pressed in a part without Running (the panel buttons).
// The other buttons have no Open state: an open menu draws their Menu open
// state or the theme (N8, styleGroupData.js:scopeHighlightStates).
assert(STYLE_STATES.focusedHover === 'Focused hover' && STYLE_STATES.open === 'Open',
    `The new states are titled ${STYLE_STATES.focusedHover} and ${STYLE_STATES.open}`);
const stateIds = state => GROUP_STYLES.filter(entry => entry.state === state).map(entry => entry.id);
assert(stateIds('focusedHover').join() === 'appButtons-buttons-focusedHover,appPopups-items-focusedHover',
    `Focused hover is a state of ${stateIds('focusedHover')}`);
assert(stateIds('open').join() === 'appButtons-buttons-open',
    `Open is a state of ${stateIds('open')}`);
const parents = Object.fromEntries([...stateIds('focusedHover'), ...stateIds('open')]
    .map(id => [id, parentStyleId(id)]));
assert(JSON.stringify(parents) === JSON.stringify({
    'appButtons-buttons-focusedHover': 'appButtons-buttons-hover',
    'appPopups-items-focusedHover': 'appPopups-items-hover',
    'appButtons-buttons-open': 'appButtons-buttons-hover',
}), `The new states inherit from ${JSON.stringify(parents)}`);

// 2. Each new place has the fields of its Hover sibling, the surface effect
// included, so the state draws everything the hover look draws. The shape
// fields (radius, padding) go with the first place of each state
// (styleStateKeys.js), so they are left out.
const SHAPE_FIELDS = ['radius', 'padding', 'margin', 'iconSize'];
const placeFields = id => {
    const place = STYLE_PLACES.find(entry => entry.id === id);
    assert(place, `No place ${id}`);
    return [...new Set(place.entries.map(([, field]) => field))]
        .filter(field => !SHAPE_FIELDS.includes(field)).sort().join();
};
for (const [id, hover] of [
    ['highlightFocusHover', 'highlightHover'],
    ['defaultPanelHighlightFocusHover', 'defaultPanelHighlightHover'],
    ['folderPopupHighlightFocusHover', 'folderPopupHighlightHover'],
    ...['startButton', 'clock', 'system', 'tray', 'folderMenu'].map(scope =>
        [`${scope}HighlightOpen`, `${scope}HighlightHover`]),
]) {
    assert(placeFields(id) === placeFields(hover), `${id} has the fields ${placeFields(id)}, ` +
        `${hover} ${placeFields(hover)}`);
    assert(Boolean(SURFACE_EFFECT_KEYS[id]) === Boolean(SURFACE_EFFECT_KEYS[hover]),
        `${id} and ${hover} differ in having a surface effect`);
}

// 3. A set styling the new states draws them, and while it leaves them
// unstyled they draw the style of the state they inherit from. A set still
// holding the retired Open style of the other buttons (an older copy of an
// Original set) draws their Pressed style there: the style is dropped.
const schema = 'org.gnome.shell.extensions.simple-taskbar';
const settings = createRoutedSettings(new Gio.Settings({schema_id: schema}),
    new Gio.Settings({schema_id: `${schema}.legacy`}));
const flush = () => {
    const context = GLib.MainContext.default();
    while (context.pending())
        context.iteration(false);
};
const fill = red => normalizeStyle({
    background: {source: COLOR_SOURCE.CUSTOM, color: `rgb(${red},0,0)`, transparency: 50},
});
function apply(styles, partsRevision = undefined) {
    const set = {name: 'States', partsRevision, styles};
    const {library, ref} = addSet(parseLibrary(settings.get_string(STYLE_LIBRARY_KEY)), set);
    settings.set_string(STYLE_LIBRARY_KEY, serializeLibrary(library));
    applySet(settings, ref, librarySet(library, ref));
    flush();
}
// The red channel of the style a look draws, or null for none of its own.
const drawnRed = look => look.exact ? Number(/rgba?\((\d+),/.exec(look.style)?.[1]) : null;
const scoped = scope => new HighlightScopeSettings(settings, HIGHLIGHT_STYLE_SCOPES[scope]);
const looks = () => ({
    hover: drawnRed(customHighlightLook(settings, {hovered: true, focused: false})),
    focusedHover: drawnRed(customHighlightLook(settings, {hovered: true, focused: true})),
    focusedPressed: drawnRed(customHighlightLook(settings, {hovered: true, focused: true, pressed: true})),
    folderItem: drawnRed(customHighlightLook(scoped('folderPopup'), {hovered: true, focused: true})),
    startOpen: drawnRed(customHighlightLook(scoped('startButton'),
        {hovered: true, focused: false, panelButton: true, open: true})),
    ...Object.fromEntries(['clock', 'system', 'tray', 'folderMenu'].map(scope => [`${scope}Open`,
        drawnRed(customHighlightLook(scoped(scope),
            {hovered: false, focused: true, panelButton: true, openState: 'pressed'}))])),
});
const expectLooks = (expected, what) => {
    const drawn = looks();
    assert(JSON.stringify(drawn) === JSON.stringify(expected),
        `${what}: drawn ${JSON.stringify(drawn)}, expected ${JSON.stringify(expected)}`);
};

apply({
    'appButtons-buttons-hover': fill(10),
    'appButtons-buttons-pressed': fill(15),
    'appButtons-buttons-focusedHover': fill(20),
    'appButtons-buttons-open': fill(30),
    'otherButtons-buttons-hover': fill(35),
    'otherButtons-buttons-pressed': fill(40),
    'otherButtons-buttons-open': fill(50),
    'appPopups-items-hover': fill(60),
    'appPopups-items-focusedHover': fill(70),
});
expectLooks({hover: 10, focusedHover: 20, focusedPressed: 15, folderItem: 70, startOpen: 30,
    clockOpen: 40, systemOpen: 40, trayOpen: 40, folderMenuOpen: 40}, 'A set styling the new states');

apply({
    'appButtons-buttons-hover': fill(10),
    'appButtons-buttons-pressed': fill(15),
    'otherButtons-buttons-hover': fill(35),
    'otherButtons-buttons-pressed': fill(40),
    'appPopups-items-hover': fill(60),
});
expectLooks({hover: 10, focusedHover: 10, focusedPressed: 15, folderItem: 60, startOpen: 10,
    clockOpen: 40, systemOpen: 40, trayOpen: 40, folderMenuOpen: 40}, 'A set leaving them unstyled');

// 4. Every highlight answers the keys of every state, also of one it never
// shows: a highlight reads them all (highlightSettings.js:highlightFades),
// and a scope the keys of the application icons.
for (const key of HIGHLIGHT_STATE_PREFIXES.flatMap(highlightStateKeys)) {
    try {
        settings.get_value(key);
    } catch (error) {
        throw new Error(`The state key ${key} cannot be read: ${error.message}`);
    }
}

// 5. The color None paints nothing and leaves the rest of the element: a
// border, a blur and a surface effect still draw, and a gradient with one
// end None fades into nothing in the color of the other. A text of None has
// no letters, and its shadow is drawn by the extension.
const none = {source: 'none'};
const mica = {id: 'mica', options: {}};
apply({
    'taskbar-bar-normal': {background: none, highlightEffect: mica, blur: {enabled: true, radius: 20},
        border: {source: 'custom', color: 'rgb(1,2,3)'}},
    'otherButtons-buttons-normal': {background: {source: 'custom', color: 'rgb(10,20,30)',
        gradient: {enabled: true, ...none}}, text: none, border: none, textShadow: {color: 'rgb(0,0,0)', size: 0}},
});
const key = name => settings.get_value(name).recursiveUnpack();
const bar = resolveSurface(settings, SURFACE_KEYS.taskbar, {fallback: null});
const {places: [clock]} = GROUP_STYLES.find(({id}) => id === 'otherButtons-buttons-normal');
const text = Object.fromEntries(STYLE_PLACES.find(({id}) => id === clock).entries
    .map(([name, field]) => [field.replace('element:', ''), key(name)]));
assert(bar.start[3] === 0 && bar.blur.enabled && bar.blur.opacity === 1 &&
    readHighlightEffect(key(SURFACE_EFFECT_KEYS.taskbar))?.definition.id === 'mica',
    `A bar of the color None draws ${JSON.stringify(bar)}`);
assert(parseColor(text.gradient).join() === '10,20,30,0' && parseColor(text.border)[3] === 0 &&
    parseColor(text.text)[3] === 0 && readEffect(text.textShadow)?.outlined === true,
    `A clock of None colors holds ${JSON.stringify(text)}`);

// 6. The border of Icon Dominant of a full Open style takes the color of the
// icon on the Start button too; one kept only on its highlight (startOnly)
// draws the stored color with its alpha. Hover and Pressed take the color of
// the icon as well, also where Pressed or an open button draws Hover.
const startLook = (state, startOnly, drawn = state) => {
    apply({[`appButtons-buttons-${state}`]: {startOnly, background: {source: 'custom', color: 'rgb(1,2,3)'},
        border: {source: 'dominant', color: 'rgba(255,0,0,0.2)', colorTransparency: 50, width: 3}}}, SET_PARTS_REVISION);
    return customHighlightLook(scoped('startButton'), {hovered: true, panelButton: true, open: drawn === 'open',
        pressed: drawn === 'pressed', dominant: () => [0, 0, 255, 1]}).style;
};
const iconBorder = 'rgba(0, 0, 255, 0.500)';
for (const [border, ...look] of [[iconBorder, 'open', false], ['rgba(255, 0, 0, 0.200)', 'open', true],
    [iconBorder, 'hover'], [iconBorder, 'pressed'], [iconBorder, 'hover', false, 'pressed'],
    [iconBorder, 'hover', false, 'open']]) {
    const style = startLook(...look);
    assert(style.includes(`border-color: ${border}`) && style.includes('border-width: 3px'),
        `A Start button (${look.join()}) draws ${style}`);
}

// 7. Transparency fades a background as one piece: over what is behind it,
// each layer shows as much as in the whole background, times the opacity.
for (const [color, over] of [[none, 0.5], [{source: 'custom', color: 'rgba(1,2,3,0.6)'}, 0.3], [none, 1]]) {
    apply({'taskbar-bar-normal': {background: {...color, transparency: 100 - over * 100},
        highlightEffect: {...mica, options: {tintStrength: 100}}, blur: {enabled: true, radius: 20}}},
    SET_PARTS_REVISION);
    const fill = resolveSurface(settings, SURFACE_KEYS.taskbar, {fallback: null, opacity: over}).start[3];
    const {opacity} = readHighlightEffect(key(SURFACE_EFFECT_KEYS.taskbar));
    const effect = 0.8 * fadedLayerOpacity(opacity.over, opacity.alphas[0]);
    const blur = key('native-blur-opacity') / 100;
    const picked = fill / over;
    const drawn = [fill, effect * (1 - fill), blur * (1 - effect) * (1 - fill)];
    const whole = [picked, 0.8 * (1 - picked), 0.2 * (1 - picked)];
    assert(drawn.every((share, index) => Math.abs(share - over * whole[index]) < 0.005),
        `A background at ${over} draws the shares ${drawn} of ${whole}`);
}

// 8. A color of Icon Dominant takes its own Color transparency and the
// Transparency of the part, as an indicator and as a text.
const faded = {source: 'dominant', color: 'rgb(9,9,9)', colorTransparency: 50, transparency: 40};
apply({'appButtons-indicators-running': {background: faded}, 'otherButtons-buttons-normal': {text: faded}},
    SET_PARTS_REVISION);
const drawnFades = [key(INDICATOR_OPACITY_KEYS.running), elementText(settings, clock, () => [1, 2, 3, 1]).color[3]];
assert(drawnFades.join() === '30,0.3', `Icon Dominant at 50 and 40 % draws ${drawnFades}`);

settings.destroy();
globalThis.print('PASS stateStyles');
