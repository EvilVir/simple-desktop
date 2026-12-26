// SPDX-License-Identifier: GPL-2.0-or-later
// The icon size and the thickness of a bar fit each other (panelSizing.js),
// and a fit is taken back once its cause goes (fix list F4: raising Icon
// Size left the bar thick for good, lowering Thickness left the icons
// small). Through the path of the preferences (styleGroupPage.js:writeSet,
// also for the Dock) and that of the Shell (panelModeController.js, on
// stored settings alone): one jump and step by step, a size set by hand,
// Restore, new settings objects, mode cards, a set applied and restored,
// and the built-in sets left as they ship.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

Gio.resources_register(Gio.Resource.load(
    '/usr/share/gnome-shell/org.gnome.Shell.Extensions.src.gresource'));
const {writeSet} = await import('../src/prefs/styleGroupPage.js');
const {applyMode} = await import('../src/prefs/panelModeGroup.js');
const {PanelModeController} = await import('../src/panel/panelModeController.js');
const {iconEdgeReserve} = await import('../src/shared/panelSizing.js');
const {createRoutedSettings} = await import('../src/shared/routedSettings.js');
const {writeChanges} = await import('../src/shared/settingsUtils.js');
const {optionStyleId} = await import('../src/shared/styleOptions.js');
const {captureSetInUse, endPreview, restoreOriginalSet, startPreview} = await import('../src/shared/styleSetState.js');
const {
    addSet, applySet, builtinSetRef, isBuiltinSetChanged, librarySet, newEditedStyle, normalizeStyle, originalStyle,
    parseLibrary, serializeLibrary,
} = await import('../src/shared/styles.js');

const SCHEMA = 'org.gnome.shell.extensions.simple-taskbar';
const main = new Gio.Settings({schema_id: SCHEMA});
const sources = [main, main.get_child('dock'), main.get_child('default-panel')];
const noLegacy = {settings_schema: {list_keys: () => []}};
const routed = () => createRoutedSettings(new Gio.Settings({schema_id: SCHEMA}), noLegacy);
const problems = [];
let prefs = routed();
let shell = null;
let controller = null;

function flush() {
    while (GLib.MainContext.default().iteration(false))
        ;
}

// The Shell side: the corrections extension.js connects
// (panelSettingsSignals.js:connectPanelSizingSignals).
function startShell() {
    shell = routed();
    controller = new PanelModeController(shell, {enforceIntegerSetting: () => false, applySettings: () => {}},
        {onDefaultPanelChanged: () => {}, onWindowsXpModeChanged: () => {}});
    controller.applyInitialSettings();
    for (const key of ['icon-size', 'panel-height', 'icon-edge-padding', 'panel-height-follow-icon-size'])
        shell.connect(`changed::${key}`, () => controller?.correctSizingSetting(key));
    flush();
}

// The signals of the Shell stay connected to its dropped settings, so
// controller?. keeps them quiet.
function stopShell() {
    controller = null;
    shell.destroy();
    flush();
}

function fresh() {
    for (const source of sources) {
        for (const key of source.settings_schema.list_keys().filter(name => source.get_user_value(name)))
            source.reset(key);
    }
    routed().destroy();
    flush();
}

const library = () => parseLibrary(main.get_string('style-library'));
const apply = ref => {
    applySet(prefs, ref, librarySet(library(), ref));
    flush();
};
function edit(ref, values) {
    writeSet(prefs, ref, set => {
        for (const [key, value] of Object.entries(values)) {
            const id = optionStyleId(key);
            const style = normalizeStyle(set.styles[id] ?? newEditedStyle(id));
            if (value === null)
                delete style.options[key];
            else
                style.options[key] = value;
            set.styles[id] = style;
        }
    });
    flush();
}
// Restore original of the style that holds the option.
function restoreStyle(ref, key) {
    const id = optionStyleId(key);
    writeSet(prefs, ref, set => {
        const original = originalStyle(ref, id);
        if (original)
            set.styles[id] = original;
        else
            delete set.styles[id];
    });
    flush();
}
function expect(what, actual, wanted) {
    if (JSON.stringify(actual) !== JSON.stringify(wanted))
        problems.push(`${what}: ${JSON.stringify(actual)} (expected ${JSON.stringify(wanted)})`);
}
const steps = (from, to) => Array.from({length: Math.abs(to - from)}, (_, i) => from + Math.sign(to - from) * (i + 1));

