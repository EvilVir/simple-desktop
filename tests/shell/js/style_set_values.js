// SPDX-License-Identifier: GPL-2.0-or-later
// The values of the style set round trip (tests/shell/prefs.sh:
// style_set_round_trip): two values of each setting a set carries and of
// each option, a style with every field set, and the comparison of what a
// set gives back. An ES module the test imports in Shell; the extension's
// own modules come in as `modules`, so the test uses the instances the
// extension uses.
import GLib from 'gi://GLib';

// Empty lists that take only known entries.
const LIST_VALUES = {
    'system-menu-controls': [['accessibility.high-contrast'], ['accessibility.screen-reader']],
    'system-menu-separate-categories': [['accessibility'], ['sound']],
    'system-menu-hidden-items': [['brightness'], ['volume-input']],
    'system-menu-hidden-indicators': [['camera'], ['microphone']],
    'clock-menu-hidden': [['weather'], ['world-clocks']],
};

const STRING_VALUES = [
    [/color/, ['rgb(10,20,30)', 'rgb(30,20,10)']],
    [/font/, ['Sans 11', 'Serif 9']],
    [/format/, ['%H:%M', '%R']],
    [/-app$/, ['org.gnome.SystemMonitor.desktop', 'org.gnome.Console.desktop']],
    [/-icon$/, ['/usr/share/icons/hicolor/48x48/apps/org.gnome.Shell.Extensions.png', '/nonexistent.png']],
];

// Strings an option may take besides its schema choices.
const OPTION_STRINGS = ['light', 'dark', 'left', 'right', 'center', 'theme:app-grid', ''];

function unique(values, same) {
    return values.filter((value, index) => values.findIndex(other => same(other, value)) === index);
}

// The values a key may take besides its default, most usual first, as
// unpacked values; `hotkeys` numbers the hotkeys so no two share one.
function candidates(settings, key, hotkeys) {
    const fallback = settings.get_default_value(key);
    const type = fallback.get_type_string();
    const value = fallback.recursiveUnpack();
    const [kind, range] = settings.settings_schema.get_key(key).get_range().recursiveUnpack();
    if (type === 'b')
        return [!value];
    if (kind === 'enum') {
        const at = range.indexOf(value);
        return [...range.slice(at + 1), ...range.slice(0, at)];
    }
    if (type === 'i' || type === 'u' || type === 'd') {
        const [lower, upper] = kind === 'range' ? range : [-Infinity, Infinity];
        const step = type === 'd' ? 0.25 : 1;
        return [1, -1, 2, -2, 5, -5].map(delta => value + delta * step)
            .filter(number => number >= lower && number <= upper);
    }
    if (type === 's') {
        const known = STRING_VALUES.find(([pattern]) => pattern.test(key))?.[1];
        return [...known ?? [`${value}1`, `${value}2`], ...OPTION_STRINGS].filter(text => text !== value);
    }
    if (type === 'as') {
        if (key.endsWith('hotkey')) {
            const number = hotkeys.indexOf(key) + 1;
            return [[`<Super><Ctrl><Alt>F${number}`], [`<Super><Ctrl><Shift>F${number}`]];
        }
        if (LIST_VALUES[key])
            return LIST_VALUES[key];
        if (value.length < 2)
            throw new Error(`No values for the list ${key}`);
        return [[...value].reverse(), [...value.slice(1), value[0]]];
    }
    // The record of a fitted size (src/shared/chosenSizes.js).
    if (type === 'ai')
        return [[1, 2], [2, 3]];
    if (type.startsWith('a{s')) {
        const step = type === 'a{sd}' ? 0.25 : 1;
        return [1, 2].map(times => Object.fromEntries(Object.entries(value)
            .map(([name, number]) => [name, number + times * step])));
    }
    throw new Error(`No values for ${key} of type ${type}`);
}

// Value 1 and value 2 of a key, unlike its default and each other where
// the key has three values; `valid` limits them (an option's own check).
export function keyValues(settings, key, hotkeys, valid = () => true) {
    const type = settings.get_default_value(key).get_type_string();
    let values = unique(candidates(settings, key, hotkeys).filter(valid),
        (a, b) => JSON.stringify(a) === JSON.stringify(b));
    // A number whose valid values lie away from its default (an automatic
    // 0 and then 10 to 100: progress-bar-length) takes the top, middle and
    // bottom of its range.
    const [kind, range] = settings.settings_schema.get_key(key).get_range().recursiveUnpack();
    if (!values.length && kind === 'range' && ['i', 'u'].includes(type)) {
        const [lower, upper] = range;
        values = unique([upper, Math.round((lower + upper) / 2), lower], (a, b) => a === b)
            .filter(number => number !== settings.get_default_value(key).recursiveUnpack() && valid(number));
    }
    if (!values.length)
        throw new Error(`No valid value for ${key}`);
    const fallback = settings.get_default_value(key).recursiveUnpack();
    return [values[0], values[1] ?? fallback].map(value => new GLib.Variant(type, value));
}

