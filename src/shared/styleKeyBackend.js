// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {defaultPanelWindowSettingKey} from './defaultPanelWindowSettings.js';
import {newSettings, releaseSettings} from './settingsRegistry.js';
import {drawsShippedPadding, inheritedStyleRefs, isUntouchedStyle, libraryEffectiveStyle} from './styleInheritance.js';
import {outlinedEffectText} from './styleEffects.js';
import {GROUP_STYLES, OPEN_STYLED_KEY} from './styleGroupData.js';
import {STYLE_KEY_DEFAULTS} from './styleKeyDefaults.js';
import {OPTION_KEYS, OPTION_PLACE_IDS, THEME_LOCKED_KEYS, placeOptionKeys} from './styleOptions.js';
import {
    STYLE_ASSIGNMENTS_KEY,
    STYLE_LIBRARY_KEY,
    SET_THEME_KEY_NAMES,
    parseAssignments,
    parseLibrary,
} from './styles.js';
import {
    ACCENT_COLOR_KEY,
    OPTION_OVERRIDE_LOCKS,
    PANEL_TRANSPARENCY_KEYS,
    SETTING_OVERRIDE_LOCKS,
    INDICATOR_THEME_COLOR,
    NO_TEXT_COLOR,
    STYLE_PLACES,
    accentColor,
    blendedStyle,
    drawnPlaceStyle,
    isOptionsOnlyStyle,
    panelTransparencyValues,
    placeHasDirection,
    styleFieldValue,
} from './stylePlaces.js';
import {PADDING_KEYS, turningPaddingText} from './stylePadding.js';
import {SURFACE_EFFECT_KEYS, WINDOWS_XP_PLAIN_PLACES} from './surfaceEffectPlaces.js';

const INTERFACE_SCHEMA = 'org.gnome.desktop.interface';

// The theme keys of the bar and the Dock.
const BAR_THEME_KEYS = new Set(SET_THEME_KEY_NAMES);

// A stored setting a style overrides, for the panel and the GNOME top panel.
// Settings the default GNOME panel keeps a twin of under a name of its own
// (panelModeSettings.js:defaultPanelTwinKey); a style sets both.
const DEFAULT_PANEL_TWINS = Object.freeze({});

function overriddenKeys(key) {
    return [...new Set([key, defaultPanelWindowSettingKey(key), DEFAULT_PANEL_TWINS[key] ?? key])];
}

const OVERRIDABLE_KEYS = new Set([
    ...STYLE_PLACES.flatMap(place => place.overrides.flatMap(([key]) => overriddenKeys(key))),
    ...OPTION_KEYS.flatMap(overriddenKeys),
    ...Object.values(PANEL_TRANSPARENCY_KEYS).flatMap(keys => overriddenKeys(keys.dynamic)),
]);

// The keys of the text colors and of the text shadows of each style group.
// A text takes the shadow of its own style or of the popup or card it is in,
// all of one group.
const GROUP_TEXT_KEYS = (() => {
    const groups = new Map();
    for (const {group, places} of GROUP_STYLES) {
        const keys = groups.get(group.id) ?? {colors: new Set(), shadows: new Set()};
        groups.set(group.id, keys);
        for (const place of STYLE_PLACES.filter(({id}) => places.includes(id))) {
            for (const [key, field] of place.entries) {
                if (/^(element:)?text$/.test(field))
                    keys.colors.add(key);
                else if (/^(element:)?textShadow$/.test(field))
                    keys.shadows.add(key);
            }
        }
    }
    return [...groups.values()];
})();

// A bar follows the windows that touch it while its Window touching state
// has a style of its own; one it only inherits draws the same as Normal.
// Whether the Window touching state of a bar has a style that draws: one
// with every switch off and nothing parked in Background or Border is
// untouched (styleInheritance.js:effectiveStyle) and leaves Dynamic
// Transparency off, as no style does (fix list F28). Background off with a
// colour parked draws nothing there, as in Normal.
function touching(assignments, keys, styleOf) {
    return Boolean(assignments[keys.touched]) && !isUntouchedStyle(styleOf(keys.touched));
}

// The accent color of GNOME, where the system has one.
function interfaceSettings() {
    const schema = Gio.SettingsSchemaSource.get_default()?.lookup(INTERFACE_SCHEMA, true);
    return schema?.has_key('accent-color') ? newSettings({settings_schema: schema}) : null;
}

