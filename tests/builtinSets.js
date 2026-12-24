// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import GLib from 'gi://GLib';

import {BUILTIN_SETS} from '../src/shared/builtinStyleSets.js';
import {
    COLOR_SOURCE,
    INHERIT_FIELDS,
    SET_PARTS_REVISION,
    inheritableValue,
    newStyle,
    normalizeSet,
    sameValue,
} from '../src/shared/styles.js';
import {effectiveStyle} from '../src/shared/styleInheritance.js';
import {GROUP_STYLES, parentStyleId} from '../src/shared/styleGroupData.js';
import {groupStyleFields} from '../src/shared/styleGroups.js';
import {EFFECT_FIELDS} from '../src/shared/styleEffects.js';
import {parseColor} from '../src/shared/surfaceStyle.js';
import {
    cleanSourceSet,
    generateFromDconfText,
    mirrorLightness,
} from '../tools/generate-builtin-sets.js';
import {
    BUILTIN_INHERIT_FIELDS,
    BUILTIN_OFF_FIELDS,
    BUILTIN_ON_OPTIONS,
    BUILTIN_FIELD_VALUES,
    BUILTIN_VALUES,
    drawsSurfaceEffect,
    withBuiltinFields,
    withBuiltinOnOptions,
} from '../src/shared/builtinSetUpgrade.js';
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
// it had a surface effect (own or inherited) or a blur on a place that can
// draw a surface effect (builtinSetUpgrade.js:withAcrylicSurfaces, user
// decision 2026-12-24), and None elsewhere, but in a state whose effect
// every built-in set switches off (BUILTIN_OFF_FIELDS: Running application
// buttons, user decision 2026-12-23). Acrylic keeps its blur strength and
// luminosity; Glass and a blur take Acrylic's defaults. A state keeps
// whether it has an effect of its own, but one that took it from a state
// switched off holds it itself, and one that held a blur holds the Acrylic
// that replaced it. A place that can draw a surface effect draws no blur
// (checked in 8.). Nothing else changed.
const source = generated.sourceSet;
const cleaned = cleanSourceSet(source);
const switchedOff = (styleId, field) => BUILTIN_OFF_FIELDS[styleId]?.includes(field) ?? false;
const blurred = styleId => drawsSurfaceEffect(styleId) && effectiveStyle(source.styles, styleId).blur.enabled;
const ACRYLIC_DEFAULTS = Object.freeze({blurStrength: 60, luminosity: 60, grain: 0});
let converted = 0;
const fromBlur = [];
for (const styleId of source.order) {
    const before = effectiveStyle(source.styles, styleId).highlightEffect;
    const after = effectiveStyle(dark.styles, styleId).highlightEffect;
    if (switchedOff(styleId, 'highlightEffect') || (!before && !blurred(styleId))) {
        assert(after === null, `Dark Acrylic ${styleId} has ${JSON.stringify(after)} where the user's set had None`);
        continue;
    }
    if (!before) {
        fromBlur.push(styleId);
        assert(sameValue(after, {id: 'acrylic', options: ACRYLIC_DEFAULTS}),
            `Dark Acrylic ${styleId} has ${JSON.stringify(after)} for the user's blur`);
        assert(dark.styles[styleId].highlightEffect !== null && !dark.styles[styleId].inherit?.includes('highlightEffect'),
            `Dark Acrylic ${styleId} does not hold the Acrylic that replaced its blur`);
        continue;
    }
    converted++;
    const options = before.id === 'acrylic'
        ? {blurStrength: before.options.blurStrength, luminosity: before.options.luminosity, grain: 0}
        : ACRYLIC_DEFAULTS;
    assert(sameValue(after, {id: 'acrylic', options}),
        `Dark Acrylic ${styleId} has ${JSON.stringify(after)} for the user's ${JSON.stringify(before)}`);
    const own = source.styles[styleId].highlightEffect !== null ||
        switchedOff(parentStyleId(styleId), 'highlightEffect');
    assert(own === (dark.styles[styleId].highlightEffect !== null),
        `Dark Acrylic ${styleId} changed whether it has an effect of its own`);
}
assert(converted === 14, `Dark Acrylic converted ${converted} states, the user's set has 15 with an effect, ` +
    'one of them Running');
