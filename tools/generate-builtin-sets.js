// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// Generates src/shared/builtinStyleSets.js from a dconf dump of
// /org/gnome/shell/extensions/simple-taskbar/. Takes the user's set in use
// as stored, resets fields that are off (and drops children of off
// switches), turns every surface effect into Acrylic without grain
// (builtinSetUpgrade.js:withAcrylicEffects) for Dark Acrylic, and mirrors the
// HSL lightness of every colour for Light Acrylic. Stores minimal diffs from
// newStyle().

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
import {resetOffFields, withAcrylicEffects} from '../src/shared/builtinSetUpgrade.js';
import {STYLE_GROUPS} from '../src/shared/styleGroupData.js';
import {barOption, optionKeys, partOptionPages} from '../src/shared/styleOptions.js';
import {EFFECT_FIELDS} from '../src/shared/styleEffects.js';
import {parseColor} from '../src/shared/surfaceStyle.js';

const REPO_ROOT = Gio.File.new_for_uri(import.meta.url).get_parent().get_parent().get_path();
const DEFAULT_OUTPUT_PATH = GLib.build_filenamev([REPO_ROOT, 'src', 'shared', 'builtinStyleSets.js']);
const SCHEMA_XML_PATH = GLib.build_filenamev([
    REPO_ROOT, 'schemas', 'org.gnome.shell.extensions.simple-taskbar.gschema.xml',
]);

export const DARK_NAME = 'Dark Acrylic';
export const LIGHT_NAME = 'Light Acrylic';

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
    const styles = {};
    for (const id of normalized.order)
        styles[id] = cleanStyleOffFields(normalized.styles[id]);
    return normalizeSet({
        ...normalized,
        styles,
        settings: cleanCarriedSettings(normalized.settings),
        partsRevision: SET_PARTS_REVISION,
    });
}

export function toDarkSet(sourceSet) {
    return normalizeSet({...withAcrylicEffects(cleanSourceSet(sourceSet)), name: DARK_NAME});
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
    for (const field of EFFECT_FIELDS) {
        if (!isFieldInherited(style, field) && style[field])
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

export function toLightSet(darkSet) {
    const source = normalizeSet(darkSet);
    const styles = Object.fromEntries(source.order.map(id => [id, mirrorStyle(id, source.styles[id])]));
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
        '// Acrylic without grain; Light Acrylic is Dark Acrylic with the HSL',
        '// lightness of every colour mirrored. Regenerate them with',
        '// tools/generate-builtin-sets.js instead of editing the values by hand.',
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
