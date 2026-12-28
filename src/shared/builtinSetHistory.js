// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

// The values the built-in sets shipped with in earlier versions, so a full
// copy of a built-in set stored before the library kept only the user's
// changes (styles.js:builtinSetChanges) can tell the values it kept from an
// older version from the user's own. builtinSetHistory.json holds a short
// hash of each value (historyKey) and is generated from the git history of
// the built-in sets by tools/generate-builtin-history.js; it is read only
// while such a copy is stored.

const HISTORY_FILE = 'builtinSetHistory.json';

// The value of a key with the keys of its objects sorted, so equal values
// read the same.
export function canonicalJson(value) {
    if (Array.isArray(value))
        return `[${value.map(canonicalJson).join(',')}]`;
    if (value && typeof value === 'object') {
        return `{${Object.keys(value).sort().filter(key => value[key] !== undefined)
            .map(key => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
    }
    return JSON.stringify(value ?? null);
}

// A value of a built-in set at a path ('style/<id>/<unit>', 'style/<id>',
// 'setting/<key>'), as 48 bits of its SHA-1: a value the user chose that
// hashes like a shipped one by chance would be dropped, once in about 10^10.
export function historyKey(setId, path, value) {
    return GLib.compute_checksum_for_string(GLib.ChecksumType.SHA1,
        `${setId}\n${path}\n${canonicalJson(value)}`, -1).slice(0, 12);
}

// A data file next to this module; throws when it cannot be read.
export function readShippedJson(name) {
    const file = Gio.File.new_for_uri(import.meta.url).get_parent().get_child(name);
    const [, contents] = file.load_contents(null);
    return JSON.parse(new TextDecoder().decode(contents));
}

let shipped = null;

function readHistory() {
    if (shipped)
        return shipped;
    shipped = new Set();
    try {
        for (const key of String(readShippedJson(HISTORY_FILE).keys ?? '').match(/[\da-f]{12}/g) ?? [])
            shipped.add(key);
    } catch (error) {
        // Without the file every value counts as the user's: nothing is lost.
        logError(error, 'Simple Taskbar: reading the values of earlier built-in sets');
    }
    return shipped;
}

// Whether the built-in set shipped the value at the path in some version.
export function shippedBefore(setId, path, value) {
    return readHistory().has(historyKey(setId, path, value));
}