// The bars and the popups of the window previews, Alt-Tab, the tray and the
// tooltips blurred in the user's set, without an effect.
const BLURRED_SURFACES = Object.freeze(['taskbar-bar-normal', 'dock-bar-normal', 'trayPopups-popups-normal',
    'windowPopups-popups-normal', 'altTab-popups-normal', 'tooltips-tooltips-normal']);
assert(sameValue([...fromBlur].sort(), [...BLURRED_SURFACES].sort()),
    `Dark Acrylic replaced the blur of ${fromBlur} with Acrylic, expected ${BLURRED_SURFACES}`);
// Besides, the built-in sets have "Normalize icon sizes" on for the
// application buttons, the folder popup and the tray menu (user decision
// 2026-12-23), and the fields of BUILTIN_INHERIT_FIELDS and BUILTIN_VALUES
// (checked in 7.); the Original sets leave the options off.
const turnedOn = normalizeSet(withBuiltinFields(withBuiltinOnOptions(cleaned)));
const withoutSurfaceLooks = set => Object.fromEntries(set.order.map(id => {
    const style = {...set.styles[id], highlightEffect: null};
    if (drawsSurfaceEffect(id)) {
        style.blur = fresh.blur;
        style.inherit = style.inherit?.filter(field => field !== 'blur' && field !== 'highlightEffect');
    }
    return [id, style];
}));
assert(sameValue(withoutSurfaceLooks(dark), withoutSurfaceLooks(turnedOn)) && sameValue(dark.settings, cleaned.settings) &&
    sameValue(dark.elements, cleaned.elements),
'Dark Acrylic differs from the user\'s set in more than its surface effects, blurs and the changes every built-in set has');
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

