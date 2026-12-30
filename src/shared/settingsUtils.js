// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const settingsCache = new Map();

export function cachedSettings(key, createSettings) {
    if (!settingsCache.has(key)) {
        const settings = createSettings();
        if (!settings)
            return null;

        settingsCache.set(key, settings);
    }
    return settingsCache.get(key);
}

export function systemSettings(schemaId) {
    return cachedSettings(schemaId, () => new Gio.Settings({schema_id: schemaId}));
}

export function clearSettingsCache() {
    settingsCache.clear();
}

export function extensionDirectories(uuid) {
    return [GLib.get_user_data_dir(), ...GLib.get_system_data_dirs()]
        .map(directory => GLib.build_filenamev([directory, 'gnome-shell', 'extensions', uuid]));
}

function extensionInstalled(uuid) {
    return extensionDirectories(uuid).some(directory =>
        GLib.file_test(GLib.build_filenamev([directory, 'metadata.json']), GLib.FileTest.EXISTS));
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