// The places of the styles that draw a surface effect. Not only those with
// its key: the Start button and the clock have a second set of keys for the
// same background.
const effectStylePlaces = ids => new Set(GROUP_STYLES.filter(({places}) => places.some(id => ids.includes(id)))
    .flatMap(({places}) => places));
const EFFECT_STYLE_PLACES = effectStylePlaces(Object.keys(SURFACE_EFFECT_KEYS));
const WINDOWS_XP_PLAIN_STYLE_PLACES = effectStylePlaces(WINDOWS_XP_PLAIN_PLACES);

// Answers the keys the style places draw with, like a Gio.Settings that
// cannot be written. Each value is resolved from the style its place uses,
// and a change of a style, of the styles in use or of a panel theme emits
// changed:: only for the keys whose value changed.
export class StyleKeyBackend {
    constructor() {
        this._settings = null;
        this._values = new Map();
        this._overrides = new Map();
        this._handlers = new Map();
        this._bySignal = new Map();
        this._nextHandlerId = 1;
        this._sourceIds = [];
        this._interface = null;
        this._interfaceId = 0;
        this._updateId = 0;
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
        this._interface = interfaceSettings();
        [this._values, this._overrides] = this._resolve();
        const watched = [
            STYLE_LIBRARY_KEY,
            STYLE_ASSIGNMENTS_KEY,
            ...OPTION_OVERRIDE_LOCKS,
        ];
        for (const key of watched)
            this._sourceIds.push(settings.connect(`changed::${key}`, () => this._update()));
        // Switching a theme runs the panel mode transition from its own
        // handler, which saves the settings of the previous mode first. The
        // transparency follows once that is done, as it did when the themes
        // wrote it themselves.
        const themes = Object.values(PANEL_TRANSPARENCY_KEYS)
            .flatMap(keys => [...keys.opaqueThemes, ...keys.lockedOpaqueThemes]);
        for (const key of new Set(themes))
            this._sourceIds.push(settings.connect(`changed::${key}`, () => this._queueUpdate()));
        this._interfaceId = this._interface?.connect('changed::accent-color', () => this._update()) ?? 0;
    }

    // Whether the styles are read from these settings.
    attachedTo(settings) {
        return this._settings === settings;
    }

