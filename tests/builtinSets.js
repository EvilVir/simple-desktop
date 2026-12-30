// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The built-in sets made in tools/builtin-sets.js: what ships is what the
// generator writes, the rules both sets keep
// (.agents/knowledge/design.md), readable text on every background with
// every accent colour, and that going from any built-in set to any other
// leaves nothing of the first behind.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {ORIGINAL_SETS} from '../src/shared/builtinOriginalSets.js';
import {barPadding} from '../src/shared/barShape.js';
import {CHOSEN_SIZE_KEYS} from '../src/shared/chosenSizes.js';
import {drawsSurfaceEffect} from '../src/shared/builtinSetUpgrade.js';
import {BUILTIN_SETS} from '../src/shared/builtinStyleSets.js';
import {createRoutedSettings} from '../src/shared/routedSettings.js';
import {GROUP_STYLES, parentStyleId} from '../src/shared/styleGroupData.js';
import {groupStyleFields} from '../src/shared/styleGroups.js';
import {effectiveStyle} from '../src/shared/styleInheritance.js';
import {highlightEffectText} from '../src/shared/highlightEffects/index.js';
import {accentColor, styleFieldValue} from '../src/shared/stylePlaces.js';
import {
    COLOR_SOURCE,
    INHERIT_FIELDS,
    SET_PARTS_REVISION,
    WHOLE_BACKGROUND_REVISION,
    applySet,
    builtinSetRef,
    captureSettings,
    inheritableValue,
    isBuiltinSetChanged,
    isCarriedKey,
    isSetInUse,
    librarySet,
    listSets,
    newStyle,
    normalizeSet,
    parseLibrary,
    sameValue,
} from '../src/shared/styles.js';
import {parseColor} from '../src/shared/surfaceStyle.js';
import {DESIGNS} from '../tools/builtin-sets.js';
import {generatedSource} from '../tools/generate-builtin-sets.js';
import {assertNoFolderTile} from './folderIconTile.js';

function assert(condition, message) {
    if (!condition)
        throw new Error(message);
}

const NAMES = {
    darkAcrylic: 'Dark Acrylic', lightAcrylic: 'Light Acrylic',
};
const ORIGINAL_NAMES = {originalDark: 'Original Dark', originalLight: 'Original Light'};

// 1. The shipped file is the output of the generator, and the sets are
// listed in their order before the Original ones.
const [, shipped] = GLib.file_get_contents('src/shared/builtinStyleSets.js');
assert(new TextDecoder().decode(shipped) === generatedSource(),
    'src/shared/builtinStyleSets.js is not what tools/generate-builtin-sets.js writes');
const listed = listSets(parseLibrary('')).filter(entry => entry.builtin).map(entry => [entry.ref, entry.name]);
const expected = Object.entries({...NAMES, ...ORIGINAL_NAMES}).map(([id, name]) => [builtinSetRef(id), name]);
assert(sameValue(listed, expected), `The built-in sets are listed as ${JSON.stringify(listed)}`);

const SETS = Object.fromEntries(Object.entries(BUILTIN_SETS).map(([id, raw]) => [id, normalizeSet(raw)]));

// 2. Every set loads through normalizeSet without changes, keeps no values
// in fields that are off, and has no user items or panel mode. Dark Acrylic
// is the user's set value by value: without the values it holds in fields
// that are off, the user's own copy would count as changed.
const fresh = newStyle('');
for (const [id, set] of Object.entries(SETS)) {
    const raw = BUILTIN_SETS[id];
    assert(raw.partsRevision === SET_PARTS_REVISION, `${id} partsRevision is ${raw.partsRevision}`);
    assert(sameValue(normalizeSet(set), set), `${id} changed when passed through normalizeSet a second time`);
    assert(sameValue(Object.keys(raw.styles).sort(), Object.keys(set.styles).sort()) &&
        sameValue(raw.settings, set.settings), `${id} loses styles or settings through normalizeSet`);
    const own = Object.entries(set.settings).filter(([key, value]) =>
        !isCarriedKey(key) || /^(panel-mode|dock-mode|windows-xp-theme-enabled)$/.test(key) || value.includes('.desktop'));
    assert(!own.length, `${id} carries ${JSON.stringify(own)}`);
    for (const [styleId, style] of id === 'darkAcrylic' ? [] : Object.entries(set.styles)) {
        assert(style.background.source !== COLOR_SOURCE.THEME || sameValue(style.background, fresh.background),
            `${id} ${styleId} kept background fields while the background is off`);
        assert(style.background.gradient.enabled || sameValue(style.background.gradient, fresh.background.gradient),
            `${id} ${styleId} kept gradient fields while the gradient is off`);
        assert(style.border.source !== COLOR_SOURCE.THEME || sameValue(style.border, fresh.border),
            `${id} ${styleId} kept border fields while the border is off`);
    }
}

