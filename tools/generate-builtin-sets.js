// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// Generates src/shared/builtinStyleSets.js from a dconf dump of
// /org/gnome/shell/extensions/simple-taskbar/. Takes the user's set in use
// as stored, switches off the fields every built-in set has off
// (builtinSetUpgrade.js:withBuiltinOffFields), resets fields that are
// off (and drops children of off switches), turns every surface effect into
// Acrylic without grain (builtinSetUpgrade.js:withAcrylicEffects) and every
// blur of a place that draws a surface effect into Acrylic
// (withAcrylicSurfaces), turns on the options every built-in set has on (withBuiltinOnOptions) and gives
// it the inherited fields and values of every built-in set
// (withBuiltinFields) for Dark Acrylic, and mirrors the HSL lightness of every colour but the shadows' for
// Light Acrylic, then gives text over those backgrounds a colour reaching
// WCAG 4.5:1. Stores minimal diffs from newStyle().

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import System from 'system';

import {
    COLOR_SOURCE,
    SET_PARTS_REVISION,
    newStyle,
    normalizeSet,
    sameValue,
    splitStyleRef,
} from '../src/shared/styles.js';
import {
    resetOffFields,
    withBuiltinChanges,
    withBuiltinOffFields,
} from '../src/shared/builtinSetUpgrade.js';
import {effectiveStyle} from '../src/shared/styleInheritance.js';
import {GROUP_STYLES, STYLE_GROUPS} from '../src/shared/styleGroupData.js';
import {groupStyleFields} from '../src/shared/styleGroups.js';
import {barOption, optionKeys, partOptionPages} from '../src/shared/styleOptions.js';
import {EFFECT_FIELDS} from '../src/shared/styleEffects.js';
import {THEME_SURFACE, parseColor} from '../src/shared/surfaceStyle.js';

const REPO_ROOT = Gio.File.new_for_uri(import.meta.url).get_parent().get_parent().get_path();
const DEFAULT_OUTPUT_PATH = GLib.build_filenamev([REPO_ROOT, 'src', 'shared', 'builtinStyleSets.js']);
const SCHEMA_XML_PATH = GLib.build_filenamev([
    REPO_ROOT, 'schemas', 'org.gnome.shell.extensions.simple-taskbar.gschema.xml',
]);

export const DARK_NAME = 'Dark Acrylic';
export const LIGHT_NAME = 'Light Acrylic';
// Shadows keep their colour in Light Acrylic.
export const SHADOW_FIELDS = Object.freeze(['shadow', 'iconShadow', 'textShadow']);

// --- Colours ---

function formatRgb([red, green, blue], alpha = 1) {
    if (alpha < 1) {
        const roundedAlpha = Math.round(Math.min(Math.max(alpha, 0), 1) * 1000) / 1000;
        return `rgba(${red},${green},${blue},${roundedAlpha})`;
    }
    return `rgb(${red},${green},${blue})`;
}

// Mirrors the HSL lightness of a colour (L -> 1 - L) and keeps its hue,
// saturation and alpha. HSL chroma is the same at L and 1 - L, so every
// channel moves by the same amount, 1 - max - min: black becomes white, a
// dark grey the light grey as far from white.
export function mirrorLightness(colorText) {
    const parsed = parseColor(colorText);
    if (!parsed)
        return colorText;
    const [r, g, b, alpha] = parsed;
    const shift = 255 - Math.max(r, g, b) - Math.min(r, g, b);
    return formatRgb([r + shift, g + shift, b + shift], alpha);
}

// --- dconf dump parsing and schema metadata ---

