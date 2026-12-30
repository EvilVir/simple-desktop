// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// Generates src/shared/builtinStyleSets.js from the designs in
// tools/builtin-sets.js: fills in what each state inherits, checks every
// field, option and setting against the extension, and stores what differs
// from a new style.
//   gjs -m tools/generate-builtin-sets.js [--stdout]

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import System from 'system';

import {EFFECT_FIELDS} from '../src/shared/styleEffects.js';
import {GROUP_STYLES, parentStyleId} from '../src/shared/styleGroupData.js';
import {
    INHERIT_FIELDS, SET_PARTS_REVISION, isCarriedKey, newStyle, normalizeSet, sameValue, takeWholeBackgrounds,
} from '../src/shared/styles.js';
import {optionStyleId} from '../src/shared/styleOptions.js';
import {DESIGNS} from './builtin-sets.js';

const REPO_ROOT = Gio.File.new_for_uri(import.meta.url).get_parent().get_parent().get_path();
const OUTPUT = `${REPO_ROOT}/src/shared/builtinStyleSets.js`;
const SCHEMA = `${REPO_ROOT}/schemas/org.gnome.shell.extensions.simple-taskbar.gschema.xml`;
const STYLE_IDS = new Set(GROUP_STYLES.map(entry => entry.id));

function readFile(path) {
    const [, bytes] = GLib.file_get_contents(path);
    return new TextDecoder().decode(bytes);
}

// The default of each setting of the main schema, as a GVariant.
function schemaDefaults() {
    const keys = readFile(SCHEMA).matchAll(/<key\s+name="([^"]+)"\s+type="([^"]+)"[^>]*>[\s\S]*?<default>([\s\S]*?)<\/default>/g);
    const unescape = text => text.trim().replaceAll('&quot;', '"').replaceAll('&lt;', '<').replaceAll('&gt;', '>')
        .replaceAll('&amp;', '&');
    return new Map([...keys].map(([, name, type, text]) =>
        [name, GLib.Variant.parse(new GLib.VariantType(type), unescape(text), null, null)]));
}

// The settings as a desktop stores them (styles.js:captureSettings): printed
// with their types, without those at their default. Written in any other way,
// the set in use would count as changed.
function storedSettings(settings, defaults) {
    const stored = {};
    for (const key of Object.keys(settings).sort()) {
        if (!defaults.has(key) || !isCarriedKey(key))
            throw new Error(`A set cannot carry the setting ${key}`);
        const value = GLib.Variant.parse(defaults.get(key).get_type(), settings[key], null, null);
        if (!value.equal(defaults.get(key)))
            stored[key] = value.print(true);
    }
    return stored;
}

// A state inherits each field its design does not name.
function withInheritance(id, style) {
    if (!parentStyleId(id))
        return style;
    const own = new Set(Object.keys(style).map(name => ['textHalign', 'textValign'].includes(name) ? 'textAlign' : name));
    return {...style, inherit: INHERIT_FIELDS.filter(field => !own.has(field))};
}

// Every value of a design as the set holds it; a value the extension does
// not know or keeps elsewhere would get lost without a word.
function checkKept(where, given, kept) {
    for (const [name, value] of Object.entries(given ?? {})) {
        if (value && typeof value === 'object' && !Array.isArray(value))
            checkKept(`${where}.${name}`, value, kept?.[name] ?? {});
        else if (!sameValue(value, kept?.[name]))
            throw new Error(`${where}.${name}: ${JSON.stringify(value)} became ${JSON.stringify(kept?.[name])}`);
    }
}

export function generateSets() {
    const defaults = schemaDefaults();
    return Object.fromEntries(Object.entries(DESIGNS).map(([id, design]) => {
        for (const [styleId, style] of Object.entries(design.styles)) {
            if (!STYLE_IDS.has(styleId))
                throw new Error(`${id} styles an unknown state ${styleId}`);
            const stray = Object.keys(style.options ?? {}).filter(key => optionStyleId(key) !== styleId);
            if (stray.length)
                throw new Error(`${id} ${styleId} holds options of another state: ${stray}`);
        }
        const set = normalizeSet({
            name: design.name,
            partsRevision: SET_PARTS_REVISION,
            styles: Object.fromEntries(Object.entries(design.styles)
                .map(([styleId, style]) => [styleId, withInheritance(styleId, style)])),
            settings: storedSettings(design.settings, defaults),
        });
        for (const [styleId, style] of Object.entries(design.styles).filter(([, given]) => Object.keys(given).length))
            checkKept(`${id} ${styleId}`, style, set.styles[styleId]);
        // The transparency a design gives a background is that of its colour,
        // also over an effect or a blur, but where it is given as stored.
        takeWholeBackgrounds(set.styles, new Set(design.keepBackgrounds));
        return [id, set];
    }));
}

