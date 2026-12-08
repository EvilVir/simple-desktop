// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import GLib from 'gi://GLib';

// Definitions and helpers for the System menu controls. The Shell and the
// preferences both load the category files and this module, so they import
// nothing from the Shell; the Shell objects come through the context that
// create() receives.

// Marks a string for translation. The Shell and the preferences translate it
// when they show it.
export const N_ = text => text;

export const CONTROL_TYPES = Object.freeze(['toggle', 'menu', 'slider', 'button']);

const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// A broken definition is logged and left out, so that one mistake doesn't
// stop the extension or the preferences from loading.
function invalid(message) {
    console.error(`Simple Taskbar: System menu controls: ${message}`);
    return null;
}

function validId(id) {
    return typeof id === 'string' && ID_PATTERN.test(id);
}

function freezeChoices(choices) {
    return choices ? Object.freeze(choices.map(choice => Object.freeze({...choice}))) : null;
}

// A control. Fields:
// - id: unique in its category, lowercase words joined by '-';
// - type: 'toggle', 'menu', 'slider' or 'button';
// - title: the menu text, sentence case, in N_();
// - prefsTitle: the preferences text, Title Case, in N_(); defaults to title;
// - icon: a symbolic icon name;
// - minShellVersion, maxShellVersion: optional Shell major versions;
// - menu: choices, static [{id, label, action}] with labels in N_(), and
//   toggle, true when the menu also turns the control on and off;
// - slider: min, max, step, and applyOnRelease to write only when the
//   pointer is released;
// - create(ctx): wires the control at runtime and returns its binding, or
//   null when the system can't use it. It may return a Promise.
export function defineControl(control) {
    if (!validId(control.id))
        return invalid(`invalid control id ${control.id}`);
    if (!CONTROL_TYPES.includes(control.type))
        return invalid(`invalid type of control ${control.id}: ${control.type}`);
    if (!control.title || !control.icon || typeof control.create !== 'function')
        return invalid(`control ${control.id} needs a title, an icon and create()`);
    if (control.type === 'slider' && !(control.max > control.min))
        return invalid(`slider ${control.id} needs min < max`);
    if (control.type === 'menu' && control.choices && !Array.isArray(control.choices))
        return invalid(`menu ${control.id} needs an array of choices`);

    return Object.freeze({
        prefsTitle: control.title,
        toggle: false,
        step: 0,
        applyOnRelease: false,
        ...control,
        choices: freezeChoices(control.choices),
    });
}

// A category. Fields: id, title (menu, sentence case), prefsTitle (Title
// Case), icon and controls, in the order they are shown.
export function defineCategory({id, title, prefsTitle = title, icon, controls}) {
    if (!validId(id) || !title || !icon)
        return invalid(`category ${id} needs a valid id, a title and an icon`);

    const ids = new Set();
    const valid = [];
    for (const control of controls) {
        if (!control)
            continue;
        if (ids.has(control.id)) {
            invalid(`duplicate control ${control.id} in category ${id}`);
            continue;
        }
        ids.add(control.id);
        valid.push(control);
    }
    return Object.freeze({id, title, prefsTitle, icon, controls: Object.freeze(valid)});
}

export function controlKey(category, control) {
    return `${category.id}.${control.id}`;
}

export function controlAvailableForShell(control, shellVersion) {
    return (!control.minShellVersion || shellVersion >= control.minShellVersion) &&
        (!control.maxShellVersion || shellVersion <= control.maxShellVersion);
}

function readNumber(settings, key) {
    switch (settings.get_value(key).get_type_string()) {
    case 'd':
        return settings.get_double(key);
    case 'i':
        return settings.get_int(key);
    case 'u':
        return settings.get_uint(key);
    default:
        return null;
    }
}

function writeNumber(settings, key, value) {
    switch (settings.get_value(key).get_type_string()) {
    case 'd':
        settings.set_double(key, value);
        break;
    case 'i':
        settings.set_int(key, Math.round(value));
        break;
    case 'u':
        settings.set_uint(key, Math.max(0, Math.round(value)));
        break;
    }
}

