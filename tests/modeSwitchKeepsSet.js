// SPDX-License-Identifier: GPL-2.0-or-later
// Fix list N38: a mode card wrote its defaults (the Windows 10 Start logo,
// icon size and spacing, an unstyled taskbar) into the set in use, and the
// return to Taskbar left them there. Through the path the preferences take
// (panelModeGroup.js:applyMode in one writeChanges on new routed settings,
// as a card does), with the Shell storing the carried settings in the set
// in use after each change (styleSetState.js:captureSetInUse): for the four
// built-in sets and a set of the user's own, every mode card and the way
// back to Taskbar leave the set, the styles in use and the stored settings
// as they were, the first time and the second. Then a change the user
// makes by hand in a mode stays in that mode, and the set in use takes it
// the way any other change takes it. Profiles saved by the versions before
// (an older list of moved options in them, without the keys a style sets)
// load without moving a value into the set or drawing anything new; a dump
// of saved settings (dconf dump) given as the argument is checked the same
// way. Last, the position changes of the taskbar, with Separate Settings
// When Vertical off and on.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

Gio.resources_register(Gio.Resource.load(
    '/usr/share/gnome-shell/org.gnome.Shell.Extensions.src.gresource'));
const {applyMode} = await import('../src/prefs/panelModeGroup.js');
const {createRoutedSettings} = await import('../src/shared/routedSettings.js');
const {setPanelAxisProfilesEnabled, setPanelPosition} = await import('../src/shared/panelModeProfiles.js');
const {writeChanges} = await import('../src/shared/settingsUtils.js');
const {captureSetInUse, dropPreview, endPreview, setInUse, startPreview} = await import('../src/shared/styleSetState.js');
const {
    addSet, applySet, builtinSetRef, librarySet, parseLibrary, serializeLibrary, setAssignments,
} = await import('../src/shared/styles.js');

const SCHEMA = 'org.gnome.shell.extensions.simple-taskbar';
const MODES = ['dock', 'default-panel', 'windows-xp', 'windows-10', 'macos-dock'];
// Kept by the profiles for themselves: they change on the first switch.
const BOOKKEEPING = /(-saved|-initialized|-migrated|-mode-settings|-(horizontal|vertical|layout)-settings)$|^panel-profile-transition$/;

const main = new Gio.Settings({schema_id: SCHEMA});
const sources = [main, main.get_child('dock'), main.get_child('default-panel')];
const noLegacy = {settings_schema: {list_keys: () => []}};
const routed = () => createRoutedSettings(new Gio.Settings({schema_id: SCHEMA}), noLegacy);
const prefs = routed();
const shell = routed();

function fresh() {
    for (const source of sources) {
        for (const key of source.settings_schema.list_keys().filter(name => source.get_user_value(name)))
            source.reset(key);
    }
    // The migrations of a fresh install, done once, as the Shell does them
    // at its first start.
    routed().destroy();
}

// The signals of the changes reach every settings object, as in the Shell
// and the preferences.
function flush() {
    while (GLib.MainContext.default().iteration(false))
        ;
}

// A card of the preferences, then the Shell storing the set in use.
function card(mode) {
    const settings = routed();
    writeChanges(settings, target => applyMode(target, mode));
    settings.destroy();
    flush();
    captureSetInUse(shell);
    flush();
}

// A Position of the taskbar chosen in the preferences (prefs.js).
function position(edge) {
    const settings = routed();
    writeChanges(settings, target => setPanelPosition(target, edge));
    settings.destroy();
    flush();
    captureSetInUse(shell);
    flush();
}

// Every setting as the desktop draws it, through the styles in use.
function drawnValues() {
    const settings = routed();
    const values = Object.fromEntries(settings.settings_schema.list_keys()
        .filter(key => !BOOKKEEPING.test(key) && key !== 'style-library' && key !== 'style-assignments')
        .map(key => [key, settings.get_value(key).print(true)]));
    settings.destroy();
    return values;
}

