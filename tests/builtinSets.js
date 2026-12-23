// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import GLib from 'gi://GLib';

import {BUILTIN_SETS} from '../src/shared/builtinStyleSets.js';
import {
    COLOR_SOURCE,
    SET_PARTS_REVISION,
    newStyle,
    normalizeSet,
    sameValue,
} from '../src/shared/styles.js';
import {effectiveStyle} from '../src/shared/styleInheritance.js';
import {GROUP_STYLES} from '../src/shared/styleGroupData.js';
import {groupStyleFields} from '../src/shared/styleGroups.js';
import {EFFECT_FIELDS} from '../src/shared/styleEffects.js';
import {parseColor} from '../src/shared/surfaceStyle.js';
import {
    cleanSourceSet,
    generateFromDconfText,
    mirrorLightness,
} from '../tools/generate-builtin-sets.js';
import {BUILTIN_ON_OPTIONS, withBuiltinOnOptions} from '../src/shared/builtinSetUpgrade.js';
import {ORIGINAL_SETS} from '../src/shared/builtinOriginalSets.js';
import {assertNoFolderTile} from './folderIconTile.js';

function assert(condition, message) {
    if (!condition)
        throw new Error(message);
}

// 1. The shipped sets are the generator output for the committed copy of the
// user's set (style library and assignments only).
const [, fixtureBytes] = GLib.file_get_contents('tests/fixtures/dark-acrylic-dconf.ini');
const generated = generateFromDconfText(new TextDecoder().decode(fixtureBytes));

assert(sameValue(Object.keys(BUILTIN_SETS), ['darkAcrylic', 'lightAcrylic']),
    `The built-in sets are ${Object.keys(BUILTIN_SETS)}, expected darkAcrylic and lightAcrylic`);
assert(BUILTIN_SETS.darkAcrylic.name === 'Dark Acrylic' && BUILTIN_SETS.lightAcrylic.name === 'Light Acrylic',
    'The built-in sets are not named Dark Acrylic and Light Acrylic');
const dark = normalizeSet(BUILTIN_SETS.darkAcrylic);
const light = normalizeSet(BUILTIN_SETS.lightAcrylic);
assert(sameValue(dark, generated.darkSet),
    'BUILTIN_SETS.darkAcrylic does not match the generator output for tests/fixtures/dark-acrylic-dconf.ini');
assert(sameValue(light, generated.lightSet),
    'BUILTIN_SETS.lightAcrylic does not match the generator output for tests/fixtures/dark-acrylic-dconf.ini');

// 2. Both sets load through normalizeSet without changes and keep no values
// in fields that are off.
const fresh = newStyle('');
for (const [id, rawSet, normalized] of [
    ['darkAcrylic', BUILTIN_SETS.darkAcrylic, dark],
    ['lightAcrylic', BUILTIN_SETS.lightAcrylic, light],
]) {
    assert(rawSet.partsRevision === SET_PARTS_REVISION,
        `${id} partsRevision is ${rawSet.partsRevision}, expected ${SET_PARTS_REVISION}`);
    assert(sameValue(normalizeSet(normalized), normalized),
        `${id} changed when passed through normalizeSet a second time`);
    assert(sameValue(Object.keys(rawSet.styles).sort(), Object.keys(normalized.styles).sort()),
        `${id} style ids changed through normalizeSet`);
    for (const [styleId, style] of Object.entries(normalized.styles)) {
        assert(style.background.source !== COLOR_SOURCE.THEME || sameValue(style.background, fresh.background),
            `${id}/${styleId} kept background fields while the background is off`);
        assert(style.background.gradient.enabled || sameValue(style.background.gradient, fresh.background.gradient),
            `${id}/${styleId} kept gradient fields while the gradient is off`);
        assert(style.blur.enabled || sameValue(style.blur, fresh.blur),
            `${id}/${styleId} kept blur fields while blur is off`);
        assert(style.border.source !== COLOR_SOURCE.THEME || sameValue(style.border, fresh.border),
            `${id}/${styleId} kept border fields while the border is off`);
    }
}

