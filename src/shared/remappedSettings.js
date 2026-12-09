// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

export class RemappedSettings {
    constructor(settings) {
        this._settings = settings;
    }

    _settingKey(key) {
        return key;
    }

    // The element whose style stands for an element of these settings.
    _styleElement(elementId) {
        return elementId;
    }

    // The styles of the elements, as these settings name them.
    get styles() {
        const styles = this._settings.styles;
        const map = id => this._styleElement(id);
        return {
            style: id => styles.style(map(id)),
            firstStyle: (...ids) => styles.firstStyle(...ids.map(map)),
            surface: (id, options) => styles.surface(map(id), options),
            surfaceOf: (style, options) => styles.surfaceOf(style, options),
            get accent() {
                return styles.accent;
            },
        };
    }

    _settingSignal(signal) {
        if (!signal.startsWith('changed::'))
            return signal;

        const key = signal.slice('changed::'.length);
        if (key.startsWith('style:'))
            return `changed::style:${this._styleElement(key.slice('style:'.length))}`;

        return `changed::${this._settingKey(key)}`;
    }

    _settingSignals(signal) {
        return [this._settingSignal(signal)];
    }

    _settingArguments(args) {
        const remapped = [];
        for (let index = 0; index < args.length; index++) {
            const arg = args[index];
            if (typeof arg !== 'string') {
                remapped.push(arg);
                continue;
            }

            const handler = args[++index];
            for (const signal of this._settingSignals(arg))
                remapped.push(signal, handler);
        }
        return remapped;
    }

    get_boolean(key) {
        return this._settings.get_boolean(this._settingKey(key));
    }

    get_string(key) {
        return this._settings.get_string(this._settingKey(key));
    }

    get_int(key) {
        return this._settings.get_int(this._settingKey(key));
    }

    get_double(key) {
        return this._settings.get_double(this._settingKey(key));
    }

    get_strv(key) {
        return this._settings.get_strv(this._settingKey(key));
    }

    get_value(key) {
        return this._settings.get_value(this._settingKey(key));
    }

    get_default_value(key) {
        return this._settings.get_default_value(this._settingKey(key));
    }

    get_user_value(key) {
        return this._settings.get_user_value(this._settingKey(key));
    }

    set_boolean(key, value) {
        return this._settings.set_boolean(this._settingKey(key), value);
    }

    set_string(key, value) {
        return this._settings.set_string(this._settingKey(key), value);
    }

    set_int(key, value) {
        return this._settings.set_int(this._settingKey(key), value);
    }

    set_strv(key, value) {
        return this._settings.set_strv(this._settingKey(key), value);
    }

    set_value(key, value) {
        return this._settings.set_value(this._settingKey(key), value);
    }

    is_writable(key) {
        return this._settings.is_writable(this._settingKey(key));
    }

    reset(key) {
        this._settings.reset(this._settingKey(key));
    }

    bind(key, object, property, flags) {
        this._settings.bind(this._settingKey(key), object, property, flags);
    }

    connect(signal, handler) {
        return this._settings.connect(this._settingSignal(signal), handler);
    }

    disconnect(id) {
        this._settings.disconnect(id);
    }

    connectObject(...args) {
        this._settings.connectObject(...this._settingArguments(args));
    }

    disconnectObject(owner) {
        this._settings.disconnectObject(owner);
    }
}

export class CachedSettings extends RemappedSettings {
    constructor(settings) {
        super(settings);
        this._cache = new Map();
        this._changeEventId = settings.connect('change-event', () => {
            this._cache.clear();
            return false;
        });
    }

    destroy() {
        this._settings.disconnect(this._changeEventId);
        this._changeEventId = 0;
        this._cache.clear();
    }

    _cached(type, key, compute) {
        const cacheKey = `${type}:${key}`;
        if (this._cache.has(cacheKey))
            return this._cache.get(cacheKey);

        const value = compute();
        this._cache.set(cacheKey, value);
        return value;
    }

    _computeInt(key) {
        return this._settings.get_int(this._settingKey(key));
    }

    get_boolean(key) {
        return this._cached('boolean', key, () => super.get_boolean(key));
    }

    get_string(key) {
        return this._cached('string', key, () => super.get_string(key));
    }

    get_int(key) {
        return this._cached('int', key, () => this._computeInt(key));
    }
}
