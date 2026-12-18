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
import {parseColor} from '../src/shared/surfaceStyle.js';
import {
    blendOver,
    effectiveBackgroundSwatches,
    generateFromDconfText,
    invertColorOklch,
    rgbToOklch,
    toMiddaySet,
    wcagContrast,
} from '../tools/generate-builtin-sets.js';

function assert(condition, message) {
    if (!condition)
        throw new Error(message);
}

// 1. Built-in Midnight and Midday match the generator output for the committed
// minimal anonymised fixture.
const [, fixtureBytes] = GLib.file_get_contents('tests/fixtures/midnight-glass-dconf.ini');
const fixtureText = new TextDecoder().decode(fixtureBytes);
const generated = generateFromDconfText(fixtureText);

const shippedMidnight = normalizeSet(BUILTIN_SETS.midnight);
const shippedMidday = normalizeSet(BUILTIN_SETS.midday);
const shippedBoxes = normalizeSet(BUILTIN_SETS.midnightBoxes);

assert(sameValue(shippedMidnight, generated.midnightSet),
    'BUILTIN_SETS.midnight does not match generator output for tests/fixtures/midnight-glass-dconf.ini');
assert(sameValue(shippedMidday, generated.middaySet),
    'BUILTIN_SETS.midday does not match generator output for tests/fixtures/midnight-glass-dconf.ini');
assert(sameValue(shippedBoxes.styles, shippedMidnight.styles) && BUILTIN_SETS.midnightBoxes.name === 'Midnight Glass Boxes',
    'BUILTIN_SETS.midnightBoxes must remain a copy of Midnight Glass');

// 2. Both sets load through normalizeSet without changes (current revision,
// no styles dropped/added/mutated, idempotent, no stray off-field colors).
const fresh = newStyle('');
for (const [id, rawSet, normalized] of [
    ['midnight', BUILTIN_SETS.midnight, shippedMidnight],
    ['midday', BUILTIN_SETS.midday, shippedMidday],
]) {
    assert(rawSet.partsRevision === SET_PARTS_REVISION,
        `${id} partsRevision is ${rawSet.partsRevision}, expected ${SET_PARTS_REVISION}`);
    assert(sameValue(normalizeSet(normalized), normalized),
        `${id} changed when passed through normalizeSet a second time`);
    const rawIds = Object.keys(rawSet.styles).sort();
    const normIds = Object.keys(normalized.styles).sort();
    assert(sameValue(rawIds, normIds),
        `${id} style IDs changed through normalizeSet: raw=${rawIds.length}, norm=${normIds.length}`);

    for (const [styleId, style] of Object.entries(normalized.styles)) {
        assert(style.background.source !== COLOR_SOURCE.THEME || sameValue(style.background, fresh.background),
            `${id}/${styleId} kept non-default background fields while background is off`);
        assert(style.background.gradient.enabled || sameValue(style.background.gradient, fresh.background.gradient),
            `${id}/${styleId} kept non-default gradient fields while gradient is off`);
        assert(style.blur.enabled || sameValue(style.blur, fresh.blur),
            `${id}/${styleId} kept non-default blur fields while blur is off`);
        assert(style.border.source !== COLOR_SOURCE.THEME || sameValue(style.border, fresh.border),
            `${id}/${styleId} kept non-default border fields while border is off`);
        assert(style.text.source !== COLOR_SOURCE.THEME || style.text.color === fresh.text.color,
            `${id}/${styleId} kept stray text color ${style.text.color} while text color is off`);
    }
}

// Off-switch carried settings (e.g. taskbar-floating-snap-to-edge while
// taskbar-floating is off) are dropped from the generated built-in sets.
assert(!('taskbar-floating-snap-to-edge' in shippedMidnight.settings),
    'taskbar-floating-snap-to-edge should be dropped while taskbar-floating is off');

// 3. Light-mode invariants on Midday Glass: light panel themes, preserved
// geometry/blur/non-color options, darker-but-softer shadows, and adjusted
// translucent glass.
assert(shippedMidday.styles['taskbar-bar-normal'].options['panel-theme'] === 'light' &&
    shippedMidday.styles['taskbar-bar-normal'].options['panel-theme-follow-system'] === false,
'Midday taskbar must use explicit light panel theme');
assert(shippedMidday.styles['dock-bar-normal'].options['dock-panel-theme'] === 'light' &&
    shippedMidday.styles['dock-bar-normal'].options['dock-panel-theme-follow-system'] === false,
'Midday dock must use explicit light panel theme');

const midnightShadow = shippedMidnight.styles['taskbar-bar-normal'].shadow;
const middayShadow = shippedMidday.styles['taskbar-bar-normal'].shadow;
assert(midnightShadow && middayShadow, 'Both sets must preserve taskbar drop shadow');
assert(rgbToOklch(parseColor(middayShadow.color).slice(0, 3))[0] <= 0.25,
    `Midday taskbar shadow must stay dark, got ${middayShadow.color}`);