// The hotkeys among the keys, in a fixed order.
export function hotkeysOf(keys) {
    return keys.filter(key => key.endsWith('hotkey')).sort();
}

// A style with every field off its default, variant 1 or 2, with the
// options given.
export function fullStyle(variant, options) {
    const v = variant;
    const effect = n => ({color: `rgb(${n * 40},${v * 20},0)`, transparency: 10 * v, size: v, spread: 4 + v,
        offset: v, angle: 30 * v + n});
    return {
        name: `Full ${v}`,
        background: {source: 'custom', color: `rgb(${10 * v},20,30)`, transparency: 10 * v,
            gradient: {enabled: true, source: 'custom', color: `rgb(40,${50 * v},60)`, angle: 15 * v,
                midpoint: 40 + v}},
        blur: {enabled: true, radius: 10 * v, mode: v === 1 ? 'dynamic' : 'static'},
        border: {source: 'custom', color: `rgb(70,80,${90 + v})`, width: v + 1, transparency: 5 * v},
        text: {source: 'custom', color: `rgb(${100 + v},110,120)`, transparency: 3 * v},
        font: {family: v === 1 ? 'Sans' : 'Serif', size: 10 + v, weight: v === 1 ? 700 : 300, italic: v === 1},
        textHalign: v === 1 ? 'center' : 'right',
        textValign: v === 1 ? 'center' : 'bottom',
        radius: 4 * v,
        padding: {top: v, right: v + 1, bottom: v + 2, left: v + 3},
        margin: {top: v + 3, right: v + 2, bottom: v + 1, left: v},
        iconSize: 20 + v,
        shadow: effect(1),
        glow: effect(2),
        iconShadow: effect(3),
        textShadow: effect(4),
        highlightEffect: {id: v === 1 ? 'aurora' : 'iridescent', options: {}},
        options,
    };
}

// JSON with sorted object keys, to compare values whatever their order.
export function stable(value) {
    return JSON.stringify(value, (_key, item) => item && typeof item === 'object' && !Array.isArray(item)
        ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item);
}

// The values of the round trip: value 1 and 2 of every carried key
// (stored settings only: carriedKeys lists no style key) and of every
// option, and the styles of each variant, one for every style of every
// group. modules: {styles, options, groups, effectPlaces, effects}.
export function prepare(settings, modules) {
    const {styles, options, groups} = modules;
    const keys = styles.carriedKeys(settings);
    const hotkeys = hotkeysOf(keys);
    const carried = Object.fromEntries(keys.map(key => [key, keyValues(settings, key, hotkeys)]));
    const optionValues = Object.fromEntries(options.OPTION_KEYS.map(key => [key,
        keyValues(settings, key, [], value => options.validOptionValue(key, value))
            .map(value => value.recursiveUnpack())]));
    // A style that holds only options (the Progress part has no look:
    // styles.js:moveProgressLook) gets its options alone.
    const styleOf = (id, variant) => {
        const own = Object.fromEntries(options.OPTION_KEYS.filter(key => options.optionStyleId(key) === id)
            .map(key => [key, optionValues[key][variant - 1]]));
        const onlyOptions = [...groups.groupStyleFields(id)].join() === 'options';
        return styles.normalizeStyle(onlyOptions ? {name: `Full ${variant}`, options: own} : fullStyle(variant, own));
    };
    const styleIds = groups.GROUP_STYLES.map(entry => entry.id);
    return {modules, keys, carried, optionValues, styleIds, styleOf};
}

const library = (context, settings) =>
    context.modules.styles.parseLibrary(settings.get_string('style-library'));

// A new user set, with the styles of a variant.
export function addFullSet(context, settings, name, variant) {
    const {styles} = context.modules;
    const created = styles.addSet(library(context, settings), {name});
    settings.set_string('style-library', styles.serializeLibrary(created.library));
    giveStyles(context, settings, created.ref, variant);
    return created.ref;
}

