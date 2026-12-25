// SPDX-License-Identifier: GPL-2.0-or-later
// The Shell stores the carried settings in the set in use a moment after a
// change (styleSetState.js:StyleSetCapture). A change written in parts
// (settingsUtils.js:writeChanges: Apply, a mode card) keeps the profile
// transition on from its first part to its last, and the Shell can be busy
// for longer than that moment between two parts (a rebuild of the bar). A
// store there put half of the settings of a set being applied into it (N44:
// Light Acrylic counted as changed right after Apply, so the next Apply
// asked to apply the original, and a left-over preview put Dark Acrylic
// back). The store waits for the end of the transition; a transition left
// on by preferences that died is turned off at enable
// (extension.js:_runStartupMigrations), which lets the store run again.
// Here the parts are written by hand with the capture's own timer running
// in between, so nothing depends on timing.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const {createRoutedSettings} = await import('../src/shared/routedSettings.js');
const {clearInterruptedProfileTransition} = await import('../src/shared/panelModeProfiles.js');
const {StyleSetCapture, setInUse, startPreview} = await import('../src/shared/styleSetState.js');
const {applySet, builtinSetRef, captureSettings, isBuiltinSetChanged, librarySet, parseLibrary, sameValue} =
    await import('../src/shared/styles.js');

const SCHEMA = 'org.gnome.shell.extensions.simple-taskbar';
const TRANSITION = 'panel-profile-transition';
const main = new Gio.Settings({schema_id: SCHEMA});
const sources = [main, main.get_child('dock'), main.get_child('default-panel')];
const noLegacy = {settings_schema: {list_keys: () => []}};
const routed = () => createRoutedSettings(new Gio.Settings({schema_id: SCHEMA}), noLegacy);
routed().destroy();
const prefs = routed();
const shell = routed();
const library = () => parseLibrary(main.get_string('style-library'));
// Runs the main loop for longer than the delay of the store (500 ms).
function idle(ms = 900) {
    const end = GLib.get_monotonic_time() + ms * 1000;
    while (GLib.get_monotonic_time() < end) {
        if (!GLib.MainContext.default().iteration(false))
            GLib.usleep(10000);
    }
}
// Every stored value, by schema and key.
function stored() {
    const values = new Map();
    for (const source of sources) {
        for (const key of source.settings_schema.list_keys())
            values.set(`${source.schema_id} ${key}`, [source, key, source.get_user_value(key)]);
    }
    return values;
}
function write([source, key, value]) {
    if (value)
        source.set_value(key, value);
    else
        source.reset(key);
}

const LIGHT = builtinSetRef('lightAcrylic');
const problems = [];

// What Apply of Light Acrylic stores on a fresh install, as the first Apply
// of the audit did, taken once; then the fresh install again.
const before = stored();
applySet(prefs, LIGHT, librarySet(library(), LIGHT));
idle(50);
const after = stored();
for (const entry of before.values())
    write(entry);
idle(50);
const changed = [...after.entries()]
    .filter(([id, [, , value]]) => {
        const [, , old] = before.get(id);
        return id !== `${SCHEMA} ${TRANSITION}` && !(value === null ? old === null : old !== null && value.equal(old));
    })
    .map(([, entry]) => entry);
if (changed.length < 20)
    throw new Error(`Light Acrylic changes only ${changed.length} stored values`);

// The Shell on the fresh install; the set page of Light Acrylic opens.
const capture = new StyleSetCapture(shell);
idle();
const start = main.get_string('style-library');
startPreview(prefs, LIGHT, librarySet(library(), LIGHT));
idle();

// Apply in parts: the transition on, half of the settings, the marker gone.
main.set_boolean(TRANSITION, true);
const half = Math.ceil(changed.length / 2);
changed.slice(0, half).forEach(write);
main.set_string('style-preview', '');
idle();
if (main.get_string('style-library') !== start)
    problems.push(`a store in the middle of the change wrote the library: ${main.get_string('style-library').slice(0, 300)}`);

// The rest, and the end of the transition.
changed.slice(half).forEach(write);
main.set_boolean(TRANSITION, false);
idle();
const inUse = setInUse(shell, library());
if (inUse?.ref !== LIGHT)
    problems.push(`after the change ${inUse?.ref ?? 'no set'} is in use, not Light Acrylic`);
else if (!sameValue(captureSettings(shell), inUse.set.settings))
    problems.push('Light Acrylic does not hold the settings the desktop has');
if (isBuiltinSetChanged(library(), LIGHT))
    problems.push('Light Acrylic, just applied, counts as changed');

// A transition left on by preferences that died: the store waits, and the
// enable of the extension turns it off, after which the store runs.
const KEY = 'taskbar-show-minimized-windows';
main.set_boolean(TRANSITION, true);
idle();
prefs.set_boolean(KEY, !prefs.get_boolean(KEY));
idle();
const held = () => librarySet(library(), LIGHT).settings[KEY];
if (held() !== undefined && held() === `${prefs.get_boolean(KEY)}`)
    problems.push(`${KEY} was stored while the transition was on`);
clearInterruptedProfileTransition(shell);
idle();
if (held() !== `${prefs.get_boolean(KEY)}` &&
    !(held() === undefined && prefs.get_default_value(KEY).equal(new GLib.Variant('b', prefs.get_boolean(KEY)))))
    problems.push(`${KEY} ${prefs.get_boolean(KEY)} was not stored once the transition was turned off (the set holds ${held()})`);

capture.destroy();
prefs.destroy();
shell.destroy();
if (problems.length)
    throw new Error(`${problems.length} problems:\n${problems.join('\n')}`);
print(`PASS captureWaitsForChange: a change of ${changed.length} values in two parts reaches the set only whole`);