// 2a. A set stored while the Transparency of a Background faded only its
// colors draws the same after its one conversion, in every state, whatever
// it inherits: the ends of the fill, the blur and the surface effect. The
// designs are written in that meaning; a state with a blur of its own over
// an inherited Background is added.
{
    const old = {partsRevision: WHOLE_BACKGROUND_REVISION - 1};
    const oldSets = {
        ...Object.fromEntries(Object.entries(DESIGNS).map(([id, {styles}]) => [id, {...old, styles:
            Object.fromEntries(Object.entries(styles).map(([styleId, style]) => [styleId, parentStyleId(styleId)
                ? {...style, inherit: INHERIT_FIELDS.filter(field => !(field in style))} : style]))}])),
        ...Object.fromEntries(Object.entries(ORIGINAL_SETS).map(([id, set]) => [id, {...set, ...old}])),
        inherited: {...old, styles: {
            'otherButtons-buttons-normal': {background: {source: 'accent', transparency: 60,
                gradient: {enabled: true, color: 'rgba(9,8,7,0.5)'}}},
            'otherButtons-buttons-hover': {blur: {enabled: true, radius: 20},
                inherit: INHERIT_FIELDS.filter(field => field !== 'blur')},
        }},
    };
    const fields = ['bg', 'gradient'];
    // Colors are drawn with 8 bits of alpha, those of a key cut to them, and
    // the theme engine rounds a half down below 128. The alpha of a color of
    // an icon is not cut.
    const rounded = alpha => alpha < 127 ? Math.ceil(alpha - 0.5) : Math.round(alpha);
    const drawnAlpha = (color, transparency, icon) => icon ? Math.round((color[3] ?? 1) * (100 - transparency))
        : rounded(Number((Math.trunc((color[3] ?? 1) * 255 + 1e-6) / 255 * (1 - transparency / 100)).toFixed(3)) * 255);
    const fill = style => style.background.source === COLOR_SOURCE.THEME ? 'theme'
        : fields.slice(0, style.background.gradient.enabled ? 2 : 1).map(field => {
            const color = parseColor(styleFieldValue(style, field, ''));
            const {source} = field === 'bg' ? style.background : style.background.gradient;
            return [...color.slice(0, 3), drawnAlpha(color, style.background.transparency, source === 'dominant')].join();
        }).join(' ');
    let faded = 0;
    for (const [id, raw] of Object.entries(oldSets)) {
        const before = normalizeSet(raw, {wholeBackgrounds: false});
        const after = normalizeSet(raw);
        assert(sameValue(normalizeSet(after), after), `${id} was converted twice`);
        for (const styleId of Object.keys(before.styles)) {
            const [was, is] = [before, after].map(set => effectiveStyle(set.styles, styleId));
            assert(fill(was) === fill(is), `${id} ${styleId} drew ${fill(was)} and draws ${fill(is)}`);
            assert(styleFieldValue(is, 'highlightEffect') === highlightEffectText(was.highlightEffect),
                `${id} ${styleId} changes its surface effect`);
            faded += Number(was.background.transparency !== is.background.transparency);
        }
    }
    assert(faded > 0, 'No Background was converted');
}

// 3. Rules of every set (user decisions 2026-12-21 to 2026-12-28). The
// sizes are those of the user's Dark Acrylic: the bar follows its icons.
const SIZES = {'dock-min-icon-size': 30, 'icon-size': 32, 'panel-height': 45, 'panel-height-follow-icon-size': true,
    'tray-overflow-menu-icon-size': 20};