// The preferences, on a built-in set that holds its sizes, one that holds
// none and a set of the user's own, for the taskbar and the Dock.
function checkSet(name, ref, bar) {
    const height = bar === 'dock' ? 'dock-panel-height' : 'panel-height';
    const sizes = () => [prefs.get_int('icon-size'), prefs.get_int(height)];
    const setText = () => JSON.stringify(librarySet(library(), ref).styles);
    const at = text => `${name}, ${bar}: ${text}`;
    apply(ref);
    if (prefs.get_boolean(`${height}-follow-icon-size`))
        edit(ref, {[`${height}-follow-icon-size`]: false});
    // The thickness the switch left, now the user's.
    edit(ref, {[height]: prefs.get_int(height) + 1});
    const before = setText();
    const [icon, thick] = sizes();
    const reserve = iconEdgeReserve({isDock: bar === 'dock', get_int: key => prefs.get_int(key),
        get_boolean: key => prefs.get_boolean(key), get_string: key => prefs.get_string(key)});
    const own = {icon: librarySet(library(), ref).styles[optionStyleId('icon-size')]?.options['icon-size'] ?? null,
        thick: librarySet(library(), ref).styles[optionStyleId(height)]?.options[height] ?? null};
    const big = thick - reserve + 30;
    const thin = reserve + 8;

    edit(ref, {'icon-size': big});
    expect(at('larger icons'), sizes(), [big, big + reserve]);
    prefs.destroy();
    prefs = routed();
    edit(ref, {'icon-size': own.icon});
    expect(at('icons restored'), sizes(), [icon, thick]);
    expect(at('the set after it'), setText(), before);
    steps(icon, big).forEach(size => edit(ref, {'icon-size': size}));
    expect(at('icons dragged up'), sizes(), [big, big + reserve]);
    steps(big, icon + 1).forEach(size => edit(ref, {'icon-size': size}));
    edit(ref, {'icon-size': own.icon});
    expect(at('icons dragged down'), sizes(), [icon, thick]);
    expect(at('the set after the drag'), setText(), before);

    edit(ref, {[height]: thin});
    expect(at('thinner bar'), sizes(), [8, thin]);
    edit(ref, {[height]: thin + 2});
    expect(at('thicker by 2'), sizes(), [10, thin + 2]);
    edit(ref, {[height]: own.thick});
    expect(at('thickness restored'), sizes(), [icon, thick]);
    expect(at('the set after the thickness'), setText(), before);
    edit(ref, {[height]: thin});
    restoreStyle(ref, height);
    edit(ref, {[`${height}-follow-icon-size`]: false});
    expect(at('Restore of the bar'), sizes()[0], icon);
    edit(ref, {[height]: thin});
    edit(ref, {[`${height}-follow-icon-size`]: true});
    expect(at('a bar that follows its icons'), sizes()[0], icon);
    edit(ref, {[`${height}-follow-icon-size`]: false});
    edit(ref, {[height]: own.thick});

    // A size set by hand is the user's.
    edit(ref, {'icon-size': big});
    edit(ref, {[height]: big + reserve + 10});
    edit(ref, {'icon-size': 20});
    expect(at('thickness set by hand'), sizes(), [20, big + reserve + 10]);
    edit(ref, {[height]: reserve + 15});
    edit(ref, {'icon-size': 12});
    edit(ref, {[height]: thick});
    expect(at('icons set by hand'), sizes(), [12, thick]);
    // As far as the icons still need.
    edit(ref, {[height]: reserve + 12, 'icon-size': 12});
    edit(ref, {'icon-size': 60});
    edit(ref, {'icon-size': 30});
    expect(at('icons lowered in part'), sizes(), [30, 30 + reserve]);

    // Another set and back, then the original.
    const [left, other] = [sizes(), builtinSetRef('lightAcrylic')];
    startPreview(prefs, other, librarySet(library(), other));
    endPreview(prefs);
    apply(other);
    expect(at('Light Acrylic counts as changed'), isBuiltinSetChanged(library(), other), false);
    apply(ref);
    expect(at('back from another set'), sizes(), left);
    edit(ref, {'icon-size': 12});
    expect(at('taken back after it'), sizes(), [12, 12 + reserve]);
    if (ref.startsWith('builtin:')) {
        restoreOriginalSet(prefs, ref);
        expect(at('changed after Restore Original'), isBuiltinSetChanged(library(), ref), false);
    }
}