export function parseDconfDump(text) {
    const sections = {};
    let current = null;
    for (const rawLine of text.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#'))
            continue;
        if (line.startsWith('[') && line.endsWith(']')) {
            current = line.slice(1, -1);
            sections[current] ??= {};
            continue;
        }
        const eq = line.indexOf('=');
        if (current !== null && eq > 0)
            sections[current][line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
    }
    return sections;
}

function unpackVariant(rawText) {
    return GLib.Variant.parse(null, rawText, null, null).deepUnpack();
}

function readSchemaDefaults(xmlPath = SCHEMA_XML_PATH) {
    const defaults = new Map();
    let text;
    try {
        const [, bytes] = GLib.file_get_contents(xmlPath);
        text = new TextDecoder().decode(bytes);
    } catch {
        return defaults;
    }
    const keyRe = /<key\s+name="([^"]+)"[^>]*>([\s\S]*?)<\/key>/g;
    let match;
    while ((match = keyRe.exec(text)) !== null) {
        const [, name, body] = match;
        const defMatch = /<default>([\s\S]*?)<\/default>/.exec(body);
        if (!defMatch)
            continue;
        try {
            defaults.set(name, unpackVariant(defMatch[1].trim()));
        } catch {
            // Skip non-primitive or typed defaults that need schema type hints.
        }
    }
    return defaults;
}

// Extracts every option switch -> child keys map from the extension's own
// styleOptionPages definitions.
function buildOptionMetadata() {
    const switchChildren = new Map();

    const collectChildKeys = options => options.flatMap(opt => [
        ...optionKeys(opt),
        ...opt.dock ? optionKeys(barOption(opt, 'dock')) : [],
        ...collectChildKeys(opt.children ?? []),
    ]);

    const walk = options => {
        for (const rawOpt of options) {
            const variants = [rawOpt, ...rawOpt.dock ? [barOption(rawOpt, 'dock')] : []];
            for (const opt of variants) {
                if (opt.kind === 'switch' && opt.children?.length) {
                    const children = collectChildKeys(opt.children);
                    switchChildren.set(opt.key, [...new Set([...switchChildren.get(opt.key) ?? [], ...children])]);
                }
                if (opt.enabledKey) {
                    const children = [opt.key, ...(opt.relatedKeys ?? []).map(related => related.key)];
                    switchChildren.set(opt.enabledKey,
                        [...new Set([...switchChildren.get(opt.enabledKey) ?? [], ...children])]);
                }
            }
            if (rawOpt.children?.length)
                walk(rawOpt.children);
        }
    };

    for (const group of STYLE_GROUPS) {
        for (const part of group.parts) {
            for (const page of partOptionPages(group.id, part.id)) {
                for (const optGroup of page.groups)
                    walk(optGroup.options);
            }
        }
    }

    return {switchChildren};
}

const OPTION_META = buildOptionMetadata();
const SCHEMA_DEFAULTS = readSchemaDefaults();

// --- Set extraction and off-field / off-switch cleaning ---

// The set in use as stored: the set most style assignments name, read from
// the raw library, since the library drops the changes of a built-in set
// that no longer ships.
export function extractSourceSet(dconfSections) {
    const root = dconfSections['/'] ?? {};
    if (!root['style-library'] || !root['style-assignments'])
        throw new Error('dconf dump is missing [/] style-library or style-assignments');
    const raw = JSON.parse(unpackVariant(root['style-library']));

    const counts = new Map();
    for (const ref of Object.values(unpackVariant(root['style-assignments']))) {
        const parts = splitStyleRef(ref);
        if (parts)
            counts.set(parts.setRef, (counts.get(parts.setRef) ?? 0) + 1);
    }
    const [setRef] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0] ?? [];
    const id = setRef?.slice(setRef.indexOf(':') + 1);
    const stored = setRef?.startsWith('builtin:') ? raw.builtinSets?.[id] : raw.sets?.[id];
    if (!stored)
        throw new Error(`No stored set for ${setRef ?? 'the style assignments'}`);
    return normalizeSet(stored);
}

function clone(value) {
    return JSON.parse(JSON.stringify(value));
}

function cleanStyleOffFields(style) {
    const next = resetOffFields(style);

    // Drop option children whose parent switch is off.
    for (const [switchKey, children] of OPTION_META.switchChildren) {
        const value = switchKey in next.options
            ? next.options[switchKey]
            : (SCHEMA_DEFAULTS.get(switchKey) ?? false);
        if (value === false) {
            for (const childKey of children)
                delete next.options[childKey];
        }
    }

    return next;
}

