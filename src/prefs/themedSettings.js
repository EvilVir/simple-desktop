// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Gio from 'gi://Gio';

import {isThemedKey, themedKey, themedSettingKeys} from '../shared/themedKeys.js';
import {newSettings} from '../shared/settingsRegistry.js';

let systemSettings = null;

function lookupSettings(schemaId, key) {
    const schema = Gio.SettingsSchemaSource.get_default()?.lookup(schemaId, true);
    return schema?.has_key(key) ? newSettings({settings_schema: schema}) : null;
}

function getSystemSettings() {
    systemSettings ??= {
        desktop: lookupSettings('org.gnome.desktop.interface', 'color-scheme'),
        accessibility: lookupSettings('org.gnome.desktop.a11y.interface', 'high-contrast'),
    };
    return systemSettings;
}

// GNOME Shell draws the default scheme dark, and high contrast is dark too.
function systemUsesLightTheme() {
    const {desktop, accessibility} = getSystemSettings();
    return !accessibility?.get_boolean('high-contrast') &&
        desktop?.get_string('color-scheme') === 'prefer-light';
}

// The theme chosen under Theme and Styling: the system theme while that is
// followed, else the chosen one. With textColor, only the chosen theme
// counts, as it is the text color of a custom background color, which
// stops following the system. With startMenu, a Start menu theme chosen
// without the panel theme counts, and the GNOME Shell one is the system
// theme, as the Shell draws its menus in it.
function prefsUsesLightTheme(settings, {keyPrefix = '', textColor = false, startMenu = false} = {}) {
    if (startMenu && !settings.get_boolean('start-menu-follow-panel-theme')) {
        const theme = settings.get_string('start-menu-theme');
        return theme === 'shell' ? systemUsesLightTheme() : theme === 'light';
    }

    if (!textColor && settings.get_boolean(`${keyPrefix}panel-theme-follow-system`))
        return systemUsesLightTheme();

    return settings.get_string(`${keyPrefix}panel-theme`) === 'light';
}

// The settings seen by rows that edit the values of the active theme. Each
// themed key reads and writes the key of that theme, and every other key is
// passed through. When the theme changes, bindings move to the keys of the
// new theme and each themed change handler runs, without writing anything.
export class ThemedSettings {
    constructor(settings, {keyPrefix = '', textColor = false, startMenu = false} = {}) {
        this._settings = settings;
        this._themeOptions = {keyPrefix, textColor, startMenu};
        this._light = prefsUsesLightTheme(settings, this._themeOptions);
        this._syncingTheme = false;
        this._bindings = new Map();
        this._handlers = new Map();
        this._nextHandlerId = 1;
        this._themeConnections = [];

        const sync = () => this._syncTheme();
        const themeKeys = textColor
            ? [`${keyPrefix}panel-theme`]
            : [`${keyPrefix}panel-theme-follow-system`, `${keyPrefix}panel-theme`];
        if (startMenu)
            themeKeys.push('start-menu-follow-panel-theme', 'start-menu-theme');
        for (const key of themeKeys)
            this._themeConnections.push([settings, settings.connect(`changed::${key}`, sync)]);
        if (!textColor) {
            const {desktop, accessibility} = getSystemSettings();
            if (desktop)
                this._themeConnections.push([desktop, desktop.connect('changed::color-scheme', sync)]);
            if (accessibility) {
                this._themeConnections.push([accessibility,
                    accessibility.connect('changed::high-contrast', sync)]);
            }
        }
    }

    destroy() {
        for (const [settings, id] of this._themeConnections)
            settings.disconnect(id);
        this._themeConnections = [];
        for (const id of [...this._handlers.keys()])
            this.disconnect(id);
        this._bindings.clear();
    }

    get light() {
        return this._light;
    }

    // The settings under the theme, whose keys are read as they are named.
    get baseSettings() {
        return this._settings;
    }

    // True while the rows move to the values of a new theme, so that a
    // handler can tell this from an edit.
    get syncingTheme() {
        return this._syncingTheme;
    }

    get settings_schema() {
        return this._settings.settings_schema;
    }

    get schema_id() {
        return this._settings.schema_id;
    }