// What of a value differs from the base, or undefined.
function difference(value, base) {
    if (!value || typeof value !== 'object' || Array.isArray(value) || !base)
        return sameValue(value, base) ? undefined : value;
    const entries = Object.entries(value).map(([key, entry]) => [key, difference(entry, base[key])])
        .filter(([, entry]) => entry !== undefined);
    return entries.length ? Object.fromEntries(entries) : undefined;
}

// An effect and a surface effect are kept whole, as null is their base.
function storedStyle(style) {
    const {options, inherit, ...fields} = style;
    const base = newStyle('');
    return {
        ...difference(fields, base),
        ...Object.fromEntries([...EFFECT_FIELDS, 'highlightEffect'].filter(field => style[field])
            .map(field => [field, style[field]])),
        ...Object.keys(options).length ? {options} : {},
        ...inherit ? {inherit} : {},
    };
}

function text(value) {
    return value.includes("'") && !value.includes('"') ? `"${value}"` : `'${value.replace(/[\\']/g, '\\$&')}'`;
}

const LINE_LENGTH = 116;

// List items over as few lines as they fit on.
function wrapped(items, pad) {
    const lines = [];
    for (const item of items) {
        if (!lines.length || pad.length + lines.at(-1).length + item.length + 2 > LINE_LENGTH)
            lines.push(`${item},`);
        else
            lines[lines.length - 1] += ` ${item},`;
    }
    return lines.map(line => pad + line).join('\n');
}

// A value as code: on one line where it fits.
function code(value, indent = 0) {
    if (typeof value === 'string')
        return text(value);
    if (!value || typeof value !== 'object')
        return String(value);
    const array = Array.isArray(value);
    const parts = pad => array ? value.map(item => code(item, pad))
        : Object.entries(value).map(([key, entry]) => `${/^[a-z]\w*$/i.test(key) ? key : text(key)}: ${code(entry, pad)}`);
    const [open, close] = array ? '[]' : '{}';
    const flat = `${open}${parts(0).join(', ')}${close}`;
    if (!flat.includes('\n') && flat.length + indent <= LINE_LENGTH)
        return flat;
    const pad = ' '.repeat(indent + 4);
    if (array)
        return `[\n${wrapped(parts(0), pad)}\n${' '.repeat(indent)}]`;
    return `${open}\n${parts(indent + 4).map(part => `${pad}${part},`).join('\n')}\n${' '.repeat(indent)}${close}`;
}

export function generatedSource(sets = generateSets()) {
    const [first, ...others] = Object.values(sets);
    const shared = Object.fromEntries(Object.entries(first.settings)
        .filter(([key, value]) => others.every(set => set.settings[key] === value)));
    const body = Object.entries(sets).map(([id, set]) => {
        const styles = Object.fromEntries(set.order.map(styleId => [styleId, storedStyle(set.styles[styleId])]));
        const own = Object.fromEntries(Object.entries(set.settings).filter(([key]) => !(key in shared)));
        const settings = Object.entries(own).map(([key, value]) => `            ${text(key)}: ${text(value)},\n`).join('');
        return [
            `    ${id}: {`,
            `        name: N_('${set.name}'),`,
            '        partsRevision: PARTS_REVISION,',
            `        settings: {\n            ...SHARED_SETTINGS,\n${settings}        },`,
            `        styles: {\n${Object.entries(styles).map(([styleId, style]) =>
                `            '${styleId}': ${code(style, 12)},`).join('\n')}\n        },`,
            '    },',
        ].join('\n');
    });
    return `// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The sets that come with the extension, but the Original ones
// (builtinOriginalSets.js). Generated by tools/generate-builtin-sets.js from
// tools/builtin-sets.js: change the designs there. Each is read through
// normalizeSet() of styles.js like a set of the user, and fields a style
// leaves out take the values of a new style.

// Names are translated where they are shown.
const N_ = text => text;

// The parts revision the styles below are written in (styles.js).
const PARTS_REVISION = ${SET_PARTS_REVISION};

// The settings every set carries besides its styles, as printed GVariants.
// Keys left out return to their defaults when a set is applied.
const SHARED_SETTINGS = Object.freeze({
${Object.entries(shared).map(([key, value]) => `    ${text(key)}: ${text(value)},`).join('\n')}
});

export const BUILTIN_SETS = Object.freeze({
${body.join('\n')}
});
`;
}

if (System.programPath && GLib.canonicalize_filename(System.programPath, null) === GLib.filename_from_uri(import.meta.url)[0]) {
    if (System.programArgs.includes('--stdout'))
        print(generatedSource());
    else
        GLib.file_set_contents(OUTPUT, generatedSource());
}