function settingValue(settings, key, fallback) {
    if (!(key in settings))
        return SCHEMA_DEFAULTS.has(key) ? SCHEMA_DEFAULTS.get(key) : fallback;
    try {
        return unpackVariant(settings[key]);
    } catch {
        return fallback;
    }
}

function cleanCarriedSettings(rawSettings) {
    const next = {...rawSettings};
    const floatingOn = settingValue(next, 'taskbar-floating', false) === true ||
        settingValue(next, 'taskbar-dynamic', false) === true;
    if (!floatingOn) {
        for (const key of ['taskbar-floating-gap', 'taskbar-floating-snap-to-edge', 'taskbar-floating-window-gap'])
            delete next[key];
    }
    if (settingValue(next, 'show-desktop-peek', false) === false)
        delete next['show-desktop-peek-delay'];
    if (settingValue(next, 'animate-appicon-hover-animation-type', 'simple') === 'none') {
        for (const suffix of ['convexity', 'duration', 'extent', 'rotation', 'travel', 'zoom'])
            delete next[`animate-appicon-hover-animation-${suffix}`];
    }
    if (settingValue(next, 'app-folder-popup-appicon-hover-animation-type', 'simple') === 'none') {
        for (const suffix of ['convexity', 'duration', 'extent', 'rotation', 'travel', 'zoom'])
            delete next[`app-folder-popup-appicon-hover-animation-${suffix}`];
    }
    if (settingValue(next, 'app-folder-hover-action', 'none') === 'none')
        delete next['app-folder-hover-duration'];
    if (settingValue(next, 'window-attention-action', 'mark') === 'none') {
        for (const key of [
            'window-attention-animate-highlight',
            'window-attention-animation-distance',
            'window-attention-animation-zoom',
        ])
            delete next[key];
    }

    return Object.fromEntries(Object.keys(next).sort().map(key => [key, next[key]]));
}

export function cleanSourceSet(set) {
    const normalized = normalizeSet(set);
    const switched = withBuiltinOffFields(normalized).styles;
    const styles = {};
    for (const id of normalized.order)
        styles[id] = cleanStyleOffFields(switched[id]);
    return normalizeSet({
        ...normalized,
        styles,
        settings: cleanCarriedSettings(normalized.settings),
        partsRevision: SET_PARTS_REVISION,
    });
}

export function toDarkSet(sourceSet) {
    return normalizeSet({...withBuiltinChanges(cleanSourceSet(sourceSet)), name: DARK_NAME});
}

// --- Light Acrylic: Dark Acrylic with every colour's lightness mirrored ---

function isFieldInherited(style, field) {
    return Array.isArray(style.inherit) && style.inherit.includes(field);
}

function ownColor(style, field) {
    return !isFieldInherited(style, field) &&
        ![COLOR_SOURCE.THEME, COLOR_SOURCE.ACCENT].includes(style[field].source);
}

function mirrorStyle(id, style) {
    const next = clone(style);
    if (ownColor(style, 'background')) {
        next.background.color = mirrorLightness(style.background.color);
        if (style.background.gradient.enabled && style.background.gradient.source !== COLOR_SOURCE.ACCENT)
            next.background.gradient.color = mirrorLightness(style.background.gradient.color);
    }
    if (ownColor(style, 'border'))
        next.border.color = mirrorLightness(style.border.color);
    if (ownColor(style, 'text'))
        next.text.color = mirrorLightness(style.text.color);
    // Shadows stay dark on a light desktop; only a glow, a light of its
    // own, turns with the theme.
    for (const field of EFFECT_FIELDS) {
        if (!SHADOW_FIELDS.includes(field) && !isFieldInherited(style, field) && style[field])
            next[field] = {...style[field], color: mirrorLightness(style[field].color)};
    }
    for (const [key, value] of Object.entries(next.options)) {
        if (typeof value === 'string' && parseColor(value))
            next.options[key] = mirrorLightness(value);
    }

    // The light panel and menu themes.
    if (id === 'taskbar-bar-normal') {
        next.options['panel-theme'] = 'light';
        next.options['panel-theme-follow-system'] = false;
    } else if (id === 'dock-bar-normal') {
        next.options['dock-panel-theme'] = 'light';
        next.options['dock-panel-theme-follow-system'] = false;
    } else if (id === 'startMenu-popups-normal' && next.options['start-menu-theme'] === 'dark') {
        next.options['start-menu-theme'] = 'light';
    }
    return next;
}