    get isDefaultPanelWindows() {
        return this._settings.isDefaultPanelWindows;
    }

    get isDock() {
        return this._settings.isDock;
    }

    // Every key that holds a value of the active theme.
    themedKeys() {
        return themedSettingKeys(this._light);
    }

    // Settings with the same theme, or one narrowed by options, and bindings
    // of their own, for a dialog that releases them when it closes.
    fork(options = {}) {
        return new ThemedSettings(this._settings, {...this._themeOptions, ...options});
    }

    _key(key) {
        return themedKey(key, this._light);
    }

    _syncTheme() {
        const light = prefsUsesLightTheme(this._settings, this._themeOptions);
        if (light === this._light)
            return;

        this._light = light;
        this._syncingTheme = true;
        try {
            for (const [object, properties] of this._bindings) {
                for (const [property, {key, flags}] of properties) {
                    Gio.Settings.unbind(object, property);
                    this._settings.bind(this._key(key), object, property, flags);
                }
            }
            for (const [id, {key, themeChanged, handler}] of [...this._handlers]) {
                if ((key !== null || themeChanged) && this._handlers.has(id))
                    handler(this, key);
            }
        } finally {
            this._syncingTheme = false;
        }
    }

    get_boolean(key) {
        return this._settings.get_boolean(this._key(key));
    }

    get_string(key) {
        return this._settings.get_string(this._key(key));
    }

    get_int(key) {
        return this._settings.get_int(this._key(key));
    }

    get_double(key) {
        return this._settings.get_double(this._key(key));
    }

    get_strv(key) {
        return this._settings.get_strv(this._key(key));
    }

    get_value(key) {
        return this._settings.get_value(this._key(key));
    }

    get_default_value(key) {
        return this._settings.get_default_value(this._key(key));
    }

    get_user_value(key) {
        return this._settings.get_user_value(this._key(key));
    }

    set_boolean(key, value) {
        return this._settings.set_boolean(this._key(key), value);
    }

    set_string(key, value) {
        return this._settings.set_string(this._key(key), value);
    }

    set_int(key, value) {
        return this._settings.set_int(this._key(key), value);
    }

    set_double(key, value) {
        return this._settings.set_double(this._key(key), value);
    }

    set_strv(key, value) {
        return this._settings.set_strv(this._key(key), value);
    }

    set_value(key, value) {
        return this._settings.set_value(this._key(key), value);
    }

    is_writable(key) {
        return this._settings.is_writable(this._key(key));
    }

    reset(key) {
        this._settings.reset(this._key(key));
    }

    delay() {
        this._settings.delay();
    }

    apply() {
        this._settings.apply();
    }

    bind(key, object, property, flags) {
        if (isThemedKey(key)) {
            if (!this._bindings.has(object))
                this._bindings.set(object, new Map());
            this._bindings.get(object).set(property, {key, flags});
        } else {
            this._bindings.get(object)?.delete(property);
        }
        this._settings.bind(this._key(key), object, property, flags);
    }

    // A themed handler listens to the keys of both themes and runs for the
    // active one, and again when the theme changes. A theme-changed handler
    // runs only when the theme changes.
    connect(signal, handler) {
        const id = this._nextHandlerId++;
        if (signal === 'theme-changed') {
            this._handlers.set(id, {key: null, themeChanged: true, handler, ids: []});
            return id;
        }

        const key = signal.startsWith('changed::') ? signal.slice('changed::'.length) : null;
        if (key === null || !isThemedKey(key)) {
            this._handlers.set(id, {key: null, handler, ids: [this._settings.connect(signal, handler)]});
            return id;
        }

        const ids = [false, true].map(light => {
            const themeKey = themedKey(key, light);
            return this._settings.connect(`changed::${themeKey}`, () => {
                if (this._light === light)
                    handler(this, key);
            });
        });
        this._handlers.set(id, {key, handler, ids});
        return id;
    }

    disconnect(id) {
        const connection = this._handlers.get(id);
        if (!connection)
            return;

        for (const handlerId of connection.ids)
            this._settings.disconnect(handlerId);
        this._handlers.delete(id);
    }
}
