// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {StyleService} from './styleService.js';

const SETTINGS_ROUTES = Object.freeze([
    {schema: 'dock', prefix: 'dock-', keys: ['active-dock-axis', 'blur-my-shell-dock-mode']},
    {schema: 'default-panel', prefix: 'default-panel-', keys: []},
]);

function moveLegacyValues(legacySettings, routedSettings) {
    for (const key of legacySettings.settings_schema.list_keys()) {
        const value = legacySettings.get_user_value(key);
        if (!value)
            continue;

        // A key the current schemas dropped has nowhere to go.
        if (routedSettings.settings_schema.has_key(key) &&
            routedSettings.get_user_value(key) === null)
            routedSettings.set_value(key, value);
        legacySettings.reset(key);
    }
}

export function createRoutedSettings(mainSettings, legacySettings) {
    const routes = SETTINGS_ROUTES.map(route => ({
        ...route,
        settings: mainSettings.get_child(route.schema),
    }));
    const styles = new StyleService();
    const routedSettings = new RoutedSettings(mainSettings, routes, styles);
    styles.attach(routedSettings);
    moveLegacyValues(legacySettings, routedSettings);
    return routedSettings;
}

class RoutedSettings {
    constructor(mainSettings, routes, styles) {
        this.mainSettings = mainSettings;
        this._routes = routes;
        // The style of each element, whose changes are signals "changed::style:<id>".
        this.styles = styles;
        this._allSettings = [mainSettings, ...routes.map(route => route.settings), styles];
        this._connections = new Map();
        this._nextConnectionId = 1;
        this.settings_schema = {
            list_keys: () => this._allSettings.flatMap(settings =>
                settings.settings_schema.list_keys()),
            has_key: key => this._target(key).settings_schema.has_key(key),
            get_key: key => this._target(key).settings_schema.get_key(key),
        };
    }

    destroy() {
        this.styles.destroy();
    }

    get schema_id() {
        return this.mainSettings.schema_id;
    }

    _target(key) {
        if (this.styles.has(key))
            return this.styles;

        const route = this._routes.find(candidate =>
            key.startsWith(candidate.prefix) || candidate.keys.includes(key));
        return route ? route.settings : this.mainSettings;
    }

    _signalTargets(signal) {
        return signal.startsWith('changed::')
            ? [this._target(signal.slice('changed::'.length))]
            : this._allSettings;
    }

    get_boolean(key) {
        return this._target(key).get_boolean(key);
    }

    get_string(key) {
        return this._target(key).get_string(key);
    }

    get_int(key) {
        return this._target(key).get_int(key);
    }

    get_double(key) {
        return this._target(key).get_double(key);
    }

    get_strv(key) {
        return this._target(key).get_strv(key);
    }

    get_value(key) {
        return this._target(key).get_value(key);
    }

    get_default_value(key) {
        return this._target(key).get_default_value(key);
    }

    get_user_value(key) {
        return this._target(key).get_user_value(key);
    }

    set_boolean(key, value) {
        return this._target(key).set_boolean(key, value);
    }

    set_double(key, value) {
        return this._target(key).set_double(key, value);
    }

    set_string(key, value) {
        return this._target(key).set_string(key, value);
    }

    set_int(key, value) {
        return this._target(key).set_int(key, value);
    }

    set_strv(key, value) {
        return this._target(key).set_strv(key, value);
    }

    set_value(key, value) {
        return this._target(key).set_value(key, value);
    }

    is_writable(key) {
        return this._target(key).is_writable(key);
    }

    reset(key) {
        this._target(key).reset(key);
    }

    bind(key, object, property, flags) {
        this._target(key).bind(key, object, property, flags);
    }

    delay() {
        for (const settings of this._allSettings)
            settings.delay();
    }

    apply() {
        for (const settings of this._allSettings)
            settings.apply();
    }

    connect(signal, handler) {
        const id = this._nextConnectionId++;
        this._connections.set(id, this._signalTargets(signal).map(settings =>
            [settings, settings.connect(signal, handler)]));
        return id;
    }

    disconnect(id) {
        for (const [settings, handlerId] of this._connections.get(id))
            settings.disconnect(handlerId);
        this._connections.delete(id);
    }

    connectObject(...args) {
        const owner = args.pop();
        for (let index = 0; index < args.length; index += 2) {
            const signal = args[index];
            const handler = args[index + 1];
            for (const settings of this._signalTargets(signal))
                settings.connectObject(signal, handler, owner);
        }
    }

    disconnectObject(owner) {
        for (const settings of this._allSettings)
            settings.disconnectObject(owner);
    }
}
