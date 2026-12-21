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
import {EFFECT_FIELDS} from '../src/shared/styleEffects.js';
import {parseColor} from '../src/shared/surfaceStyle.js';
import {
    cleanSourceSet,
    generateFromDconfText,
    mirrorLightness,
} from '../tools/generate-builtin-sets.js';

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
const withoutEffects = set => Object.fromEntries(set.order.map(id => [id, {...set.styles[id], highlightEffect: null}]));
assert(sameValue(withoutEffects(dark), withoutEffects(cleaned)) && sameValue(dark.settings, cleaned.settings) &&
    sameValue(dark.elements, cleaned.elements),
'Dark Acrylic differs from the user\'s set in more than its surface effects');

// 4. Light Acrylic is Dark Acrylic with the HSL lightness of every colour
// mirrored (hue, saturation and alpha kept) and the light panel theme.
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
    for (const field of ['border', 'text']) {
        if (own(field)) {
            check(d[field].color, l[field].color, field);
            expected[field].color = l[field].color;
        }
    }
    for (const field of EFFECT_FIELDS) {
        if (d[field] && !inherits(field)) {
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
assert(sameValue(light.settings, dark.settings) && sameValue(light.elements, dark.elements),
    'Light Acrylic carries other settings or styles other places than Dark Acrylic');

globalThis.print('PASS builtinSets');