// 3. Dark Acrylic is the user's set with Acrylic without grain exactly where
// it had a surface effect (own or inherited) and None elsewhere. Acrylic
// keeps its blur strength and luminosity; Glass takes Acrylic's defaults.
// Nothing else changed.
const source = generated.sourceSet;
const cleaned = cleanSourceSet(source);
let converted = 0;
for (const styleId of source.order) {
    const before = effectiveStyle(source.styles, styleId).highlightEffect;
    const after = effectiveStyle(dark.styles, styleId).highlightEffect;
    if (!before) {
        assert(after === null, `Dark Acrylic ${styleId} has ${JSON.stringify(after)} where the user's set had None`);
        continue;
    }
    converted++;
    const options = before.id === 'acrylic'
        ? {blurStrength: before.options.blurStrength, luminosity: before.options.luminosity, grain: 0}
        : {blurStrength: 60, luminosity: 60, grain: 0};
    assert(sameValue(after, {id: 'acrylic', options}),
        `Dark Acrylic ${styleId} has ${JSON.stringify(after)} for the user's ${JSON.stringify(before)}`);
    const own = source.styles[styleId].highlightEffect !== null;
    assert(own === (dark.styles[styleId].highlightEffect !== null),
        `Dark Acrylic ${styleId} changed whether it has an effect of its own`);
}
assert(converted === 15, `Dark Acrylic converted ${converted} states, the user's set has 15 with an effect`);
// Besides, the built-in sets have "Normalize icon sizes" on for the
// application buttons, the folder popup and the tray menu (user decision
// 2026-12-23); the Original sets leave them off.
const turnedOn = normalizeSet(withBuiltinOnOptions(cleaned));
const withoutEffects = set => Object.fromEntries(set.order.map(id => [id, {...set.styles[id], highlightEffect: null}]));
assert(sameValue(withoutEffects(dark), withoutEffects(turnedOn)) && sameValue(dark.settings, cleaned.settings) &&
    sameValue(dark.elements, cleaned.elements),
'Dark Acrylic differs from the user\'s set in more than its surface effects and the options every built-in set has on');
for (const [id, set] of Object.entries({dark, light})) {
    for (const [styleId, keys] of Object.entries(BUILTIN_ON_OPTIONS)) {
        for (const key of keys)
            assert(set.styles[styleId]?.options[key] === true, `${id} has ${key} of ${styleId} off`);
    }
}
for (const [id, set] of Object.entries(ORIGINAL_SETS)) {
    const options = Object.values(normalizeSet(set).styles).flatMap(style => Object.keys(style.options));
    assert(!options.some(key => key.includes('normalize-icon-sizes')), `${id} normalizes icon sizes`);
}

// 4. Light Acrylic is Dark Acrylic with the HSL lightness of every colour
// but the shadows' mirrored (hue, saturation and alpha kept), the light panel
// theme, and text colours of its own where needed (checked in 5.).
function hsl([red, green, blue]) {
    const [r, g, b] = [red, green, blue].map(channel => channel / 255);
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const lightness = (max + min) / 2;
    const chroma = max - min;
    if (chroma === 0)
        return [0, 0, lightness];
    const saturation = chroma / (1 - Math.abs(2 * lightness - 1));
    let hue;
    if (max === r)
        hue = ((g - b) / chroma + 6) % 6;
    else if (max === g)
        hue = (b - r) / chroma + 2;
    else
        hue = (r - g) / chroma + 4;
    return [hue * 60, saturation, lightness];
}