// The user's own size in Dark Acrylic (2026-12-30).
const DARK_SIZES = {...SIZES, 'tray-overflow-menu-icon-size': 18};
for (const [id, set] of Object.entries(SETS)) {
    const option = (styleId, key) => effectiveStyle(set.styles, styleId)?.options[key];
    // The folder icon shows only its member icons, the popup no names.
    assertNoFolderTile(id);
    for (const key of ['app-folder-popup-show-app-names', 'app-folder-popup-show-folder-name'])
        assert(option('appPopups-popups-normal', key) === false, `${id} shows names in folders (${key})`);
    // Icons normalized to one size, and no other sizes than the others.
    assert(option('appButtons-buttons-normal', 'normalize-icon-sizes') === true &&
        option('appPopups-popups-normal', 'app-folder-popup-normalize-icon-sizes') === true &&
        option('trayPopups-popups-normal', 'tray-overflow-menu-normalize-icon-sizes') === true,
    `${id} does not normalize icon sizes`);
    const sizes = Object.fromEntries(Object.values(set.styles).flatMap(style => Object.entries(style.options))
        .filter(([key]) => /(^|-)icon-size$|^(dock-)?panel-height/.test(key)));
    assert(sameValue(sizes, id === 'darkAcrylic' ? DARK_SIZES : SIZES), `${id} has the sizes ${JSON.stringify(sizes)}`);
    // The sizes of the tray menu (user decision 2026-12-29).
    const paddings = ['popups-normal', 'trayItems-normal'].map(part => set.styles[`trayPopups-${part}`].padding);
    assert(sameValue(paddings, [8, 6].map(side => ({top: side, right: side, bottom: side, left: side}))) &&
        option('trayPopups-popups-normal', 'tray-overflow-menu-spacing') === 12,
    `${id} has other sizes in the tray menu: ${JSON.stringify(paddings)}`);
    // One material: no blur where a surface effect can draw.
    for (const {id: styleId} of GROUP_STYLES.filter(entry => drawsSurfaceEffect(entry.id))) {
        assert(!effectiveStyle(set.styles, styleId)?.blur.enabled,
            `${id} ${styleId} blurs where it can draw a surface effect`);
    }
    // Alt-Tab titles sit on the left in every state of the card.
    for (const state of ['normal', 'hover', 'pressed', 'attention']) {
        const card = effectiveStyle(set.styles, `altTab-cards-${state}`);
        assert(card.textHalign === 'left' && card.textValign === 'center',
            `${id} Alt-Tab ${state} card aligns its title ${card.textHalign} ${card.textValign}`);
    }
    // The colours fit the theme of the panel.
    const theme = option('taskbar-bar-normal', 'panel-theme');
    assert(theme === (/[lL]ight/.test(id) ? 'light' : 'dark'), `${id} has the panel theme ${theme}`);
}
for (const [id, raw] of Object.entries(ORIGINAL_SETS)) {
    const options = Object.values(normalizeSet(raw).styles).flatMap(style => Object.keys(style.options));
    assert(!options.some(key => key.includes('normalize-icon-sizes')), `${id} normalizes icon sizes`);
}

// The focused application is marked, and the bar keeps its place: it does
// not float, with the applications in the middle.
for (const [id, set] of Object.entries(SETS)) {
    const {background, border} = effectiveStyle(set.styles, 'appButtons-buttons-active');
    assert([background, border].some(field => field.source !== COLOR_SOURCE.THEME && field.transparency < 100),
        `${id} draws nothing for the focused application`);
    assert(!('taskbar-floating' in set.settings), `${id} floats the bar`);
    const alignment = effectiveStyle(set.styles, 'appButtons-buttons-normal').options['app-alignment'];
    assert(alignment === 'center', `${id} aligns the applications ${alignment}`);
}

// 4. No state holds a field at the value of a new style while the state
// above draws one, unless it switches that field off.
for (const [id, set] of Object.entries(SETS)) {
    for (const styleId of set.order) {
        const parentId = parentStyleId(styleId);
        const parent = parentId && effectiveStyle(set.styles, parentId);
        if (!parent)
            continue;
        for (const field of INHERIT_FIELDS.filter(name => ['padding', 'margin', 'radius', 'text', 'font', 'textAlign'].includes(name))) {
            const style = set.styles[styleId];
            const value = inheritableValue(style, field);
            assert(style.inherit?.includes(field) || !sameValue(value, inheritableValue(fresh, field)) ||
                sameValue(value, inheritableValue(parent, field)),
            `${id} ${styleId} holds ${field} empty while ${parentId} draws ${JSON.stringify(inheritableValue(parent, field))}`);
        }
    }
}