    _queueUpdate() {
        if (this._updateId)
            return;

        this._updateId = GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
            this._updateId = 0;
            this._update();
            return GLib.SOURCE_REMOVE;
        });
    }

    destroy() {
        if (this._updateId)
            GLib.source_remove(this._updateId);
        this._updateId = 0;
        for (const id of this._sourceIds)
            this._settings.disconnect(id);
        this._sourceIds = [];
        if (this._interfaceId)
            this._interface.disconnect(this._interfaceId);
        this._interfaceId = 0;
        releaseSettings(this._interface);
        this._interface = null;
        this._handlers.clear();
        this._bySignal.clear();
    }

    has(key) {
        return STYLE_KEY_DEFAULTS.has(key);
    }

    // Whether a style can override the stored setting.
    overridable(key) {
        return OVERRIDABLE_KEYS.has(key);
    }

    // Whether a style overrides the stored setting now.
    overrides(key) {
        return this._overrides.has(key);
    }

    _resolve() {
        // A key no place draws with keeps its default, such as a state of
        // a highlight its element never shows (stylePlaces.js:
        // HIGHLIGHT_PLACE_STATES), which the highlight still reads as one
        // without a style.
        const values = new Map([...STYLE_KEY_DEFAULTS].map(([key, [, value]]) => [key, value]));
        const settings = this._settings;
        const library = parseLibrary(settings.get_string(STYLE_LIBRARY_KEY));
        // The Windows XP look draws its own taskbar, as if it had no style.
        // The look once took the style off the taskbar itself, and the set
        // in use was no longer in use after the return (N38).
        const stored = {...settings.get_value(STYLE_ASSIGNMENTS_KEY).deepUnpack()};
        if (settings.get_boolean('windows-xp-theme-enabled'))
            delete stored.taskbar;
        const assignments = parseAssignments(library, stored);
        // A state without a style of its own draws the style of the state
        // it inherits from, and a style the fields it inherits
        // (styleInheritance.js).
        const inherited = inheritedStyleRefs(library, assignments);
        const styleOf = id => libraryEffectiveStyle(library, assignments[id] ?? inherited[id]);
        const context = {accent: accentColor(this._interface?.get_string('accent-color'))};
        values.set(ACCENT_COLOR_KEY, context.accent);
        values.set(OPEN_STYLED_KEY, Boolean(assignments.iconOpen) &&
            !settings.get_boolean('windows-xp-theme-enabled'));
        // The style a place draws, with its background in its surface effect
        // where they mix. The Windows 10 theme draws no effect, and the
        // Windows XP theme none on some places.
        const windowsXp = settings.get_boolean('windows-xp-theme-enabled');
        const blends = id => EFFECT_STYLE_PLACES.has(id) && !settings.get_boolean('windows-10-theme-enabled') &&
            !(windowsXp && WINDOWS_XP_PLAIN_STYLE_PLACES.has(id));
        const drawn = (id, style) => {
            const own = drawnPlaceStyle(id, style);
            return blends(id) ? blendedStyle(own) : own;
        };
        for (const place of STYLE_PLACES) {
            const style = drawn(place.id,
                styleOf(place.id) ?? (place.fallback ? styleOf(place.fallback) : null));
            const placeContext = {...context, axis: placeHasDirection(place)};
            for (const [key, field] of place.entries)
                values.set(key, styleFieldValue(style, field, STYLE_KEY_DEFAULTS.get(key)[1], placeContext));
        }
        // The bar padding a built-in set ships turns with a bar at the left or
        // right (barShape.js:turnedPadding). The Windows XP look never does.
        for (const id of windowsXp ? [] : ['taskbar', 'taskbarTouched']) {
            if (drawsShippedPadding(library, assignments[id] ?? inherited[id]))
                values.set(PADDING_KEYS[id], turningPaddingText(values.get(PADDING_KEYS[id])));
        }
        // The bar draws its transparency from these keys, so a Background
        // off reaches it as the full transparency of the drawn style.
        for (const keys of Object.values(PANEL_TRANSPARENCY_KEYS)) {
            const transparency = panelTransparencyValues(keys, drawn(keys.place, styleOf(keys.place)),
                drawn(keys.touched, styleOf(keys.touched)),
                touching(assignments, keys, styleOf), {
                    enabled: STYLE_KEY_DEFAULTS.get(keys.enabled)[1],
                    level: STYLE_KEY_DEFAULTS.get(keys.level)[1],
                    dynamicLevel: STYLE_KEY_DEFAULTS.get(keys.dynamicLevel)[1],
                }, keys.opaqueThemes.some(key => settings.get_boolean(key)),
                keys.lockedOpaqueThemes.some(key => settings.get_boolean(key)));
            for (const [key, value] of Object.entries(transparency))
                values.set(key, value);
        }
        // The shadow of a text of the color None still draws.
        for (const {colors, shadows} of GROUP_TEXT_KEYS) {
            if (![...colors].some(key => values.get(key) === NO_TEXT_COLOR))
                continue;
            for (const key of shadows)
                values.set(key, outlinedEffectText(values.get(key)));
        }
        return [values, this._resolveOverrides(styleOf, context, assignments)];
    }

    // The stored settings the styles in use override. The settings have no
    // control of their own, so one a style leaves to the theme draws its
    // default. A place locked by a theme draws what the theme stored.
    _resolveOverrides(styleOf, context, assignments) {
        const overrides = new Map();
        const locked = SETTING_OVERRIDE_LOCKS.some(key => this._settings.get_boolean(key));
        const places = STYLE_PLACES.filter(place => place.overrides.length && !(place.locked && locked));
        for (const place of places) {
            for (const [key] of place.overrides) {
                for (const target of overriddenKeys(key))
                    overrides.set(target, this._settings.get_default_value(target).deepUnpack());
            }
        }
        // While a set styles one state of the indicators, the other one
        // without a style keeps the colour of the theme, though the custom
        // colours switch of the two is on.
        const indicatorStyled = places.some(place => place.id.startsWith('indicator') && styleOf(place.id));
        for (const place of places) {
            const style = drawnPlaceStyle(place.id,
                styleOf(place.id) ?? (place.fallback ? styleOf(place.fallback) : null));
            if (!style && indicatorStyled && place.id.startsWith('indicator')) {
                for (const [key] of place.overrides.filter(([, field]) => field === 'bgAlpha')) {
                    for (const target of overriddenKeys(key))
                        overrides.set(target, INDICATOR_THEME_COLOR);
                }
            }
            if (!style)
                continue;

            for (const [key, field, condition] of place.overrides) {
                if (!styleFieldValue(style, condition, false, context))
                    continue;

                const value = styleFieldValue(style, field, null, context);
                for (const target of overriddenKeys(key))
                    overrides.set(target, value);
            }
        }
        // An option a style leaves out keeps the stored setting. Under the
        // Windows XP, Windows 10 and macOS Dock modes the settings they
        // write are the mode's.
        const optionsLocked = OPTION_OVERRIDE_LOCKS.some(key => this._settings.get_boolean(key));
        for (const placeId of OPTION_PLACE_IDS) {
            const place = STYLE_PLACES.find(entry => entry.id === placeId);
            const style = styleOf(placeId) ?? (place?.fallback ? styleOf(place.fallback) : null);
            const options = style?.options ?? {};
            // A bar a style draws takes the text colour of the theme of that
            // style, also under the macOS Dock theme, whose stored light
            // theme suits only its own bar look (N34). The theme a style
            // leaves out is the default, as applySetTheme stores for a set
            // that names none. Windows XP draws its own bar under any style.
            const drawsBar = optionsLocked && !this._settings.get_boolean('windows-xp-theme-enabled') &&
                style && !isOptionsOnlyStyle(style);
            for (const key of placeOptionKeys(placeId)) {
                if (drawsBar && BAR_THEME_KEYS.has(key)) {
                    const value = key in options ? options[key] : this._settings.get_default_value(key).deepUnpack();
                    for (const target of overriddenKeys(key))
                        overrides.set(target, value);
                    continue;
                }
                if (!(key in options) || (optionsLocked && THEME_LOCKED_KEYS.has(key)))
                    continue;
                for (const target of overriddenKeys(key))
                    overrides.set(target, options[key]);
            }
        }
        for (const keys of Object.values(PANEL_TRANSPARENCY_KEYS)) {
            for (const target of overriddenKeys(keys.dynamic))
                overrides.set(target, touching(assignments, keys, styleOf));
        }
        return overrides;
    }

    _update() {
        const [values, overrides] = this._resolve();
        const changed = [...values.keys()].filter(key => values.get(key) !== this._values.get(key));
        for (const key of new Set([...overrides.keys(), ...this._overrides.keys()])) {
            if (overrides.get(key) !== this._overrides.get(key) || overrides.has(key) !== this._overrides.has(key))
                changed.push(key);
        }
        this._values = values;
        this._overrides = overrides;
        if (!changed.length)
            return;

        this._emit('change-event', null);
        for (const key of changed) {
            this._emit(`changed::${key}`, key);
            this._emit('changed', key);
        }
    }

    _emit(signal, key) {
        const handlers = this._bySignal.get(signal);
        if (!handlers)
            return;

        for (const handler of [...handlers]) {
            try {
                handler.callback(this, key);
            } catch (error) {
                logError(error, `Style key handler for ${signal}`);
            }
        }
    }

    _value(key) {
        if (this._overrides.has(key))
            return this._overrides.get(key);
        // A handler of a setting a style no longer overrides reads it here.
        if (OVERRIDABLE_KEYS.has(key))
            return this._settings.get_value(key).deepUnpack();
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
        if (OVERRIDABLE_KEYS.has(key))
            return new GLib.Variant(this._settings.get_default_value(key).get_type_string(), this._value(key));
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
        const handler = {signal, callback, owner: null};
        this._handlers.set(id, handler);
        if (!this._bySignal.has(signal))
            this._bySignal.set(signal, new Set());
        this._bySignal.get(signal).add(handler);
        return id;
    }

    disconnect(id) {
        const handler = this._handlers.get(id);
        if (!handler)
            return;

        this._handlers.delete(id);
        const handlers = this._bySignal.get(handler.signal);
        handlers.delete(handler);
        if (!handlers.size)
            this._bySignal.delete(handler.signal);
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
                this.disconnect(id);
        }
    }
}