// --- Text contrast over the mirrored backgrounds ---

// The text a place draws sits on the backgrounds of what holds it: app and
// other buttons on the bar (taskbar or dock), popup content on its popup,
// window titles and close buttons on their card and its popup.
export function textContainers(id) {
    const [group, part, state] = id.split('-');
    switch (group) {
    case 'appButtons':
    case 'otherButtons':
        return [['taskbar-bar-normal'], ['dock-bar-normal']];
    case 'appPopups':
    case 'trayPopups':
    case 'startMenu':
        return part === 'popups' ? [[]] : [[`${group}-popups-normal`]];
    case 'windowPopups':
    case 'altTab':
        if (part === 'popups')
            return [[]];
        if (part === 'cards')
            return [[`${group}-popups-normal`]];
        return [[`${group}-popups-normal`, `${group}-cards-${state === 'normal' || state === 'hover' ? state : 'pressed'}`]];
    default:
        return [[]];
    }
}

function blend(fg, bg, alpha) {
    return [0, 1, 2].map(i => fg[i] * alpha + bg[i] * (1 - alpha));
}

function channelLuminance(channel) {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function luminance([r, g, b]) {
    return 0.2126 * channelLuminance(r) + 0.7152 * channelLuminance(g) + 0.0722 * channelLuminance(b);
}

function contrast(a, b) {
    const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (high + 0.05) / (low + 0.05);
}

// The light theme surface a translucent background is composited over.
const LIGHT_SWATCHES = [THEME_SURFACE.light.start.slice(0, 3), THEME_SURFACE.light.end.slice(0, 3)];
export const TEXT_CONTRAST = 4.5;
// Near-black of the GNOME palette (Dark 4), for text that had the theme's.
export const NEAR_BLACK = 'rgb(36,31,49)';
const WHITE = 'rgb(255,255,255)';

function backgroundLayer(style) {
    if (style?.background.source !== COLOR_SOURCE.CUSTOM)
        return null;
    const alpha = 1 - style.background.transparency / 100;
    const colors = [style.background.color,
        ...style.background.gradient.enabled && style.background.gradient.source === COLOR_SOURCE.CUSTOM
            ? [style.background.gradient.color] : []];
    return colors.map(parseColor).filter(Boolean).map(([r, g, b, a]) => ({rgb: [r, g, b], alpha: a * alpha}));
}

// The backgrounds the text of a style is drawn on, composited over the
// light theme: whether any of them is a colour of the set, and each colour
// (gradient ends and bar alternatives give several).
export function textBackgrounds(styles, id) {
    let custom = false;
    const swatches = [];
    for (const containers of textContainers(id)) {
        let stack = LIGHT_SWATCHES;
        for (const layerId of [...containers, id]) {
            const layer = backgroundLayer(effectiveStyle(styles, layerId));
            if (!layer)
                continue;
            custom = true;
            stack = stack.flatMap(bg => layer.map(({rgb, alpha}) => blend(rgb, bg, alpha)));
        }
        swatches.push(...stack);
    }
    return {custom, swatches};
}

// The text colour a style draws: its own, else the one its containers give
// their content, else null for the theme's.
export function drawnText(styles, id) {
    const own = effectiveStyle(styles, id);
    if (own?.text.source === COLOR_SOURCE.CUSTOM)
        return own.text;
    for (const containers of textContainers(id)) {
        for (const layerId of [...containers].reverse()) {
            const text = effectiveStyle(styles, layerId)?.text;
            if (text?.source === COLOR_SOURCE.CUSTOM)
                return text;
        }
    }
    return null;
}

export function textContrast(text, swatches) {
    const [r, g, b, a] = parseColor(text.color);
    const alpha = a * (1 - text.transparency / 100);
    return Math.min(...swatches.map(bg => contrast(blend([r, g, b], bg, alpha), bg)));
}

function hsl([r, g, b]) {
    const [red, green, blue] = [r, g, b].map(channel => channel / 255);
    const max = Math.max(red, green, blue);
    const min = Math.min(red, green, blue);
    const lightness = (max + min) / 2;
    const chroma = max - min;
    if (!chroma)
        return [0, 0, lightness];
    const saturation = chroma / (1 - Math.abs(2 * lightness - 1));
    const hue = max === red ? ((green - blue) / chroma + 6) % 6
        : max === green ? (blue - red) / chroma + 2 : (red - green) / chroma + 4;
    return [hue, saturation, lightness];
}

function hslRgb([hue, saturation, lightness]) {
    const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
    const x = chroma * (1 - Math.abs(hue % 2 - 1));
    const m = lightness - chroma / 2;
    const [r, g, b] = [[chroma, x, 0], [x, chroma, 0], [0, chroma, x], [0, x, chroma], [x, 0, chroma],
        [chroma, 0, x]][Math.floor(hue) % 6];
    return [r, g, b].map(channel => Math.round((channel + m) * 255));
}

// The colour nearest in HSL lightness (hue and saturation kept) whose text
// reaches the contrast on every swatch: darker or lighter, whichever moves
// less.
function readableText(text, swatches) {
    if (textContrast(text, swatches) >= TEXT_CONTRAST)
        return text;
    const [r, g, b, a] = parseColor(text.color);
    const [hue, saturation, lightness] = hsl([r, g, b]);
    const at = value => ({...text, color: formatRgb(hslRgb([hue, saturation, value]), a)});
    const passes = value => textContrast(at(value), swatches) >= TEXT_CONTRAST;
    const towards = end => {
        if (!passes(end))
            return null;
        let [failing, passing] = [lightness, end];
        for (let i = 0; i < 24; i++) {
            const middle = (failing + passing) / 2;
            [failing, passing] = passes(middle) ? [failing, middle] : [middle, passing];
        }
        return passing;
    };
    const found = [towards(0), towards(1)].filter(value => value !== null)
        .sort((x, y) => Math.abs(x - lightness) - Math.abs(y - lightness));
    if (found.length)
        return at(found[0]);
    const [black, white] = [at(0), at(1)];
    return textContrast(black, swatches) >= textContrast(white, swatches) ? black : white;
}

function containerDepth(id) {
    return Math.max(...textContainers(id).map(containers => containers.length));
}

// Every place with text over a background of the set draws a colour of its
// own that reaches the contrast: one that keeps the theme's gets the
// near-black or white, whichever reads better, one that fails moves its
// lightness. Containers go first, so
// their content can take the colour they give it.
function readableTexts(styles) {
    const ids = GROUP_STYLES.map(entry => entry.id).filter(id => groupStyleFields(id).has('text'))
        .sort((a, b) => containerDepth(a) - containerDepth(b));
    for (const id of ids) {
        const {custom, swatches} = textBackgrounds(styles, id);
        if (!custom)
            continue;
        // A style of the set draws a colour of its own; a state without a
        // style may take the one its container gives.
        const own = effectiveStyle(styles, id);
        const drawn = own ? own.text.source === COLOR_SOURCE.CUSTOM && own.text : drawnText(styles, id);
        if (drawn && textContrast(drawn, swatches) >= TEXT_CONTRAST)
            continue;
        const transparency = own?.text.transparency ?? 0;
        const text = drawn ? readableText(drawn, swatches)
            : [NEAR_BLACK, WHITE].map(color => readableText({color, transparency}, swatches))
                .sort((a, b) => textContrast(b, swatches) - textContrast(a, swatches))[0];
        const style = styles[id] ?? newStyle('');
        style.text = {...style.text, source: COLOR_SOURCE.CUSTOM, color: text.color, transparency: text.transparency};
        if (style.inherit)
            style.inherit = style.inherit.filter(field => field !== 'text');
        styles[id] = style;
    }
}

export function toLightSet(darkSet) {
    const source = normalizeSet(darkSet);
    const styles = Object.fromEntries(source.order.map(id => [id, mirrorStyle(id, source.styles[id])]));
    readableTexts(styles);
    return normalizeSet({...source, name: LIGHT_NAME, styles});
}

// --- Minimal diffing against newStyle('') and JS formatting ---

function diffObject(actual, base) {
    const out = {};
    for (const [key, value] of Object.entries(actual)) {
        const baseValue = base[key];
        if (value && typeof value === 'object' && !Array.isArray(value) &&
            baseValue && typeof baseValue === 'object' && !Array.isArray(baseValue)) {
            const nested = diffObject(value, baseValue);
            if (Object.keys(nested).length)
                out[key] = nested;
        } else if (!sameValue(value, baseValue)) {
            out[key] = value;
        }
    }
    return out;
}

export function diffStyleFromNew(style) {
    const fresh = newStyle('');
    const diff = {};
    if (style.name)
        diff.name = style.name;

    for (const field of ['background', 'blur', 'border', 'text', 'font']) {
        const sub = diffObject(style[field], fresh[field]);
        if (Object.keys(sub).length)
            diff[field] = sub;
    }

    for (const field of ['textHalign', 'textValign', 'radius', 'padding', 'margin']) {
        if (!sameValue(style[field], fresh[field]))
            diff[field] = style[field];
    }

    if (Object.keys(style.options).length)
        diff.options = style.options;

    for (const field of EFFECT_FIELDS) {
        if (style[field])
            diff[field] = style[field];
    }

    if (style.highlightEffect)
        diff.highlightEffect = style.highlightEffect;

    if (style.inherit?.length)
        diff.inherit = style.inherit;

    return diff;
}

export function diffSetStyles(set) {
    const out = {};
    for (const id of set.order)
        out[id] = diffStyleFromNew(set.styles[id]);
    return out;
}

function jsString(text) {
    if (text.includes("'") && !text.includes('"'))
        return `"${text.replace(/\\/g, '\\\\')}"`;
    return `'${text.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

function jsKey(key) {
    return /^[a-zA-Z_$][\w$]*$/.test(key) ? key : jsString(key);
}

function formatValue(value, indent, {wrapName = false} = {}) {
    const pad = ' '.repeat(indent);
    const inner = ' '.repeat(indent + 4);
    if (value === null)
        return 'null';
    if (typeof value === 'string')
        return wrapName ? `N_(${jsString(value)})` : jsString(value);
    if (typeof value === 'number' || typeof value === 'boolean')
        return String(value);
    if (Array.isArray(value))
        return `[${value.map(item => formatValue(item, indent)).join(', ')}]`;
    const entries = Object.entries(value);
    if (!entries.length)
        return '{}';
    const lines = entries.map(([k, v]) =>
        `${inner}${jsKey(k)}: ${formatValue(v, indent + 4, {wrapName: k === 'name' && indent === 4})},`);
    return `{\n${lines.join('\n')}\n${pad}}`;
}

export function formatBuiltinStyleSets({darkSet, lightSet}) {
    const darkDiff = diffSetStyles(darkSet);
    const lightDiff = diffSetStyles(lightSet);

    // Self-check: round-tripping the diffed sets through normalizeSet must
    // match the full normalized sets exactly.
    const checkRoundTrip = (name, diffStyles, expected) => {
        const rebuilt = normalizeSet({
            name,
            partsRevision: SET_PARTS_REVISION,
            styles: diffStyles,
            settings: expected.settings,
        });
        if (!sameValue(rebuilt, expected))
            throw new Error(`Round-trip mismatch for ${name}`);
    };
    checkRoundTrip(DARK_NAME, darkDiff, darkSet);
    checkRoundTrip(LIGHT_NAME, lightDiff, lightSet);

    const settingsEntries = Object.entries(darkSet.settings)
        .map(([k, v]) => `    ${jsKey(k)}: ${jsString(v)},`)
        .join('\n');

    return [
        '// SPDX-License-Identifier: GPL-2.0-or-later',
        '// Copyright (C) 2026 sultech',
        '',
        '// The sets that come with the extension: Dark Acrylic in the dark panel',
        '// theme and Light Acrylic in the light one. Each is plain data, read',
        '// through normalizeSet() of styles.js like a set of the user. Dark Acrylic',
        '// is the user\'s own tuned set with every surface effect turned into',
        '// Acrylic without grain, Acrylic instead of the blur of every place',
        '// that draws a surface effect and the changes of builtinSetUpgrade.js; Light',
        '// Acrylic is Dark Acrylic with the HSL lightness of every colour but the',
        '// shadows\' mirrored and text that reaches WCAG 4.5:1 over its',
        '// backgrounds. Regenerate them with tools/generate-builtin-sets.js',
        '// instead of editing the values by hand.',
        '// Fields a style leaves out take the values of a new style.',
        '',
        '// Names are translated where they are shown.',
        'const N_ = text => text;',
        '',
        '// The parts revision the styles below are written in (styles.js).',
        `const PARTS_REVISION = ${SET_PARTS_REVISION};`,
        '',
        '// The settings the sets carry besides their styles, as printed GVariants.',
        '// Keys left out return to their defaults when a set is applied.',
        `const ACRYLIC_SETTINGS = Object.freeze({\n${settingsEntries}\n});`,
        '',
        `const DARK_STYLES = ${formatValue(darkDiff, 0)};`,
        '',
        `const LIGHT_STYLES = ${formatValue(lightDiff, 0)};`,
        '',
        'const DARK_ACRYLIC = {',
        `    name: N_('${DARK_NAME}'),`,
        '    partsRevision: PARTS_REVISION,',
        '    styles: DARK_STYLES,',
        '    settings: ACRYLIC_SETTINGS,',
        '};',
        '',
        'const LIGHT_ACRYLIC = {',
        `    name: N_('${LIGHT_NAME}'),`,
        '    partsRevision: PARTS_REVISION,',
        '    styles: LIGHT_STYLES,',
        '    settings: ACRYLIC_SETTINGS,',
        '};',
        '',
        'export const BUILTIN_SETS = Object.freeze({',
        '    darkAcrylic: DARK_ACRYLIC,',
        '    lightAcrylic: LIGHT_ACRYLIC,',
        '});',
        '',
    ].join('\n');
}

export function generateFromDconfText(dconfText) {
    const sections = parseDconfDump(dconfText);
    const sourceSet = extractSourceSet(sections);
    const darkSet = toDarkSet(sourceSet);
    const lightSet = toLightSet(darkSet);
    const source = formatBuiltinStyleSets({darkSet, lightSet});
    return {sourceSet, darkSet, lightSet, source};
}

function main(args) {
    let inputPath = null;
    let outputPath = DEFAULT_OUTPUT_PATH;
    let toStdout = false;

    for (let i = 0; i < args.length; i++) {
        const arg = args[i];
        if (arg === '--stdout') {
            toStdout = true;
        } else if (arg === '--out' || arg === '-o') {
            outputPath = args[++i];
        } else if (arg === '--help' || arg === '-h') {
            globalThis.print('Usage: gjs -m tools/generate-builtin-sets.js <dconf-dump.ini> [--out <path> | --stdout]');
            return;
        } else if (!arg.startsWith('-') && !inputPath) {
            inputPath = arg;
        } else {
            throw new Error(`Unexpected argument: ${arg}`);
        }
    }

    if (!inputPath)
        throw new Error('Usage: gjs -m tools/generate-builtin-sets.js <dconf-dump.ini> [--out <path> | --stdout]');

    const [, bytes] = GLib.file_get_contents(inputPath);
    const dconfText = new TextDecoder().decode(bytes);
    const {source} = generateFromDconfText(dconfText);

    if (toStdout) {
        globalThis.print(source.trimEnd());
    } else {
        GLib.file_set_contents(outputPath, source);
        globalThis.print(`Wrote ${outputPath}`);
    }
}

const mainUri = System.programPath
    ? GLib.filename_to_uri(GLib.canonicalize_filename(System.programPath, null), null)
    : null;
if (mainUri === import.meta.url)
    main(System.programArgs);