function readChoice(settings, key) {
    const value = settings.get_value(key);
    switch (value.get_type_string()) {
    case 's':
        return settings.get_string(key);
    case 'b':
        return settings.get_boolean(key);
    default:
        return readNumber(settings, key);
    }
}

function writeChoice(settings, key, value) {
    switch (settings.get_value(key).get_type_string()) {
    case 's':
        settings.set_string(key, value);
        break;
    case 'b':
        settings.set_boolean(key, value);
        break;
    default:
        writeNumber(settings, key, value);
    }
}

// A switch for a boolean GSettings key. invert shows the opposite value.
export function gsettingsToggle({schema, key, invert = false, ...control}) {
    return defineControl({
        ...control,
        type: 'toggle',
        create(ctx) {
            const settings = ctx.settings(schema, [key]);
            if (!settings)
                return null;

            const sync = () => ctx.setValue(settings.get_boolean(key) !== invert);
            ctx.connect(settings, `changed::${key}`, sync);
            sync();
            return {set: value => settings.set_boolean(key, value !== invert)};
        },
    });
}

// Choices for a string, enum, boolean or number GSettings key. Each choice
// is {id, label, value}; value defaults to id.
export function gsettingsChoice({schema, key, choices, ...control}) {
    return defineControl({
        ...control,
        type: 'menu',
        choices,
        create(ctx) {
            const settings = ctx.settings(schema, [key]);
            if (!settings)
                return null;

            const valueOf = choice => choice.value ?? choice.id;
            const sync = () => {
                const value = readChoice(settings, key);
                ctx.setValue(choices.find(choice => valueOf(choice) === value)?.id ?? null);
            };
            ctx.connect(settings, `changed::${key}`, sync);
            sync();
            return {
                select: id => {
                    const choice = choices.find(other => other.id === id);
                    if (choice)
                        writeChoice(settings, key, valueOf(choice));
                },
            };
        },
    });
}

// A slider for a double or integer GSettings key, from min to max.
export function gsettingsRange({schema, key, ...control}) {
    return defineControl({
        ...control,
        type: 'slider',
        create(ctx) {
            const settings = ctx.settings(schema, [key]);
            if (!settings || readNumber(settings, key) === null)
                return null;

            const sync = () => ctx.setValue(readNumber(settings, key));
            ctx.connect(settings, `changed::${key}`, sync);
            sync();
            return {set: value => writeNumber(settings, key, value)};
        },
    });
}

// A button that runs activate(ctx) when clicked. The menu closes after it.
export function actionButton({activate, available = null, ...control}) {
    return defineControl({
        ...control,
        type: 'button',
        create(ctx) {
            if (available && !available(ctx))
                return null;
            return {activate: () => activate(ctx)};
        },
    });
}

// A switch for a boolean D-Bus property. The control is available while the
// service owns the name and has the property.
export function dbusPropertyToggle({bus, name, path, iface, property, invert = false, ...control}) {
    return defineControl({
        ...control,
        type: 'toggle',
        async create(ctx) {
            const sync = proxy => {
                const value = ctx.dbusGet(proxy, property);
                ctx.setAvailable(typeof value === 'boolean');
                if (typeof value === 'boolean')
                    ctx.setValue(value !== invert);
            };
            const proxy = await ctx.dbusProxy({bus, name, path, iface, onChanged: sync});
            if (!proxy)
                return null;

            sync(proxy);
            return {
                set: value => ctx.dbusSet(proxy, property, new GLib.Variant('b', value !== invert)),
            };
        },
    });
}

// Seconds since the epoch.
export function nowSeconds() {
    return Math.floor(GLib.get_real_time() / 1000000);
}

// The start of the next day in local time, in seconds since the epoch.
export function tomorrowSeconds() {
    const now = GLib.DateTime.new_now_local();
    const midnight = GLib.DateTime.new_local(
        now.get_year(), now.get_month(), now.get_day_of_month(), 0, 0, 0);
    return midnight.add_days(1).to_unix();
}
