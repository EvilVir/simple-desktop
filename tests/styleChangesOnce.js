// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// Applying a set changes thousands of style keys at once. An element
// restyles once for each change event of the settings, not once for each
// key (settingsUtils.js:connectChangesOnce), and still ends with the look
// of the set. Before, the Shell restyled the same elements for every key
// and stopped for seconds on Apply.

import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';

import {connectElementStyles, elementSurface} from '../src/shared/elementStyle.js';
import {ELEMENT_STATE_PLACES} from '../src/shared/elementStylePlaces.js';
import {createRoutedSettings} from '../src/shared/routedSettings.js';
import {
    STYLE_LIBRARY_KEY,
    applySet,
    builtinSetRef,
    librarySet,
    parseLibrary,
} from '../src/shared/styles.js';

function assert(condition, message) {
    if (!condition)
        throw new Error(message);
}

// connectObject() of the Shell (misc/signalTracker.js), as far as these
// handlers use it.
const connections = new Map();
GObject.Object.prototype.connectObject = function (...args) {
    const owner = args.pop();
    for (let index = 0; index < args.length; index += 2) {
        const list = connections.get(owner) ?? [];
        list.push([this, this.connect(args[index], args[index + 1])]);
        connections.set(owner, list);
    }
};
GObject.Object.prototype.disconnectObject = function (owner) {
    for (const [object, id] of connections.get(owner) ?? []) {
        if (object === this)
            object.disconnect(id);
    }
};

const schema = 'org.gnome.shell.extensions.simple-taskbar';
const settings = createRoutedSettings(new Gio.Settings({schema_id: schema}),
    new Gio.Settings({schema_id: `${schema}.legacy`}));
const flush = () => {
    const context = GLib.MainContext.default();
    while (context.pending())
        context.iteration(false);
};

const places = ELEMENT_STATE_PLACES.map(([id]) => id);
const look = () => JSON.stringify(places.map(id => elementSurface(settings, id)));
const owner = {};
let events = 0;
let calls = 0;
let seen = null;
settings.connectObject('change-event', () => {
    events++;
    return false;
}, owner);
connectElementStyles(settings, places, () => {
    calls++;
    seen = look();
}, owner);

const results = [];
for (const id of ['darkAcrylic', 'originalLight', 'lightAcrylic']) {
    events = 0;
    calls = 0;
    const ref = builtinSetRef(id);
    applySet(settings, ref, librarySet(parseLibrary(settings.get_string(STYLE_LIBRARY_KEY)), ref));
    flush();
    assert(calls > 0, `${id}: the elements did not restyle`);
    assert(calls <= events, `${id}: the elements restyled ${calls} times in ${events} change events`);
    assert(seen === look(), `${id}: the last restyle did not see the look of the set`);
    results.push(`${id} ${calls} in ${events}`);
}
settings.disconnectObject(owner);
globalThis.print(`PASS styleChangesOnce: restyles per applied set ${results.join(', ')}`);