// Gives every style of a set the values of a variant, as the editor writes
// a set (styleGroupPage.js:writeSet), and the desktop its styles when it
// shows the set.
export function giveStyles(context, settings, ref, variant) {
    const {styles, state} = context.modules;
    const current = library(context, settings);
    const set = styles.librarySet(current, ref);
    const shown = styles.isSetInUse(ref, set, state.inUseAssignments(settings, current));
    const all = Object.fromEntries(context.styleIds.map(id => [id, context.styleOf(id, variant)]));
    const next = styles.putSet(current, ref, {...set, styles: all});
    settings.set_string('style-library', styles.serializeLibrary(next));
    if (shown)
        styles.writeAssignments(settings, styles.setAssignments(ref, styles.librarySet(next, ref)));
}

// Gives every carried key the value of a variant at once.
export function writeKeys(context, settings, variant) {
    settings.batch(target => {
        for (const key of context.keys)
            target.set_value(key, context.carried[key][variant - 1]);
    });
}

export function setOf(context, settings, ref) {
    return context.modules.styles.librarySet(library(context, settings), ref);
}

// The carried keys a set did not save as stored now.
export function unsaved(context, settings, set) {
    return context.keys.filter(key => {
        const stored = settings.storedValue(key);
        const text = set.settings[key];
        const saved = text === undefined
            ? settings.get_default_value(key) : GLib.Variant.parse(stored.get_type(), text, null, null);
        return !saved.equal(stored);
    }).map(key => `${key} not saved (${set.settings[key] ?? 'left out'}, stored ${
        settings.storedValue(key).print(true)})`);
}

// The carried keys whose stored value is not the value of a variant
// written.
export function changedByShell(context, settings, variant) {
    return context.keys.filter(key => !settings.storedValue(key).equal(context.carried[key][variant - 1]));
}

// What the desktop has to show for a set: its settings (others their
// defaults), its styles, the options of its styles (others the stored
// value: `kept` for the sizes kept as shown, else the default).
export function expected(context, settings, set, kept = {}) {
    const {options} = context.modules;
    const optionValues = Object.fromEntries(options.OPTION_KEYS.map(key => {
        const own = set.styles[options.optionStyleId(key)]?.options?.[key];
        return [key, own ?? kept[key] ?? settings.get_default_value(key).recursiveUnpack()];
    }));
    return {settings: set.settings, styles: set.styles, options: optionValues};
}

// Every difference between the desktop and what a set gives it.
export function differences(context, settings, ref, wanted) {
    const {styles} = context.modules;
    const found = [];
    for (const key of context.keys) {
        const fallback = settings.get_default_value(key);
        const text = wanted.settings[key];
        const value = text === undefined ? fallback : GLib.Variant.parse(fallback.get_type(), text, null, null);
        const stored = settings.storedValue(key);
        if (!stored.equal(value))
            found.push(`${key} ${stored.print(true)} (expected ${value.print(true)})`);
    }
    for (const [key, value] of Object.entries(wanted.options)) {
        const shown = settings.get_value(key).recursiveUnpack();
        if (stable(shown) !== stable(value))
            found.push(`option ${key} ${stable(shown)} (expected ${stable(value)})`);
    }
    const set = setOf(context, settings, ref);
    for (const id of new Set([...Object.keys(set.styles), ...Object.keys(wanted.styles)])) {
        if (stable(set.styles[id]) !== stable(wanted.styles[id]))
            found.push(`style ${id} ${stable(set.styles[id])} (expected ${stable(wanted.styles[id])})`);
    }
    const assignments = styles.readAssignments(settings, library(context, settings));
    const assigned = styles.setAssignments(ref, set);
    if (stable(assignments) !== stable(assigned))
        found.push(`assignments ${stable(assignments)} (expected ${stable(assigned)})`);
    return found;
}

// The styles a set did not save as given (variant).
export function unsavedStyles(context, set, variant) {
    return context.styleIds.filter(id => stable(set.styles[id]) !== stable(context.styleOf(id, variant)))
        .map(id => `style ${id} not saved: ${stable(set.styles[id])}`);
}

// The surface effect keys (every place of surfaceEffectPlaces.js, the
// Window touching bars among them) that do not hold the effect of the
// style of their state in a set given whole styles of a variant.
export function unsavedEffects(context, settings, set) {
    const {groups, effectPlaces, effects} = context.modules;
    return Object.entries(effectPlaces.SURFACE_EFFECT_KEYS).flatMap(([placeId, key]) => {
        const entry = groups.GROUP_STYLES.find(({places}) => places.includes(placeId));
        const wanted = effects.highlightEffectText(set.styles[entry?.id]?.highlightEffect ?? null);
        const shown = settings.get_string(key);
        return shown === wanted ? [] : [`${key} ${shown} (expected ${wanted} of ${entry?.id})`];
    });
}