// Loads a dump of dconf (dconf dump /org/gnome/shell/extensions/simple-taskbar/).
function load(path) {
    const [, bytes] = GLib.file_get_contents(path);
    let source = main;
    for (const line of new TextDecoder().decode(bytes).split('\n')) {
        const section = line.match(/^\[(.*)\]$/);
        if (section) {
            source = section[1] === '/' ? main : main.get_child(section[1]);
            continue;
        }
        const split = line.indexOf('=');
        const key = line.slice(0, split);
        if (split < 0 || !source.settings_schema.has_key(key))
            continue;
        const type = source.settings_schema.get_key(key).get_value_type();
        source.set_value(key, GLib.Variant.parse(type, line.slice(split + 1), null, null));
    }
}

// What the desktop draws for a setting now.
function drawn(read) {
    const settings = routed();
    const value = read(settings);
    settings.destroy();
    return value;
}

const library = () => parseLibrary(main.get_string('style-library'));

function snapshot() {
    const stored = {};
    for (const source of sources) {
        for (const key of source.settings_schema.list_keys()) {
            if (!BOOKKEEPING.test(key) && key !== 'style-library' && key !== 'style-assignments')
                stored[key] = source.get_value(key).print(true);
        }
    }
    return {
        library: library(),
        assignments: main.get_value('style-assignments').deepUnpack(),
        stored,
    };
}

const text = value => value === undefined ? 'unset' : JSON.stringify(value);
const differing = (before, after) => [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])]
    .filter(key => JSON.stringify(before?.[key]) !== JSON.stringify(after?.[key]));

// Every value that differs, named by where it is kept.
function changes(ref, before, after) {
    const list = [];
    const [setBefore, setAfter] = [librarySet(before.library, ref), librarySet(after.library, ref)];
    for (const field of differing(setBefore, setAfter)) {
        if (field === 'settings' || field === 'styles' || field === 'elements') {
            for (const key of differing(setBefore[field], setAfter[field]))
                list.push(`style-library ${field}.${key}: ${text(setBefore[field][key])} > ${text(setAfter[field][key])}`);
        } else {
            list.push(`style-library ${field}: ${text(setBefore[field])} > ${text(setAfter[field])}`);
        }
    }
    for (const key of differing(before.assignments, after.assignments))
        list.push(`style-assignments ${key}: ${text(before.assignments[key])} > ${text(after.assignments[key])}`);
    for (const key of differing(before.stored, after.stored))
        list.push(`${key}: ${before.stored[key]} > ${after.stored[key]}`);
    return list;
}

function startWith(ref) {
    applySet(prefs, ref, librarySet(library(), ref));
    flush();
    captureSetInUse(shell);
    flush();
    if (setInUse(shell, library())?.ref !== ref)
        throw new Error(`${ref} is not in use after Apply`);
}

const userSet = () => {
    const base = librarySet(library(), builtinSetRef('lightAcrylic'));
    const added = addSet(library(), {...base, name: 'Mine', settings: {
        'icon-size': '40', 'icon-spacing': '4', 'panel-height': '52', 'start-button-padding': '3',
    }});
    main.set_string('style-library', serializeLibrary(added.library));
    return added.ref;
};

const sets = [
    ...['darkAcrylic', 'lightAcrylic', 'originalDark', 'originalLight'].map(id => [id, () => builtinSetRef(id)]),
    ['user set', userSet],
];
const failures = [];
const HAND_KEY = 'clear-notifications-on-focus';
for (const [name, makeRef] of sets) {
    for (const mode of MODES) {
        fresh();
        const ref = makeRef();
        startWith(ref);
        for (const round of [1, 2]) {
            const before = snapshot();
            card(mode);
            // The Windows 10 card keeps its Start logo and its spacing under
            // a set, the first time and every later time.
            if (mode === 'windows-10') {
                const look = drawn(settings => [settings.get_string('start-button-custom-icon'),
                    settings.get_int('icon-spacing')]);
                if (look[0] !== 'builtin:ten' || look[1] !== 1)
                    failures.push(`${name} windows-10 (round ${round}) draws the Start icon and spacing ${look}`);
            }
            card('taskbar');
            const list = changes(ref, before, snapshot());
            const inUse = setInUse(shell, library())?.ref === ref;
            if (list.length || !inUse) {
                failures.push(`${name} ${mode} (round ${round})${inUse ? '' : ', set no longer in use'}:` +
                    `\n    ${list.join('\n    ')}`);
            }
        }
        if (name !== 'darkAcrylic')
            continue;
        // A change made by hand in the mode stays there, and Taskbar keeps
        // its own values and its set.
        const before = snapshot();
        card(mode);
        const hand = !prefs.get_boolean(HAND_KEY);
        prefs.set_boolean(HAND_KEY, hand);
        flush();
        captureSetInUse(shell);
        card('taskbar');
        card(mode);
        const kept = prefs.get_boolean(HAND_KEY);
        card('taskbar');
        const list = changes(ref, before, snapshot());
        if (kept !== hand || list.length)
            failures.push(`${name} ${mode}: a change by hand in the mode was ${kept === hand ? 'kept' : 'lost'}` +
                `${list.length ? ', and Taskbar changed' : ''}\n    ${list.join('\n    ')}`);
    }
}