// 5. Every text reaches WCAG 4.5:1 on every background it can stand on,
// composited over the wallpaper as the extension draws it (blur, luminosity,
// background or gradient, then the state on top), with each of the nine
// accent colours and any icon colour. Text in the colour of the theme is the
// one of the set's panel theme (stylesheet.css). Marks that are no text may
// fall short, as asked: the attention spark, and in Dark Acrylic the running
// dots in the colour of the icon.
// Every wallpaper lies between black and white.
const WALLPAPERS = [[0, 0, 0], [255, 255, 255]];
const ACCENTS = ['blue', 'teal', 'green', 'yellow', 'orange', 'red', 'pink', 'purple', 'slate'];
// Every icon colour lies between them too.
const ICON_COLORS = [[0, 0, 0, 1], [255, 255, 255, 1]];
const THEME_TEXT = {darkAcrylic: 'rgb(255,255,255)', lightAcrylic: 'rgb(36,36,39)'};
// Dark Acrylic is the look the user chose, 1:1: over a bright wallpaper
// these are below the limit (a tooltip a quarter opaque, a pressed row of the
// Start menu). The focused app button and the selected tray item reach the
// limit since 2026-12-29, at the user's wish.
const USER_CHOICES = new Set(['tooltips-tooltips-normal on ',
    'startMenu-apps-pressed on startMenu-popups-normal', 'startMenu-buttons-pressed on startMenu-popups-normal']
    .map(place => `darkAcrylic ${place}`));
const BAR = ['taskbar-bar-normal', 'dock-bar-normal'];

// What lies under a text, from the bottom: the bar, the popup and the card.
function stacks(styleId) {
    const [group, part, state] = styleId.split('-');
    if (group === 'appButtons' || group === 'otherButtons')
        return BAR.map(bar => [bar]);
    if (part === 'popups' || part === 'bar' || !['appPopups', 'trayPopups', 'windowPopups', 'altTab', 'startMenu'].includes(group))
        return [[]];
    if (part === 'cards' || !['windowPopups', 'altTab'].includes(group))
        return [[`${group}-popups-normal`]];
    return [[`${group}-popups-normal`, `${group}-cards-${['normal', 'hover'].includes(state) ? state : 'pressed'}`]];
}

const luminance = rgb => rgb.map(channel => channel / 255)
    .map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => {
    const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (high + 0.05) / (low + 0.05);
};
const over = (top, below, alpha) => top.map((c, i) => c * alpha + below[i] * (1 - alpha));
const painted = (field, {accent, icon}) => {
    const faded = ([r, g, b]) => [r, g, b, 1 - (field.colorTransparency ?? 0) / 100];
    if (field.source === COLOR_SOURCE.ACCENT)
        return faded(parseColor(accent));
    return field.source === COLOR_SOURCE.DOMINANT ? faded(icon) : parseColor(field.color);
};

// The colours a style shows over the ones below it. Text stands in the
// middle third of the bar's gradient.
function shown(style, below, colorsOf, onBar) {
    let colors = below;
    const gray = style.highlightEffect?.id === 'acrylic' ? 1 - style.highlightEffect.options.saturation / 100 : 0;
    if (gray)
        colors = colors.map(c => over(Array(3).fill(0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]), c, gray));
    const {background} = style;
    if (background.source === COLOR_SOURCE.THEME)
        return colors;
    const [r, g, b, a] = painted(background, colorsOf);
    const opacity = 1 - background.transparency / 100;
    let fills = [[r, g, b, a]];
    if (background.gradient.enabled) {
        const end = painted(background.gradient, colorsOf);
        const middle = background.gradient.midpoint / 100;
        fills = (onBar ? [0.33, 0.5, 0.67] : [0, 0.5, 1]).map(at => {
            const blend = at < middle ? 0.5 * at / middle : 0.5 + 0.5 * (at - middle) / (1 - middle);
            return over(end, [r, g, b, a], blend);
        });
    }
    return colors.flatMap(c => fills.map(fill => over(fill.slice(0, 3), c, fill[3] * opacity)));
}

