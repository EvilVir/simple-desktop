// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import GLib from 'gi://GLib';

// GNOME keeps an uninstalled extension in the enabled list, so the list alone
// is not enough.
function extensionInstalled(uuid) {
    return [GLib.get_user_data_dir(), ...GLib.get_system_data_dirs()].some(dir =>
        GLib.file_test(GLib.build_filenamev([dir, 'gnome-shell', 'extensions', uuid, 'metadata.json']),
            GLib.FileTest.EXISTS));
}

export function extensionEnabled(shellSettings, uuid) {
    return shellSettings.get_strv('enabled-extensions').includes(uuid) &&
        !shellSettings.get_strv('disabled-extensions').includes(uuid) &&
        extensionInstalled(uuid);
}

export function setInteger(settings, key, value) {
    if (settings.get_int(key) !== value)
        settings.set_int(key, value);
}

export function setString(settings, key, value) {
    if (settings.get_string(key) !== value)
        settings.set_string(key, value);
}

export function setBoolean(settings, key, value) {
    if (settings.get_boolean(key) !== value)
        settings.set_boolean(key, value);
}

export function setStringArray(settings, key, value) {
    const current = settings.get_strv(key);
    if (current.length !== value.length ||
        current.some((item, index) => item !== value[index])) {
        settings.set_strv(key, value);
    }
}

// GSettings aborts on a change of 256 keys or more of one schema at once
// (gsettings.c:settings_backend_keys_changed asserts), in the writing
// process and in every process that watches them. A batch that may write
// that many applies itself after each MAX_APPLIED_WRITES writes.
const MAX_APPLIED_WRITES = 200;

// A view of settings in delay mode that applies them after each
// MAX_APPLIED_WRITES writes; the caller applies the rest.
export function appliedInParts(settings) {
    let written = 0;
    return new Proxy(settings, {
        get(target, name) {
            const value = Reflect.get(target, name);
            if (typeof value !== 'function')
                return value;
            if (typeof name !== 'string' || !(name.startsWith('set_') || name === 'reset'))
                return value.bind(target);
            return (...args) => {
                const result = value.apply(target, args);
                if (++written >= MAX_APPLIED_WRITES) {
                    target.apply();
                    written = 0;
                }
                return result;
            };
        },
    });
}