for (const bar of ['taskbar', 'dock']) {
    for (const name of ['darkAcrylic', 'originalDark', 'own']) {
        fresh();
        if (bar === 'dock') {
            applyMode(prefs, 'dock');
            prefs.set_boolean('dock-panel-mode', true);
        }
        let ref = builtinSetRef(name);
        if (name === 'own') {
            const created = addSet(library(), {...librarySet(library(), builtinSetRef('darkAcrylic')), name: 'Mine'});
            main.set_string('style-library', serializeLibrary(created.library));
            ref = created.ref;
        }
        checkSet(name, ref, bar);
    }
}

// The Shell, on stored settings alone (gsettings), without a set.
{
    fresh();
    startShell();
    const sizes = () => [main.get_int('icon-size'), main.get_int('panel-height')];
    const set = (key, value) => {
        if (value === null)
            main.reset(key);
        else
            main.set_int(key, value);
        flush();
    };
    const stored = () => ['icon-size', 'panel-height', 'icon-size-chosen', 'panel-height-chosen']
        .filter(key => main.get_user_value(key));
    const [icon, thick] = sizes();
    expect('a fresh install', [sizes(), stored()], [[32, 51], []]);
    const reserve = iconEdgeReserve(shell);
    set('icon-size', 80);
    expect('gsettings: larger icons', sizes(), [80, 80 + reserve]);
    set('icon-size', null);
    expect('gsettings: icons reset', [sizes(), stored()], [[icon, thick], []]);
    steps(icon, 80).forEach(size => set('icon-size', size));
    steps(80, icon).forEach(size => set('icon-size', size));
    expect('gsettings: icons step by step', sizes(), [icon, thick]);
    set('panel-height', 30);
    expect('gsettings: thinner bar', sizes(), [30 - reserve, 30]);
    stopShell();
    startShell();
    expect('gsettings: after a restart', sizes(), [30 - reserve, 30]);
    set('panel-height', null);
    expect('gsettings: thickness reset', sizes(), [icon, thick]);

    set('panel-height', 30);
    main.set_boolean('panel-height-follow-icon-size', true);
    flush();
    expect('gsettings: a bar that follows its icons', sizes()[0], icon);
    main.reset('panel-height-follow-icon-size');
    set('panel-height', null);

    // A size set by hand, also one the fit wrote before.
    set('icon-size', 80);
    set('panel-height', 120);
    set('panel-height', 80 + reserve);
    set('icon-size', 32);
    expect('gsettings: thickness set by hand', sizes(), [32, 80 + reserve]);
    set('panel-height', null);

    // Every mode card and back.
    set('icon-size', 80);
    for (const mode of ['dock', 'default-panel', 'windows-xp', 'windows-10', 'macos-dock']) {
        for (const next of [mode, 'taskbar']) {
            const settings = routed();
            writeChanges(settings, target => applyMode(target, next));
            settings.destroy();
            flush();
        }
        expect(`gsettings: back from ${mode}`, sizes(), [80, 80 + reserve]);
    }
    set('icon-size', null);
    expect('gsettings: icons reset after the modes', sizes(), [icon, thick]);

    // The preferences and the Shell together: the stored settings stay as
    // they are while a set holds the sizes, and each built-in set shows and
    // keeps what it ships.
    for (const id of ['darkAcrylic', 'lightAcrylic', 'originalDark', 'originalLight']) {
        const ref = builtinSetRef(id);
        apply(ref);
        captureSetInUse(shell);
        flush();
        expect(`${id} counts as changed`, isBuiltinSetChanged(library(), ref), false);
        const shown = () => [shell.get_int('icon-size'), shell.get_int('panel-height')];
        const first = shown();
        edit(ref, {'panel-height-follow-icon-size': false, 'icon-size': 90});
        expect(`${id}: icons of 90 px`, shown()[0], 90);
        restoreOriginalSet(prefs, ref);
        flush();
        if (!id.startsWith('original'))
            expect(`${id}: Restore Original`, shown(), first);
        edit(ref, {'icon-size': first[0]});
        restoreOriginalSet(prefs, ref);
        flush();
        expect(`${id}: sizes back`, shown(), first);
    }

    // Icons a thin bar of one set shrank go back to their size under a set
    // that leaves both out.
    fresh();
    const ref = builtinSetRef('originalDark');
    apply(ref);
    edit(ref, {'panel-height': 30});
    expect('a thin set', shell.get_int('icon-size'), 30 - reserve);
    apply(builtinSetRef('originalLight'));
    expect('the set after it', [shell.get_int('icon-size'), shell.get_int('panel-height')], [icon, thick]);
    stopShell();
}

prefs.destroy();
if (problems.length)
    throw new Error(`${problems.length} problems:\n${problems.join('\n')}`);
print('PASS sizeFit: icon size and thickness take back the changes they make to each other');