function assertMirrored(darkColor, lightColor, where) {
    const a = parseColor(darkColor);
    const b = parseColor(lightColor);
    const [h1, s1, l1] = hsl(a);
    const [h2, s2, l2] = hsl(b);
    assert(Math.abs(l1 + l2 - 1) < 1e-9 && Math.abs(s1 - s2) < 1e-9 && Math.abs(h1 - h2) < 1e-9 && a[3] === b[3],
        `${where}: ${lightColor} is not ${darkColor} with its lightness mirrored`);
}

assert(mirrorLightness('rgb(0,0,0)') === 'rgb(255,255,255)' &&
    mirrorLightness('rgb(255,255,255)') === 'rgb(0,0,0)' &&
    mirrorLightness('rgba(36,36,40,0.5)') === 'rgba(215,215,219,0.5)',
'mirrorLightness does not swap black and white or keep alpha');
assertMirrored('rgb(224,27,36)', mirrorLightness('rgb(224,27,36)'), 'red');

let mirrored = 0;
let textsGiven = 0;
for (const styleId of dark.order) {
    const d = dark.styles[styleId];
    const l = light.styles[styleId];
    const expected = JSON.parse(JSON.stringify(d));
    const inherits = field => d.inherit?.includes(field) ?? false;
    const check = (darkColor, lightColor, where) => {
        assertMirrored(darkColor, lightColor, `Light Acrylic ${styleId} ${where}`);
        mirrored++;
    };
    const own = field => !inherits(field) && !['theme', 'accent'].includes(d[field].source);
    if (own('background')) {
        check(d.background.color, l.background.color, 'background');
        expected.background.color = l.background.color;
        if (d.background.gradient.enabled && d.background.gradient.source !== 'accent') {
            check(d.background.gradient.color, l.background.gradient.color, 'gradient');
            expected.background.gradient.color = l.background.gradient.color;
        }
    }
    if (own('border')) {
        check(d.border.color, l.border.color, 'border');
        expected.border.color = l.border.color;
    }
    if (own('text') && l.text.color === mirrorLightness(d.text.color)) {
        check(d.text.color, l.text.color, 'text');
        expected.text.color = l.text.color;
    } else if (!sameValue(l.text, d.text)) {
        // A text colour the contrast check of 5. asked for.
        assert(l.text.source === 'custom', `Light Acrylic ${styleId} changed its text to ${JSON.stringify(l.text)}`);
        expected.text = l.text;
        if (expected.inherit)
            expected.inherit = expected.inherit.filter(field => field !== 'text');
        textsGiven++;
    }
    for (const field of EFFECT_FIELDS) {
        if (d[field] && !inherits(field) && field === 'glow') {
            check(d[field].color, l[field].color, field);
            expected[field].color = l[field].color;
        }
    }
    for (const [key, value] of Object.entries(d.options)) {
        if (typeof value === 'string' && parseColor(value)) {
            check(value, l.options[key], key);
            expected.options[key] = l.options[key];
        }
    }
    if (styleId === 'taskbar-bar-normal')
        Object.assign(expected.options, {'panel-theme': 'light', 'panel-theme-follow-system': false});
    if (styleId === 'dock-bar-normal')
        Object.assign(expected.options, {'dock-panel-theme': 'light', 'dock-panel-theme-follow-system': false});
    assert(sameValue(l, expected), `Light Acrylic ${styleId} differs from Dark Acrylic in more than its colours`);
}
assert(mirrored > 20, `Light Acrylic mirrored only ${mirrored} colours`);
assert(textsGiven > 0, 'Light Acrylic gave no text a colour of its own');
// Shadows stay as in Dark Acrylic: dark on the light desktop.
assert(sameValue(light.styles['taskbar-bar-normal'].shadow, dark.styles['taskbar-bar-normal'].shadow),
    'Light Acrylic mirrored the bar shadow');
assert(sameValue(light.settings, dark.settings) && sameValue(light.elements, dark.elements),
    'Light Acrylic carries other settings or styles other places than Dark Acrylic');