assert(middayShadow.transparency > midnightShadow.transparency &&
    middayShadow.spread === midnightShadow.spread &&
    middayShadow.size === midnightShadow.size &&
    middayShadow.offset === midnightShadow.offset &&
    middayShadow.angle === midnightShadow.angle,
`Midday shadow must be softer with unchanged geometry: ${JSON.stringify(middayShadow)}`);

for (const styleId of shippedMidnight.order) {
    const dark = shippedMidnight.styles[styleId];
    const light = shippedMidday.styles[styleId];
    assert(sameValue(light.blur, dark.blur), `Midday ${styleId} altered blur`);
    assert(sameValue(light.font, dark.font), `Midday ${styleId} altered font`);
    assert(light.radius === dark.radius, `Midday ${styleId} altered radius`);
    assert(sameValue(light.padding, dark.padding), `Midday ${styleId} altered padding`);
    assert(sameValue(light.margin, dark.margin), `Midday ${styleId} altered margin`);
    assert(light.textHalign === dark.textHalign && light.textValign === dark.textValign,
        `Midday ${styleId} altered text alignment`);
    assert(sameValue(light.inherit ?? [], dark.inherit ?? []), `Midday ${styleId} altered inherit list`);
}

// 4. Perceptual OKLCH color inversion preserves hue and chroma, and Midday
// text/background pairs meet WCAG AA (>= 4.5:1) both on built-in styles and on
// synthetic styles where both text and background are custom (including
// gradients, translucent glass, inherited backgrounds, and white glows).
function assertTextContrastAA(set, label) {
    for (const styleId of set.order) {
        const eff = effectiveStyle(set.styles, styleId);
        if (eff.text.source !== COLOR_SOURCE.CUSTOM || eff.background.source !== COLOR_SOURCE.CUSTOM)
            continue;
        const textRgba = parseColor(eff.text.color);
        assert(textRgba, `${label}/${styleId} has invalid text color ${eff.text.color}`);
        const textAlpha = textRgba[3] * (1 - eff.text.transparency / 100);
        const swatches = effectiveBackgroundSwatches(eff, {light: true});
        for (const bg of swatches) {
            const ratio = wcagContrast(blendOver(textRgba.slice(0, 3), bg, textAlpha), bg);
            assert(ratio >= 4.5,
                `${label}/${styleId} text ${eff.text.color} (t=${eff.text.transparency}) failed WCAG AA: ${ratio.toFixed(2)}:1`);
        }
    }
}

assertTextContrastAA(shippedMidday, 'builtin:midday');

// Verify chromatic hue preservation (red stays red, blue stays blue).
const [origRedL, origRedC, origRedH] = rgbToOklch([224, 27, 36]);
const [invRedL, invRedC, invRedH] = rgbToOklch(parseColor(invertColorOklch('rgb(224,27,36)')).slice(0, 3));
assert(Math.abs(invRedL - (1 - origRedL)) < 0.04 && invRedC > 0.12 && Math.abs(invRedH - origRedH) < 0.15,
    `OKLCH inversion did not preserve red hue/chroma: L=${invRedL}, C=${invRedC}, h=${invRedH} (orig C=${origRedC}, h=${origRedH})`);

const syntheticDark = normalizeSet({
    name: 'Midnight Glass',
    partsRevision: SET_PARTS_REVISION,
    styles: {
        'taskbar-bar-normal': {
            background: {source: 'custom', color: 'rgb(16,24,48)', transparency: 30},
            text: {source: 'custom', color: 'rgb(180,200,255)', transparency: 0},
            border: {source: 'custom', color: 'rgb(255,255,255)', transparency: 85, width: 1},
            shadow: {color: 'rgb(0,0,0)', transparency: 50, size: 0, spread: 14, offset: 2, angle: 180},
            glow: {color: 'rgb(255,255,255)', transparency: 40, size: 1, spread: 12, offset: 0, angle: 180},
        },
        'tooltips-tooltips-normal': {
            background: {
                source: 'custom',
                color: 'rgb(40,40,48)',
                transparency: 20,
                gradient: {enabled: true, source: 'custom', color: 'rgb(95,95,110)', angle: 180, midpoint: 50},
            },
            text: {source: 'custom', color: 'rgb(175,180,195)', transparency: 15},
        },
        'altTab-titles-normal': {
            background: {source: 'custom', color: 'rgb(20,25,35)', transparency: 10},
            text: {source: 'custom', color: 'rgb(140,180,240)', transparency: 0},
        },
        'altTab-titles-hover': {
            inherit: ['background'],
            text: {source: 'custom', color: 'rgb(120,160,210)', transparency: 0},
        },
    },
});
const syntheticMidday = toMiddaySet(syntheticDark);
assertTextContrastAA(syntheticMidday, 'synthetic-midday');

const synthGlow = syntheticMidday.styles['taskbar-bar-normal'].glow;
assert(synthGlow && rgbToOklch(parseColor(synthGlow.color).slice(0, 3))[0] <= 0.3 &&
    synthGlow.transparency >= 70 && synthGlow.spread === 12 && synthGlow.size === 1,
`White glow was not converted to subtle dark glow: ${JSON.stringify(synthGlow)}`);

globalThis.print('PASS builtinSets');