// Each card and back from profiles saved by the versions before: the
// Taskbar and macOS Dock profiles, saved under Dark Acrylic, hold an older
// list of moved options and none of the keys a style sets.
const OLD_PROFILES = ['taskbar-mode-settings', 'macos-dock-mode-settings', 'taskbar-horizontal-settings'];
function oldProfiles() {
    const settings = routed();
    for (const profile of OLD_PROFILES) {
        const values = main.get_value(profile).deepUnpack();
        for (const key of Object.keys(values).filter(name => settings.styled(name)))
            delete values[key];
        values['style-options-migrated'] = new GLib.Variant('as', ['panel-theme', 'panel-theme-follow-system']);
        main.set_value(profile, new GLib.Variant('a{sv}', values));
    }
    settings.destroy();
    flush();
}

function fromSaved(name, ref, prepare) {
    for (const mode of MODES) {
        prepare();
        const before = snapshot();
        const drawnBefore = drawnValues();
        card(mode);
        card('taskbar');
        const list = changes(ref, before, snapshot());
        const drawnAfter = drawnValues();
        list.push(...differing(drawnBefore, drawnAfter)
            .map(key => `drawn ${key}: ${drawnBefore[key]} > ${drawnAfter[key]}`));
        if (list.length)
            failures.push(`${name} ${mode}:\n    ${list.join('\n    ')}`);
    }
}

fromSaved('old profiles under darkAcrylic', builtinSetRef('darkAcrylic'), () => {
    fresh();
    startWith(builtinSetRef('darkAcrylic'));
    card('macos-dock');
    card('taskbar');
    oldProfiles();
});

const [savedSettings] = ARGV;
if (savedSettings) {
    // The Shell starts on them: its migrations, then the set in use takes
    // the carried settings once.
    const start = () => {
        fresh();
        load(savedSettings);
        routed().destroy();
        flush();
        captureSetInUse(shell);
        flush();
    };
    start();
    const ref = setInUse(shell, library())?.ref ?? null;
    print(`The saved settings use the set ${ref}`);
    fromSaved(`saved settings (${ref})`, ref, start);
}

// In the order of the audit (tests/audit/modecard.js): each card from the
// taskbar right after another set and then the set were applied with the
// Apply button of the preferences (a preview, then Apply:
// stylesSetList.js:_applyShown), one card after the other. After macOS Dock
// with Light Acrylic applied before Dark Acrylic, the taskbar stayed light
// (N40).
function applyButton(ref) {
    const set = librarySet(library(), ref);
    startPreview(prefs, ref, set);
    flush();
    captureSetInUse(prefs);
    dropPreview(prefs);
    applySet(prefs, ref, set);
    flush();
    captureSetInUse(shell);
    flush();
}

for (const [id, other] of [['darkAcrylic', 'lightAcrylic'], ['lightAcrylic', 'darkAcrylic']]) {
    fresh();
    const ref = builtinSetRef(id);
    for (const mode of MODES) {
        applyButton(builtinSetRef(other));
        applyButton(ref);
        const before = snapshot();
        const drawnBefore = drawnValues();
        card(mode);
        card('taskbar');
        const list = changes(ref, before, snapshot());
        const drawnAfter = drawnValues();
        list.push(...differing(drawnBefore, drawnAfter)
            .map(key => `drawn ${key}: ${drawnBefore[key]} > ${drawnAfter[key]}`));
        if (list.length)
            failures.push(`${id} after ${other}, ${mode} in the order of the audit:\n    ${list.join('\n    ')}`);
    }
}

