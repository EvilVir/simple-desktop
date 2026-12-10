// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import GLib from 'gi://GLib';

import {STYLE_KEY_DEFAULTS} from './styleKeyDefaults.js';
import {
    STYLE_ASSIGNMENTS_KEY,
    STYLE_LIBRARY_KEY,
    libraryStyle,
    parseAssignments,
    parseLibrary,
} from './styleLibrary.js';
import {STYLE_PLACES, styleFieldValue} from './stylePlaces.js';

// Answers the keys the style places draw with, like a Gio.Settings that
// cannot be written. Each value is resolved from the style its place uses,
// and a change of a style, of the styles in use or of a panel theme emits
// changed:: only for the keys whose value changed.
export class StyleKeyBackend {
    constructor() {
        this._settings = null;
        this._values = new Map();
        this._handlers = new Map();
        this._nextHandlerId = 1;
        this._sourceIds = [];
        this.settings_schema = {
            // The keys are not stored, so a profile neither holds nor sets
            // them.
            list_keys: () => [],
            has_key: () => false,
            get_key: key => ({
                range_check: () => STYLE_KEY_DEFAULTS.has(key),
                get_value_type: () => new GLib.VariantType(STYLE_KEY_DEFAULTS.get(key)[0]),
            }),
        };
    }

    // The settings the library, the assignments and the panel themes are
    // read from.
    attach(settings) {
        this._settings = settings;
        this._values = this._resolve();
        const watched = [
            STYLE_LIBRARY_KEY,
            STYLE_ASSIGNMENTS_KEY,
            ...new Set(STYLE_PLACES.map(place => place.themeKey)),
        ];
        for (const key of watched)
            this._sourceIds.push(settings.connect(`changed::${key}`, () => this._update()));
    }

    destroy() {
        for (const id of this._sourceIds)
            this._settings.disconnect(id);
        this._sourceIds = [];
        this._handlers.clear();
    }

    has(key) {
        return STYLE_KEY_DEFAULTS.has(key);
    }

    _resolve() {
        const values = new Map();
        const settings = this._settings;
        const library = parseLibrary(settings.get_string(STYLE_LIBRARY_KEY));
        const assignments = parseAssignments(library,
            settings.get_value(STYLE_ASSIGNMENTS_KEY).deepUnpack());
        for (const place of STYLE_PLACES) {
            const style = libraryStyle(library, assignments[place.id]);
            const panelTheme = settings.get_string(place.themeKey) === 'light' ? 'light' : 'dark';
            for (const [key, field, theme] of place.entries) {
                const fallback = STYLE_KEY_DEFAULTS.get(key)[1];
                const value = styleFieldValue(style, field,
                    theme === 'panel' ? panelTheme : theme ?? 'dark', fallback);
                values.set(key, value);
            }
        }
        return values;
    }

    _update() {
        const values = this._resolve();
        const changed = [...values.keys()].filter(key => values.get(key) !== this._values.get(key));
        this._values = values;
        if (!changed.length)
            return;

        this._emit('change-event', null);
        for (const key of changed) {
            this._emit(`changed::${key}`, key);
            this._emit('changed', key);
        }
    }

    _emit(signal, key) {
        for (const handler of [...this._handlers.values()]) {
            if (handler.signal !== signal)
                continue;

            try {
                handler.callback(this, key);
            } catch (error) {
                logError(error, `Style key handler for ${signal}`);
            }
        }
    }

    _value(key) {
        if (!this._values.has(key))
            throw new Error(`No style key ${key}`);

        return this._values.get(key);
    }

    get_boolean(key) {
        return this._value(key);
    }

    get_string(key) {
        return this._value(key);
    }

    get_int(key) {
        return this._value(key);
    }

    get_double(key) {
        return this._value(key);
    }

    get_value(key) {
        return new GLib.Variant(STYLE_KEY_DEFAULTS.get(key)[0], this._value(key));
    }

    get_default_value(key) {
        const [type, value] = STYLE_KEY_DEFAULTS.get(key);
        return new GLib.Variant(type, value);
    }

    get_user_value() {
        return null;
    }

    _refuseWrite(key) {
        console.warn(`Simple Taskbar: ${key} comes from a named style and cannot be set`);
        return false;
    }

    set_boolean(key) {
        return this._refuseWrite(key);
    }

    set_string(key) {
        return this._refuseWrite(key);
    }

    set_int(key) {
        return this._refuseWrite(key);
    }

    set_double(key) {
        return this._refuseWrite(key);
    }

    set_strv(key) {
        return this._refuseWrite(key);
    }

    set_value(key) {
        return this._refuseWrite(key);
    }

    reset() {}

    is_writable() {
        return false;
    }

    delay() {}

    apply() {}

    bind(key, object, property) {
        object[property] = this._value(key);
        this.connect(`changed::${key}`, () => {
            object[property] = this._value(key);
        });
    }

    connect(signal, callback) {
        const id = this._nextHandlerId++;
        this._handlers.set(id, {signal, callback, owner: null});
        return id;
    }

    disconnect(id) {
        this._handlers.delete(id);
    }

    connectObject(...args) {
        const owner = args.pop();
        for (let index = 0; index < args.length; index += 2) {
            const id = this.connect(args[index], args[index + 1]);
            this._handlers.get(id).owner = owner;
            // Connect flags may follow a handler.
            if (typeof args[index + 2] === 'number')
                index++;
        }
    }

    disconnectObject(owner) {
        for (const [id, handler] of this._handlers) {
            if (handler.owner === owner)
                this._handlers.delete(id);
        }
    }
}