const low = [];
const checked = new Map();
for (const [id, set] of Object.entries(SETS)) {
    for (const {id: styleId} of GROUP_STYLES) {
        // Folder names are off; the bar's own text is its buttons'.
        if (!groupStyleFields(styleId).has('text') || /^appPopups-|-bar-/.test(styleId))
            continue;
        for (const stack of stacks(styleId)) {
            const styles = [...stack, styleId].map(layer => effectiveStyle(set.styles, layer)).filter(Boolean);
            if (styles.every(style => style.background.source === COLOR_SOURCE.THEME))
                continue;
            const text = [...styles].reverse().map(style => style.text).find(entry => entry.source !== COLOR_SOURCE.THEME) ??
                {source: COLOR_SOURCE.CUSTOM, color: THEME_TEXT[id], transparency: 0};
            const outline = [...styles].reverse().map(style => style.textShadow).find(shadow => shadow?.size);
            for (const [name, icon] of ACCENTS.flatMap(accent => ICON_COLORS.map(color => [accent, color]))) {
                const colorsOf = {accent: accentColor(name), icon};
                let ground = WALLPAPERS;
                for (const style of styles)
                    ground = shown(style, ground, colorsOf, BAR.includes(stack[0]));
                if (outline)
                    ground = ground.map(c => over(parseColor(outline.color).slice(0, 3), c, 1 - outline.transparency / 100));
                const [r, g, b, a] = painted(text, colorsOf);
                const alpha = a * (1 - text.transparency / 100);
                const worst = Math.min(...ground.map(c => ratio(over([r, g, b], c, alpha), c)));
                if (worst < 4.5 && !USER_CHOICES.has(`${id} ${styleId} on ${stack}`))
                    low.push(`${id} ${styleId} on ${stack} with ${name}: ${worst.toFixed(2)}`);
            }
            checked.set(id, (checked.get(id) ?? new Set()).add(styleId));
        }
    }
}
assert(!low.length, `Text below 4.5:1:\n${low.join('\n')}`);
// The marks of Light Acrylic that carry a meaning reach 3:1 on what they
// stand on: the running dots and the edge of what asks for attention. Every
// other border a style draws, in both sets, is one white at 80 % transparency,
// which hardly shows on white (the user's choice, 2026-12-28); the line of
// Show desktop is hidden.
const ALERTS = [
    ...BAR.map(bar => ['appButtons-buttons-attention', 'border', [bar]]),
    ['appPopups-items-attention', 'border', ['appPopups-popups-normal']],
    ['windowPopups-cards-attention', 'border', ['windowPopups-popups-normal']],
];
for (const [styleId, field, stack] of [
    ...BAR.flatMap(bar => ['running', 'active'].map(state => [`appButtons-indicators-${state}`, 'background', [bar]])),
    ...ALERTS,
]) {
    const {styles} = SETS.lightAcrylic;
    const colorsOf = {accent: accentColor('yellow'), icon: ICON_COLORS[1]};
    const ground = stack.reduce((below, layer) => shown(effectiveStyle(styles, layer), below, colorsOf, true), WALLPAPERS);
    const mark = effectiveStyle(styles, styleId)[field];
    const worst = Math.min(...ground.map(c =>
        ratio(over(painted(mark, colorsOf).slice(0, 3), c, 1 - mark.transparency / 100), c)));
    assert(mark.source === COLOR_SOURCE.CUSTOM && worst >= 3, `The ${field} of ${styleId} reaches ${worst.toFixed(2)}:1 on ${stack}`);
}
const RIM = {source: COLOR_SOURCE.CUSTOM, color: 'rgb(255,255,255)', width: 1, transparency: 80};
const SHADOW = {color: 'rgb(0,0,0)', transparency: 75, size: 0, spread: 4, offset: 0, angle: 180};
for (const [id, set] of Object.entries(SETS)) {
    for (const {id: styleId} of GROUP_STYLES) {
        const border = effectiveStyle(set.styles, styleId)?.border;
        // The app button asking for attention in Dark Acrylic has the user's
        // own, in the color of its icon (2026-12-30).
        const alert = id === 'lightAcrylic' ? ALERTS.some(([attention]) => attention === styleId)
            : styleId === 'appButtons-buttons-attention';
        assert(alert || !border || border.source === COLOR_SOURCE.THEME || border.transparency === 100 || sameValue(border, RIM),
            `${id} ${styleId} has the border ${JSON.stringify(border)}`);
        // Every shadow that is on is the same black one (user decision
        // 2026-12-29).
        for (const field of ['shadow', 'iconShadow', 'textShadow']) {
            const shadow = effectiveStyle(set.styles, styleId)?.[field];
            assert(!shadow || sameValue(shadow, SHADOW), `${id} ${styleId} has the ${field} ${JSON.stringify(shadow)}`);
        }
        const effect = effectiveStyle(set.styles, styleId)?.highlightEffect;
        assert(!effect?.options?.grain, `${id} ${styleId} has grain`);
        assert(effect?.id !== 'acrylic' || effect.options.saturation === 100, `${id} ${styleId} grays what is behind`);
    }
}
const attention = SETS.darkAcrylic.styles['appButtons-buttons-attention'].border;
assert(sameValue(attention, {...RIM, source: COLOR_SOURCE.DOMINANT, transparency: 0, colorTransparency: 40}),
    `The app button asking for attention in Dark Acrylic has the border ${JSON.stringify(attention)}`);