// The same for Bottom > Left > Bottom on the taskbar, with Separate Settings
// When Vertical off and on.
for (const [name, makeRef] of sets) {
    for (const profiles of [false, true]) {
        fresh();
        const ref = makeRef();
        startWith(ref);
        if (profiles) {
            setPanelAxisProfilesEnabled(prefs, 'taskbar', true);
            flush();
            captureSetInUse(shell);
        }
        for (const round of [1, 2]) {
            const before = snapshot();
            position('left');
            position('bottom');
            // The first change of the axis moves Activities next to the left
            // box (applyInitialPanelAxisSettings), a rule of the layout and not
            // a leak of the mode profiles, so the order is left out here.
            const list = changes(ref, before, snapshot())
                .filter(line => !/^(style-library settings\.)?panel-item-order:/.test(line));
            const inUse = setInUse(shell, library())?.ref === ref;
            if (list.length || !inUse) {
                failures.push(`${name} Bottom > Left > Bottom, axis profiles ${profiles ? 'on' : 'off'} ` +
                    `(round ${round})${inUse ? '' : ', set no longer in use'}:\n    ${list.join('\n    ')}`);
            }
        }
    }
}

// The preview marker of the preferences belongs to no mode (N44): one that
// a profile saved, while a set page was open at a mode card, or one that an
// older profile holds came back with the profile, and the next end of the
// preview (the close of the preferences, or their next opening) put the
// set from before it back over the set applied since.
const DARK = builtinSetRef('darkAcrylic');
const LIGHT = builtinSetRef('lightAcrylic');
const sorted = object => JSON.stringify(Object.keys(object).sort().map(key => [key, object[key]]));
function previewCase(name, steps) {
    fresh();
    startWith(DARK);
    steps();
    const stored = sorted(main.get_value('style-assignments').deepUnpack());
    const inUse = setInUse(shell, library())?.ref ?? 'none';
    if (stored !== sorted(setAssignments(LIGHT, librarySet(library(), LIGHT))) || main.get_string('style-preview'))
        failures.push(`${name}: the stored styles are those of ${inUse}, the preview marker '${main.get_string('style-preview').slice(0, 80)}'`);
}
previewCase('a card while Light Acrylic is previewed, Light Acrylic applied later, the card back', () => {
    startPreview(prefs, LIGHT, librarySet(library(), LIGHT));
    card('windows-10');
    endPreview(prefs);
    applySet(prefs, LIGHT, librarySet(library(), LIGHT));
    card('taskbar');
    endPreview(prefs);
});
previewCase('a profile of an earlier version that holds a preview marker', () => {
    card('windows-10');
    card('taskbar');
    const profile = main.get_value('windows-10-mode-settings').deepUnpack();
    profile['style-preview'] = new GLib.Variant('s', JSON.stringify({ref: LIGHT,
        restore: main.get_value('style-assignments').deepUnpack()}));
    main.set_value('windows-10-mode-settings', new GLib.Variant('a{sv}', profile));
    applySet(prefs, LIGHT, librarySet(library(), LIGHT));
    card('windows-10');
    endPreview(prefs);
    card('taskbar');
    endPreview(prefs);
});

fresh();
startWith(DARK);
main.set_string('style-everywhere', 'first');
card('windows-10');
if (main.get_string('style-everywhere') !== 'first')
    failures.push('The mode switch dropped Undo');
main.set_string('style-everywhere', 'second');
card('taskbar');
if (main.get_string('style-everywhere') !== 'second' ||
    'style-everywhere' in main.get_value('windows-10-mode-settings').deepUnpack() ||
    'style-everywhere' in librarySet(library(), DARK).settings)
    failures.push('A profile or the set carried Undo');

if (failures.length) {
    printerr(failures.join('\n'));
    throw new Error(`${failures.length} mode switches changed the set in use, its styles or the stored settings`);
}
print('Every mode card and the way back keep the set in use');
