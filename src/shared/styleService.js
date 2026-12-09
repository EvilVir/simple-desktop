// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Gio from 'gi://Gio';

import {STYLE_ELEMENT_IDS} from './styleElements.js';
import {
    COLOR_SOURCE,
    STYLE_ASSIGNMENTS_KEY,
    STYLE_LIBRARY_KEY,
    libraryStyle,
    parseLibrary,
    readAssignments,
} from './styles.js';
import {accentColor, styleSurface} from './styleSurface.js';

const KEY_PREFIX = 'style:';
const INTERFACE_SCHEMA = 'org.gnome.desktop.interface';

// The signal a change of the look of an element emits on the settings.
export function styleSignal(elementId) {
    return `changed::${KEY_PREFIX}${elementId}`;
}

function usesAccent(style) {
    if (!style)
        return false;

    const sources = [
        style.background.source,
        style.background.gradient.enabled ? style.background.gradient.source : null,
        style.border.source,
        style.text.source,
    ];
    return sources.includes(COLOR_SOURCE.ACCENT) || sources.includes(COLOR_SOURCE.DOMINANT);
}

// The style each element uses, answered through the settings: an element
// is a key "style:<id>" that emits changed:: when its look changes, whether
// through the library, the assignments or the accent colour of GNOME.
export class StyleService {
    constructor() {
        this._settings = null;
        this._interface = null;
        this._styles = new Map();
        this._accent = accentColor();
        this._handlers = new Map();
        this._nextHandlerId = 1;
        this._sourceIds = [];
        this.settings_schema = {
            list_keys: () => [],
            has_key: () => false,
            get_key: () => null,
        };
    }

    attach(settings) {
        this._settings = settings;
        this._readAccent();
        this._styles = this._resolve();
        for (const key of [STYLE_LIBRARY_KEY, STYLE_ASSIGNMENTS_KEY])
            this._sourceIds.push([settings, settings.connect(`changed::${key}`, () => this._update())]);

        const source = Gio.SettingsSchemaSource.get_default();
        if (source?.lookup(INTERFACE_SCHEMA, true)?.has_key('accent-color')) {
            this._interface = new Gio.Settings({schema_id: INTERFACE_SCHEMA});
            this._sourceIds.push([this._interface, this._interface.connect('changed::accent-color', () => {
                this._readAccent();
                this._emitChanged(STYLE_ELEMENT_IDS.filter(id => usesAccent(this._styles.get(id))));
            })]);
        }
    }

    destroy() {
        for (const [settings, id] of this._sourceIds)
            settings.disconnect(id);
        this._sourceIds = [];
        this._handlers.clear();
        this._interface = null;
    }

    has(key) {
        return key.startsWith(KEY_PREFIX);
    }

    _readAccent() {
        this._accent = accentColor(this._interface?.get_string('accent-color'));
    }

    _resolve() {
        const library = parseLibrary(this._settings.get_string(STYLE_LIBRARY_KEY));
        const assignments = readAssignments(this._settings, library);
        return new Map(STYLE_ELEMENT_IDS.map(id => [id, libraryStyle(library, assignments[id])]));
    }

    _update() {
        const styles = this._resolve();
        const changed = STYLE_ELEMENT_IDS.filter(id =>
            JSON.stringify(styles.get(id)) !== JSON.stringify(this._styles.get(id)));
        this._styles = styles;
        this._emitChanged(changed);
    }

    // The style an element uses, or null for its original look.
    style(elementId) {
        return this._styles.get(elementId) ?? null;
    }

    // The first of the elements that has a style.
    firstStyle(...elementIds) {
        for (const id of elementIds) {
            const style = this.style(id);
            if (style)
                return style;
        }
        return null;
    }

    get accent() {
        return this._accent;
    }

    // What the style of an element draws, see styleSurface().
    surface(elementId, options = {}) {
        return this.surfaceOf(this.style(elementId), options);
    }

    surfaceOf(style, options = {}) {
        return styleSurface(style, {accent: this._accent, ...options});
    }

    _emitChanged(elementIds) {
        if (!elementIds.length)
            return;

        this._emit('change-event', null);
        for (const id of elementIds) {
            const key = `${KEY_PREFIX}${id}`;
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
                logError(error, `Style handler for ${signal}`);
            }
        }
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

    delay() {}

    apply() {}
}