for (const id of Object.keys(SETS)) {
    for (const styleId of ['tooltips-tooltips-normal', 'appButtons-buttons-normal', 'appButtons-buttons-active',
        'appButtons-buttons-attention', 'appButtons-badges-normal', 'otherButtons-buttons-normal', 'otherButtons-buttons-active',
        'trayPopups-trayItems-normal', 'trayPopups-trayItems-hover', 'windowPopups-popups-normal', 'windowPopups-closeButtons-normal',
        'altTab-cards-normal', 'altTab-cards-hover', 'startMenu-apps-normal', 'startMenu-apps-hover'])
        assert(checked.get(id).has(styleId), `The contrast check did not reach ${styleId} of ${id}`);
}

// 6. Applying a set after any other one stores and draws exactly what it
// does on a new desktop: no size, missing names or colour stays behind. It is in use and unchanged, so nothing offers
// a restore.
const settings = createRoutedSettings(new Gio.Settings({schema_id: 'org.gnome.shell.extensions.simple-taskbar'}),
    new Gio.Settings({schema_id: 'org.gnome.shell.extensions.simple-taskbar.legacy'}));
const keys = settings.settings_schema.list_keys();
const library = () => parseLibrary(settings.get_string('style-library'));
const apply = id => applySet(settings, builtinSetRef(id), librarySet(library(), builtinSetRef(id)));
const desktop = () => Object.fromEntries(keys.map(key => [key, settings.get_value(key).print(true)]));
const reset = () => keys.filter(key => settings.get_user_value(key)).forEach(key => settings.reset(key));
const ALL = [...Object.keys(NAMES), ...Object.keys(ORIGINAL_NAMES)];
const alone = Object.fromEntries(ALL.map(id => {
    reset();
    apply(id);
    return [id, desktop()];
}));
// The Original sets name no sizes: the icons stay as large as they were
// (chosenSizes.js).
const isSize = key => /icon-size$/.test(key) || Object.values(CHOSEN_SIZE_KEYS).includes(key);
const check = (from, to) => {
    apply(to);
    const now = desktop();
    const left = keys.filter(key => now[key] !== alone[to][key] && !(to in ORIGINAL_NAMES && isSize(key)))
        .map(key => `${key}=${now[key]}`);
    assert(!left.length, `${to} after ${from} leaves ${left}`);
    const ref = builtinSetRef(to);
    const set = librarySet(library(), ref);
    assert(isSetInUse(ref, set, settings.get_value('style-assignments').deepUnpack()) &&
        !isBuiltinSetChanged(library(), ref) && sameValue(captureSettings(settings), set.settings),
    `${to} after ${from} is not in use as it ships`);
};
// Each dark set, the light one after it and the other dark ones, there and
// back: each step from the desktop the last one left.
const DARK = ALL.filter(id => /[dD]ark/.test(id));
reset();
DARK.forEach((one, index) => {
    apply(one);
    for (const other of [ALL[ALL.indexOf(one) + 1], ...DARK.slice(index + 1)]) {
        check(one, other);
        check(other, one);
    }
});

// 7. The bar padding of a set turns with a bar at the left or right of the
// screen: its start and end go to the top and bottom. One the user entered
// is per side of the screen and stays.
const barSidesAt = (own = null) => {
    settings.set_string('style-library', JSON.stringify({version: 2, sets: {}, builtinSets: own ? {darkAcrylic:
        {changes: 1, partsRevision: SET_PARTS_REVISION, styles: {'taskbar-bar-normal': {own: {padding: own}}}}} : {}}));
    return ['bottom', 'top', 'left', 'right'].map(position => {
        settings.set_string('panel-position', position);
        const {top, right, bottom, left} = barPadding(settings);
        return [top, right, bottom, left].join(' ');
    });
};
apply('darkAcrylic');
const turned = [barSidesAt(), barSidesAt({top: 4, right: 2, bottom: 4, left: 16})];
assert(sameValue(turned, [['4 0 4 16', '4 0 4 16', '16 4 0 4', '16 4 0 4'], Array(4).fill('4 2 4 16')]),
    `The bar padding at the edges of the screen is ${JSON.stringify(turned)}`);
reset();
settings.destroy();

globalThis.print('PASS builtinSets');