// 7. Every state of both sets takes from the state it inherits from what it
// leaves empty: no state holds a field at the value of a new style while
// the state above draws one (user report 2026-12-23: a hovered Alt-Tab card
// drew its title on the left, the resting ones centred). Alt-Tab titles sit
// on the left in every card state, a running application that is not
// focused draws exactly what an idle one draws (its running indicator is a
// part of its own), and the states that took the running border or effect
// keep drawing it.
const blank = newStyle('');
for (const [id, set] of Object.entries({dark, light})) {
    for (const styleId of set.order) {
        const parentId = parentStyleId(styleId);
        const parent = parentId && effectiveStyle(set.styles, parentId);
        if (!parent)
            continue;
        const style = set.styles[styleId];
        for (const field of INHERIT_FIELDS) {
            const value = inheritableValue(style, field);
            assert(style.inherit?.includes(field) || !sameValue(value, inheritableValue(blank, field)) ||
                sameValue(value, inheritableValue(parent, field)),
            `${id} ${styleId} holds ${field} empty while ${parentId} draws ` +
                `${JSON.stringify(inheritableValue(parent, field))}`);
        }
    }
    for (const state of ['normal', 'hover', 'pressed', 'attention']) {
        const card = effectiveStyle(set.styles, `altTab-cards-${state}`);
        assert(card.textHalign === 'left' && card.textValign === 'center',
            `${id} Alt-Tab ${state} card aligns its title ${card.textHalign} ${card.textValign}`);
    }
    const running = effectiveStyle(set.styles, 'appButtons-buttons-running');
    const idle = effectiveStyle(set.styles, 'appButtons-buttons-normal');
    for (const field of INHERIT_FIELDS) {
        assert(sameValue(inheritableValue(running, field), inheritableValue(idle, field)),
            `${id} Running application buttons draw ${field} ${JSON.stringify(inheritableValue(running, field))}, ` +
            `idle ones ${JSON.stringify(inheritableValue(idle, field))}`);
    }
    assert(running.border.source === COLOR_SOURCE.THEME && running.highlightEffect === null &&
        running.background.source === COLOR_SOURCE.THEME,
    `${id} Running application buttons draw a background, border or effect`);
    // A stored assignment names the Running style (style-assignments
    // iconRestRunning): it stays in the set, so a desktop that applied the
    // set before draws it without applying it again.
    assert(set.styles['appButtons-buttons-running'], `${id} dropped the Running style`);
}
const drawn = (style, field) => (style[field]?.source === COLOR_SOURCE.THEME ? 'off' : inheritableValue(style, field));
for (const [offId, fields] of Object.entries(BUILTIN_OFF_FIELDS)) {
    const part = offId.slice(0, offId.lastIndexOf('-'));
    for (const styleId of source.order.filter(id => id !== offId && id.startsWith(`${part}-`))) {
        // BUILTIN_FIELD_VALUES changes these on purpose; checked below.
        for (const field of fields.filter(name => name !== 'highlightEffect' &&
            !BUILTIN_INHERIT_FIELDS[styleId]?.includes(name) && !BUILTIN_FIELD_VALUES[styleId]?.[name])) {
            assert(sameValue(drawn(effectiveStyle(dark.styles, styleId), field),
                drawn(effectiveStyle(source.styles, styleId), field)),
            `Dark Acrylic ${styleId} draws another ${field} than the user's set since ${offId} has it off`);
        }
    }
}
for (const [styleId, fields] of Object.entries(BUILTIN_INHERIT_FIELDS)) {
    for (const field of fields)
        assert(dark.styles[styleId].inherit?.includes(field), `Dark Acrylic ${styleId} does not inherit ${field}`);
}
for (const [styleId, values] of Object.entries(BUILTIN_VALUES)) {
    for (const [name, value] of Object.entries(values))
        assert(dark.styles[styleId][name] === value, `Dark Acrylic ${styleId} has ${name} ${dark.styles[styleId][name]}`);
}
// The Focused highlight draws its fill and border once now; the sets keep
// the look the old layers gave their 90 % and 95 % (BUILTIN_FIELD_VALUES).
for (const [id, set] of Object.entries({dark, light})) {
    for (const [styleId, fields] of Object.entries(BUILTIN_FIELD_VALUES)) {
        for (const [field, values] of Object.entries(fields)) {
            for (const [name, value] of Object.entries(values)) {
                assert(set.styles[styleId][field][name] === value,
                    `${id} ${styleId} has ${field} ${name} ${set.styles[styleId][field][name]}, expected ${value}`);
            }
        }
    }
}

// 8. Each place of both sets that can draw a surface effect draws Acrylic
// instead of a blur, states without a style of their own included, so one
// material draws and the editor shows it in the Surface effect row (user
// report 2026-12-24: the tray popup of Light Acrylic said None and blurred).
// The Window touching bars take the Acrylic of Normal; the folder popup had
// it already.
for (const [id, set] of Object.entries({dark, light})) {
    for (const {id: styleId} of GROUP_STYLES.filter(entry => drawsSurfaceEffect(entry.id))) {
        const style = effectiveStyle(set.styles, styleId);
        assert(!style?.blur.enabled, `${id} ${styleId} blurs where it can draw a surface effect`);
    }
    for (const styleId of [...BLURRED_SURFACES, 'taskbar-bar-touched', 'dock-bar-touched', 'appPopups-popups-normal']) {
        assert(effectiveStyle(set.styles, styleId)?.highlightEffect?.id === 'acrylic',
            `${id} ${styleId} draws no Acrylic`);
        assert(groupStyleFields(styleId).has('highlightEffect'), `The editor shows no Surface effect row for ${styleId}`);
    }
}

globalThis.print('PASS builtinSets');
