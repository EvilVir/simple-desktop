// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {migrateRemovedBuiltinSets} from './builtinSetUpgrade.js';
import {migrateNotificationBadgeGradient} from './iconOverlaySettings.js';
import {keepRetiredBuiltinSets} from './retiredBuiltinSets.js';
import {childSettings, newSettings, releaseSettings} from './settingsRegistry.js';
import {writeChanges} from './settingsUtils.js';
import {StyleKeyBackend} from './styleKeyBackend.js';
import {migrateBuiltinCopies} from './styles.js';
import {migrateStyleGroups} from './styleGroups.js';
import {migrateStyleParts} from './stylePartMigration.js';
import {migrateStyleOptions} from './styleOptionMigration.js';
import {migrateThemedValues} from './themedKeys.js';

const SETTINGS_ROUTES = Object.freeze([
    {schema: 'dock', prefix: 'dock-', keys: ['active-dock-axis', 'blur-my-shell-dock-mode']},
    {schema: 'default-panel', prefix: 'default-panel-', keys: []},
]);

function moveLegacyValues(legacySettings, routedSettings) {
    for (const key of legacySettings.settings_schema.list_keys()) {
        const value = legacySettings.get_user_value(key);
        if (!value)
            continue;

        if (routedSettings.get_user_value(key) === null &&
            !routedSettings.set_value(key, value))
            continue;
        legacySettings.reset(key);
    }
}

export function createRoutedSettings(mainSettings, legacySettings) {
    const routes = SETTINGS_ROUTES.map(route => ({
        ...route,
        settings: childSettings(mainSettings, route.schema),
    }));
    const styleKeys = new StyleKeyBackend();
    const routedSettings = new RoutedSettings(mainSettings, routes, styleKeys);
    styleKeys.attach(routedSettings);
    moveLegacyValues(legacySettings, routedSettings);
    migrateRoutedSettings(routedSettings);
    return routedSettings;
}

// Runs when the settings are made and again on each rebuild of the
// extension: a mode or an imported profile can bring back values that belong
// into the set in use.
export function migrateRoutedSettings(routedSettings) {
    keepRetiredBuiltinSets(routedSettings);
    migrateRemovedBuiltinSets(routedSettings);
    migrateBuiltinCopies(routedSettings);
    migrateThemedValues(routedSettings);
    migrateNotificationBadgeGradient(routedSettings);
    migrateStyleGroups(routedSettings);
    migrateStyleParts(routedSettings);
    migrateStyleOptions(routedSettings);
}

class RoutedSettings {
    constructor(mainSettings, routes, styleKeys) {
        this.mainSettings = mainSettings;
        this._routes = routes;
        this._styleKeys = styleKeys;
        this._allSettings = [mainSettings, ...routes.map(route => route.settings), styleKeys];
        this._connections = new Map();
        this._nextConnectionId = 1;
        this.settings_schema = {
            list_keys: () => this._allSettings.flatMap(settings =>
                settings.settings_schema.list_keys()),
            has_key: key => this._target(key).settings_schema.has_key(key),
            get_key: key => this._target(key).settings_schema.get_key(key),
        };
    }

    // Whether a style sets the setting now, so the stored value does not
    // show.
    styled(key) {
        return this._styleKeys.overrides(key);
    }

    // The stored value of a setting, also while a style overrides it.
    storedValue(key) {
        return this._target(key).get_value(key);
    }

    destroy() {
        this._styleKeys.destroy();
    }

    get schema_id() {
        return this.mainSettings.schema_id;
    }

    // The keys of the style places come from the named styles.
    _target(key) {
        if (this._styleKeys.has(key))
            return this._styleKeys;

        const route = this._routes.find(candidate =>
            key.startsWith(candidate.prefix) || candidate.keys.includes(key));
        return route ? route.settings : this.mainSettings;
    }

    // A stored setting a style overrides is read from the style.
    _readTarget(key) {
        return this._styleKeys.overrides(key) ? this._styleKeys : this._target(key);
    }

    _signalTargets(signal) {
        if (!signal.startsWith('changed::'))
            return this._allSettings;

        const key = signal.slice('changed::'.length);
        return this._styleKeys.overridable(key) ? [this._target(key), this._styleKeys] : [this._target(key)];
    }

    get_boolean(key) {
        return this._readTarget(key).get_boolean(key);
    }

    get_string(key) {
        return this._readTarget(key).get_string(key);
    }

    get_int(key) {
        return this._readTarget(key).get_int(key);
    }

    get_double(key) {
        return this._readTarget(key).get_double(key);
    }

    get_strv(key) {
        return this._readTarget(key).get_strv(key);
    }

    get_value(key) {
        return this._readTarget(key).get_value(key);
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

    // Runs write(settings) with its writes sent together
    // (settingsUtils.js:writeChanges). GSettings never leaves delay mode, so
    // the batch writes through settings objects of its own and this one
    // keeps saving each change at once.
    batch(write) {
        const copy = this._copy(false);
        try {
            writeChanges(copy.settings, write);
        } finally {
            copy.release();
        }
    }

    // New objects of the same settings, and the function that frees them.
    // Settings that read the styles from themselves (createRoutedSettings)
    // give a copy that reads them from itself too: in delay mode a write of
    // the styles in use changes which keys the styles set (styled()).
    copy() {
        return this._copy(this._styleKeys.attachedTo(this));
    }

    _copy(ownStyles) {
        const main = newSettings({settings_schema: this.mainSettings.settings_schema,
            path: this.mainSettings.path});
        const routes = this._routes.map(route => ({...route, settings: childSettings(main, route.schema)}));
        const styleKeys = ownStyles ? new StyleKeyBackend() : this._styleKeys;
        const settings = new RoutedSettings(main, routes, styleKeys);
        if (ownStyles)
            styleKeys.attach(settings);
        return {
            settings,
            release: () => {
                if (ownStyles)
                    styleKeys.destroy();
                releaseSettings(main);
            },
        };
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