// 5. Every text of Light Acrylic drawn over a background of the set reaches
// WCAG 4.5:1, composited over the light theme. A place draws its style's text
// colour, or without a style the one of its card or popup (theme text over a
// background of the set fails). Each place is checked on every background it
// can sit on: buttons on the taskbar and the dock, popup content on its
// popup, titles and close buttons on their card and popup.
function containers(styleId) {
    const [group, part, state] = styleId.split('-');
    if (group === 'appButtons' || group === 'otherButtons')
        return [['taskbar-bar-normal'], ['dock-bar-normal']];
    if (part === 'popups' || !['appPopups', 'trayPopups', 'startMenu', 'windowPopups', 'altTab'].includes(group))
        return [[]];
    if (part === 'cards' || !['windowPopups', 'altTab'].includes(group))
        return [[`${group}-popups-normal`]];
    const card = ['normal', 'hover'].includes(state) ? state : 'pressed';
    return [[`${group}-popups-normal`, `${group}-cards-${card}`]];
}
const luminance = rgb => rgb.map(channel => channel / 255)
    .map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => {
    const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (high + 0.05) / (low + 0.05);
};
const over = (fg, bg, alpha) => fg.map((c, i) => c * alpha + bg[i] * (1 - alpha));
const lightTheme = [[249, 250, 253], [230, 234, 242]];
const checked = new Set();
for (const {id: styleId} of GROUP_STYLES) {
    if (!groupStyleFields(styleId).has('text'))
        continue;
    for (const stack of containers(styleId)) {
        let swatches = lightTheme;
        let custom = false;
        for (const layerId of [...stack, styleId]) {
            const bg = effectiveStyle(light.styles, layerId)?.background;
            if (bg?.source !== 'custom')
                continue;
            custom = true;
            const colors = [bg.color, ...bg.gradient.enabled && bg.gradient.source === 'custom' ? [bg.gradient.color] : []];
            swatches = swatches.flatMap(under => colors.map(color => {
                const [r, g, b, a] = parseColor(color);
                return over([r, g, b], under, a * (1 - bg.transparency / 100));
            }));
        }
        if (!custom)
            continue;
        const own = effectiveStyle(light.styles, styleId);
        const text = own ? own.text.source === 'custom' && own.text
            : [...stack].reverse().map(id => effectiveStyle(light.styles, id)?.text)
                .find(candidate => candidate?.source === 'custom');
        assert(text, `Light Acrylic ${styleId} draws theme text over ${stack.join(', ') || 'its own'} background`);
        const [r, g, b, a] = parseColor(text.color);
        const alpha = a * (1 - text.transparency / 100);
        const worst = Math.min(...swatches.map(bg => ratio(over([r, g, b], bg, alpha), bg)));
        assert(worst >= 4.5, `Light Acrylic ${styleId} text ${text.color} reaches only ${worst.toFixed(2)}:1`);
        checked.add(styleId);
    }
}
for (const styleId of ['tooltips-tooltips-normal', 'appButtons-buttons-normal', 'appButtons-buttons-hover',
    'otherButtons-buttons-normal', 'appPopups-popups-normal', 'appPopups-items-normal', 'appPopups-titles-normal',
    'trayPopups-popups-normal', 'trayPopups-trayItems-normal', 'windowPopups-titles-normal', 'altTab-titles-normal',
    'altTab-titles-hover', 'altTab-popups-normal'])
    assert(checked.has(styleId), `The contrast check did not reach ${styleId}`);
// Dark Acrylic leaves the Start menu to its own light or dark theme.
assert(!dark.order.some(id => id.startsWith('startMenu-')), 'Dark Acrylic styles the Start menu; check its text');

// 6. The folder icon draws no tile, only its member icons: Background and
// Border are off in both sets whatever the user's set held (user decision
// 2026-12-21, builtinSetUpgrade.js:BUILTIN_OFF_FIELDS).
for (const id of ['darkAcrylic', 'lightAcrylic'])
    assertNoFolderTile(id);

globalThis.print('PASS builtinSets');
