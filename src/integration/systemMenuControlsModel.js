// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';

import {Extension, gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Config from 'resource:///org/gnome/shell/misc/config.js';
import * as Signals from 'resource:///org/gnome/shell/misc/signals.js';
import * as SystemActions from 'resource:///org/gnome/shell/misc/systemActions.js';
import * as Util from 'resource:///org/gnome/shell/misc/util.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import * as Keyboard from 'resource:///org/gnome/shell/ui/status/keyboard.js';
import * as Volume from 'resource:///org/gnome/shell/ui/status/volume.js';

import {controlKey, nowSeconds} from '../shared/systemMenuControls/api.js';
import {newSettings, releaseSettings} from '../shared/settingsRegistry.js';
import {commandArgv, parseFirstNumber, runCommand} from './systemMenuCommands.js';
import {
    addedSystemMenuItems,
    CONTROL_STATE_KEY,
    CONTROLS_KEY,
    ITEM_ORDER_KEY,
    SEPARATE_CATEGORIES_KEY,
} from '../shared/systemMenuEntries.js';
import {
    CUSTOM_ITEMS_KEY,
    CUSTOM_SLIDER,
    customItemProblem,
    encodeCustomItem,
} from '../shared/systemMenuCustomItems.js';

const SHELL_VERSION = parseInt(Config.PACKAGE_VERSION);
// A timer checks the clock at least this often, so that it also ends on
// time after a suspend.
const TIMER_CHECK_SECONDS = 60;
const SLIDER_GET_TIMEOUT = 2000;
const SLIDER_SET_TIMEOUT = 5000;
const SLIDER_SET_DELAY = 100;

// Shell objects for the controls, which can't import them because the
// preferences load the category files too.
const RUNTIME_MODULES = Object.freeze({
    Clutter,
    Keyboard,
    Main,
    MessageTray,
    Meta,
    PopupMenu,
    Shell,
    St,
    SystemActions,
    Util,
    Volume,
});

function logControlError(id, error) {
    logError(error, `Simple Taskbar: System menu control ${id}`);
}

function busFor(bus) {
    return bus === 'system' ? Gio.BusType.SYSTEM : Gio.BusType.SESSION;
}

function translateChoices(choices) {
    return (choices ?? []).map(choice => ({...choice, label: _(choice.label)}));
}

// What create() of a control receives. Everything it connects or starts
// through it ends when the control is destroyed.
class ControlContext {
    constructor(model, instance) {
        this._model = model;
        this._instance = instance;
        this._connections = [];
        this._timers = new Map();
        this._lastTimer = 0;
        this._watches = [];
        this._cancellable = new Gio.Cancellable();
        this._destroyed = false;
    }

    get id() {
        return this._instance.key;
    }

    get destroyed() {
        return this._destroyed;
    }

    get cancellable() {
        return this._cancellable;
    }

    get shellVersion() {
        return SHELL_VERSION;
    }

    get modules() {
        return RUNTIME_MODULES;
    }

    get extension() {
        return Extension.lookupByURL(import.meta.url);
    }

    get extensionSettings() {
        return this._model.settings;
    }

    gettext(text) {
        return _(text);
    }

    setAvailable(available) {
        this._update({availableFlag: Boolean(available)});
    }

    setValue(value) {
        this._update({value});
    }

    setChecked(checked) {
        this._update({checked: Boolean(checked)});
    }

    setChoices(choices) {
        this._update({choices: choices.map(choice => ({...choice}))});
    }

    setSubtitle(subtitle) {
        this._update({subtitle: subtitle || null});
    }

    _update(fields) {
        if (!this._destroyed)
            this._instance.update(fields);
    }

    get state() {
        return this._model.loadState(this.id);
    }

    setState(state) {
        if (!this._destroyed)
            this._model.saveState(this.id, state);
    }

    // A GSettings object, or null when the schema or one of the keys is
    // missing. Creating it for a missing schema would abort the Shell.
    settings(schemaId, keys = [], path = null) {
        return this._model.schemaSettings(schemaId, keys, path);
    }

    connect(object, signal, callback) {
        const id = object.connect(signal, (...args) => {
            try {
                return callback(...args);
            } catch (error) {
                logControlError(this.id, error);
                return undefined;
            }
        });
        this._connections.push([object, id]);
        return id;
    }

    disconnect(object, id) {
        const index = this._connections.findIndex(([other, otherId]) =>
            other === object && otherId === id);
        if (index < 0)
            return;
        this._connections.splice(index, 1);
        object.disconnect(id);
    }

    _addTimer(handle, sourceId) {
        this._timers.set(handle, sourceId);
    }

    _fire(handle, callback) {
        this._timers.delete(handle);
        try {
            callback();
        } catch (error) {
            logControlError(this.id, error);
        }
    }

    timeout(milliseconds, callback) {
        const handle = ++this._lastTimer;
        this._addTimer(handle, GLib.timeout_add(GLib.PRIORITY_DEFAULT, milliseconds, () => {
            this._fire(handle, callback);
            return GLib.SOURCE_REMOVE;
        }));
        return handle;
    }

    // Calls back at a wall clock time in seconds since the epoch, at once
    // when it has passed.
    timeoutAt(seconds, callback) {
        const handle = ++this._lastTimer;
        const schedule = () => {
            const remaining = seconds - nowSeconds();
            if (remaining <= 0) {
                this._addTimer(handle, GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
                    this._fire(handle, callback);
                    return GLib.SOURCE_REMOVE;
                }));
                return;
            }
            this._addTimer(handle, GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT,
                Math.min(remaining, TIMER_CHECK_SECONDS), () => {
                    schedule();
                    return GLib.SOURCE_REMOVE;
                }));
        };
        schedule();
        return handle;
    }

    clearTimeout(handle) {
        const sourceId = this._timers.get(handle);
        if (sourceId)
            GLib.source_remove(sourceId);
        this._timers.delete(handle);
    }

    // Runs a short command. An argv array runs as it is; a string is split
    // like a shell would, or run with /bin/sh -c when shell is true. It is
    // killed after timeout milliseconds and when the control is destroyed.
    run(command, {shell = false, timeout = 0} = {}) {
        let argv;
        try {
            argv = Array.isArray(command) ? command : commandArgv(command, {shell});
        } catch (error) {
            return Promise.resolve({ok: false, status: -1, stdout: '', stderr: '', message: error.message});
        }
        return runCommand(argv, {timeout, cancellable: this._cancellable, stdout: true});
    }

    // Starts a program that keeps running, like the Shell does.
    spawn(argv) {
        Util.spawn(argv);
    }

    // Opens the first of the desktop ids that is installed; false when none.
    launchApp(desktopIds) {
        const appSystem = Shell.AppSystem.get_default();
        const app = desktopIds.map(id => appSystem.lookup_app(id)).find(Boolean);
        app?.activate();
        return Boolean(app);
    }

    notify(title, body = null) {
        Main.notify(title, body);
    }

    closeMenu() {
        if (!this._destroyed)
            this._model.emit('close-menus');
    }

    // A D-Bus proxy, or null when the bus can't be reached. The proxy loads
    // the properties; onChanged(proxy) runs when they change and when the
    // service comes or goes.
    dbusProxy({bus = 'session', name, path, iface, flags = Gio.DBusProxyFlags.NONE, onChanged = null}) {
        return new Promise(resolve => {
            Gio.DBusProxy.new_for_bus(busFor(bus), flags, null, name, path, iface,
                this._cancellable, (_source, result) => {
                    let proxy = null;
                    try {
                        proxy = Gio.DBusProxy.new_for_bus_finish(result);
                    } catch {
                        // Cancelled, or no such bus.
                    }
                    if (proxy && onChanged && !this._destroyed) {
                        this.connect(proxy, 'g-properties-changed', () => onChanged(proxy));
                        this.connect(proxy, 'notify::g-name-owner', () => onChanged(proxy));
                    }
                    resolve(this._destroyed ? null : proxy);
                });
        });
    }

    // The unpacked value of a loaded property, or null.
    dbusGet(proxy, property) {
        return proxy?.get_cached_property(property)?.recursiveUnpack() ?? null;
    }

    // Writes a property; resolves to whether it worked.
    dbusSet(proxy, property, variant) {
        return this._call(proxy.get_connection(), proxy.g_name, proxy.g_object_path,
            'org.freedesktop.DBus.Properties', 'Set',
            new GLib.Variant('(ssv)', [proxy.g_interface_name, property, variant]), null, -1)
            .then(result => result !== null);
    }

    // Calls a method; resolves to the unpacked reply, or null on an error.
    dbusCall({bus = 'session', name, path, iface, method, params = null, replyType = null, timeout = -1}) {
        const connection = bus === 'system' ? Gio.DBus.system : Gio.DBus.session;
        return this._call(connection, name, path, iface, method, params, replyType, timeout);
    }

    _call(connection, name, path, iface, method, params, replyType, timeout) {
        return new Promise(resolve => {
            connection.call(name, path, iface, method, params,
                replyType ? new GLib.VariantType(replyType) : null,
                Gio.DBusCallFlags.NONE, timeout, this._cancellable, (source, result) => {
                    try {
                        resolve(source.call_finish(result).recursiveUnpack());
                    } catch {
                        resolve(null);
                    }
                });
        });
    }

    // Follows a bus name: onAppeared(owner) and onVanished().
    watchName({bus = 'session', name, onAppeared = () => {}, onVanished = () => {}}) {
        this._watches.push(Gio.bus_watch_name(busFor(bus), name, Gio.BusNameWatcherFlags.NONE,
            (_connection, _name, owner) => {
                if (!this._destroyed)
                    onAppeared(owner);
            },
            () => {
                if (!this._destroyed)
                    onVanished();
            }));
    }

    destroy() {
        this._destroyed = true;
        this._cancellable.cancel();
        for (const [object, id] of this._connections)
            object.disconnect(id);
        this._connections = [];
        for (const sourceId of this._timers.values())
            GLib.source_remove(sourceId);
        this._timers.clear();
        for (const id of this._watches)
            Gio.bus_unwatch_name(id);
        this._watches = [];
        this._model = null;
        this._instance = null;
    }
}

// One shown control of the catalog and the state that its views show.
class ControlInstance extends Signals.EventEmitter {
    constructor(model, category, control) {
        super();
        this.key = controlKey(category, control);
        this.category = category;
        this.control = control;
        this.title = _(control.title);
        this.value = null;
        this.checked = false;
        this.choices = translateChoices(control.choices);
        this.subtitle = null;
        this._availableFlag = true;
        this._binding = null;
        this._ctx = new ControlContext(model, this);

        let result = null;
        try {
            result = control.create(this._ctx);
        } catch (error) {
            logControlError(this.key, error);
        }
        if (result instanceof Promise) {
            result.then(binding => this._setBinding(binding), error => {
                logControlError(this.key, error);
                this._setBinding(null);
            });
        } else {
            this._setBinding(result);
        }
    }

    get available() {
        return this._binding !== null && this._availableFlag;
    }

    update({availableFlag, ...fields}) {
        if (availableFlag !== undefined)
            this._availableFlag = availableFlag;
        Object.assign(this, fields);
        this.emit('changed');
    }

    _setBinding(binding) {
        if (!this._ctx) {
            this._callBinding(binding, 'destroy');
            return;
        }
        this._binding = binding ?? null;
        this.emit('changed');
    }

    _callBinding(binding, method, ...args) {
        if (typeof binding?.[method] !== 'function')
            return;
        try {
            const result = binding[method](...args);
            if (result instanceof Promise)
                result.catch(error => logControlError(this.key, error));
        } catch (error) {
            logControlError(this.key, error);
        }
    }

    set(value) {
        this._callBinding(this._binding, 'set', value);
    }

    select(choiceId) {
        this._callBinding(this._binding, 'select', choiceId);
    }

    activate(actionId = null) {
        this._callBinding(this._binding, 'activate', actionId);
    }

    refresh() {
        this._callBinding(this._binding, 'refresh');
    }

    destroy() {
        const ctx = this._ctx;
        this._ctx = null;
        this._callBinding(this._binding, 'destroy');
        this._binding = null;
        ctx.destroy();
        this.emit('destroy');
    }
}

// A custom button runs its command; a failure shows a notification.
class CustomButtonModel {
    constructor(item) {
        this.item = item;
        this._destroyed = false;
    }

    async activate() {
        const {item} = this;
        let argv;
        try {
            argv = commandArgv(item.command, {shell: item.shell});
        } catch (error) {
            Main.notify(item.name, error.message);
            return;
        }
        // The program may keep running for long, also after the extension
        // is disabled, so it isn't killed and its error output is read to
        // the end: closing the pipe could stop it.
        const result = await runCommand(argv, {kill: false});
        if (!result.ok && !this._destroyed)
            Main.notify(item.name, result.message);
    }

    destroy() {
        this._destroyed = true;
    }
}

// A custom slider reads its value with the Get command when the menu
// opens, and writes it with the Set command, one at a time, always ending
// with the last value.
class CustomSliderModel extends Signals.EventEmitter {
    constructor(item) {
        super();
        this.item = item;
        this.value = item.min;
        this._cancellable = new Gio.Cancellable();
        this._getting = false;
        this._setting = false;
        this._pending = null;
        this._delayId = 0;
        this._notified = false;
        this._destroyed = false;
    }

    _clamp(value) {
        return Math.min(this.item.max, Math.max(this.item.min, value));
    }

    async refresh() {
        if (this._getting)
            return;

        this._getting = true;
        this._notified = false;
        const {item} = this;
        let result = null;
        try {
            result = await runCommand(commandArgv(item.getCommand, {shell: item.shell}), {
                timeout: SLIDER_GET_TIMEOUT,
                cancellable: this._cancellable,
                stdout: true,
            });
        } catch {
            // A Get command that can't be parsed keeps the last value.
        }
        this._getting = false;
        const value = result?.ok ? parseFirstNumber(result.stdout) : null;
        if (this._destroyed || value === null || this._setting || this._pending !== null)
            return;

        this.value = this._clamp(value);
        this.emit('changed');
    }

    set(value) {
        this.value = Math.round(this._clamp(value));
        this._pending = this.value;
        if (this._delayId)
            GLib.source_remove(this._delayId);
        this._delayId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, SLIDER_SET_DELAY, () => {
            this._delayId = 0;
            this._flush();
            return GLib.SOURCE_REMOVE;
        });
    }

    async _flush() {
        if (this._setting || this._pending === null || this._destroyed)
            return;

        const value = this._pending;
        this._pending = null;
        this._setting = true;
        const {item} = this;
        let result;
        try {
            result = await runCommand(commandArgv(item.setCommand, {shell: item.shell, value}), {
                timeout: SLIDER_SET_TIMEOUT,
                cancellable: this._cancellable,
            });
        } catch (error) {
            result = {ok: false, message: error.message};
        }
        this._setting = false;
        if (this._destroyed)
            return;
        if (!result.ok && !this._notified && !this._cancellable.is_cancelled()) {
            this._notified = true;
            Main.notify(item.name, result.message);
        }
        if (this._pending !== null && !this._delayId)
            this._flush();
    }

    destroy() {
        this._destroyed = true;
        this._cancellable.cancel();
        if (this._delayId)
            GLib.source_remove(this._delayId);
        this._delayId = 0;
    }
}

// The added System menu items and the controls behind them. One model
// serves the System menus of every monitor, so each control is wired once.
class SystemMenuControlsModel extends Signals.EventEmitter {
    constructor(settings) {
        super();
        this._settings = settings;
        this._schemaSettings = new Map();
        this._controls = new Map();
        this._customs = new Map();
        this._signature = null;
        this.added = new Map();
        for (const key of [CONTROLS_KEY, SEPARATE_CATEGORIES_KEY, CUSTOM_ITEMS_KEY, ITEM_ORDER_KEY])
            settings.connectObject(`changed::${key}`, () => this._sync(), this);
        this._sync();
    }

    get settings() {
        return this._settings;
    }

    control(key) {
        return this._controls.get(key) ?? null;
    }

    custom(id) {
        return this._customs.get(id)?.model ?? null;
    }

    refresh() {
        for (const instance of this._controls.values())
            instance.refresh();
        for (const {model} of this._customs.values())
            model.refresh?.();
    }

    schemaSettings(schemaId, keys, path) {
        const cacheKey = `${schemaId}:${path ?? ''}`;
        let settings = this._schemaSettings.get(cacheKey);
        if (settings === undefined) {
            const schema = Gio.SettingsSchemaSource.get_default()?.lookup(schemaId, true) ?? null;
            // A relocatable schema needs a path and a fixed one can't take one.
            const relocatable = schema && !schema.get_path();
            settings = schema && relocatable === Boolean(path)
                ? newSettings({settings_schema: schema, ...path ? {path} : {}})
                : null;
            this._schemaSettings.set(cacheKey, settings);
        }
        return settings && keys.every(key => settings.settings_schema.has_key(key)) ? settings : null;
    }

    loadState(id) {
        const json = this._settings.get_value(CONTROL_STATE_KEY).deepUnpack()[id];
        try {
            return json ? JSON.parse(json) : null;
        } catch {
            return null;
        }
    }

    saveState(id, state) {
        const states = this._settings.get_value(CONTROL_STATE_KEY).deepUnpack();
        if (state === null || state === undefined)
            delete states[id];
        else
            states[id] = JSON.stringify(state);
        this._settings.set_value(CONTROL_STATE_KEY, new GLib.Variant('a{ss}', states));
    }

    _sync() {
        const added = addedSystemMenuItems(this._settings, SHELL_VERSION);
        const separate = new Set(this._settings.get_strv(SEPARATE_CATEGORIES_KEY));
        const wanted = new Map();
        const customs = new Map();
        for (const [id, entry] of added) {
            if (entry.kind === 'category') {
                const keys = entry.controls.map(control => controlKey(entry.category, control));
                entry.separate = separate.has(entry.category.id);
                entry.signature = `${entry.separate}:${keys.join(',')}`;
                entry.controls.forEach((control, index) =>
                    wanted.set(keys[index], [entry.category, control]));
            } else if (entry.kind === 'custom') {
                entry.complete = customItemProblem(entry.item) === null;
                entry.signature = encodeCustomItem(entry.item);
                if (entry.complete)
                    customs.set(id, entry);
            } else {
                entry.signature = id;
            }
        }

        for (const [key, instance] of this._controls) {
            if (!wanted.has(key)) {
                this._controls.delete(key);
                instance.destroy();
            }
        }
        for (const [key, [category, control]] of wanted) {
            if (!this._controls.has(key))
                this._controls.set(key, new ControlInstance(this, category, control));
        }
        for (const [id, custom] of this._customs) {
            if (customs.get(id)?.signature !== custom.signature) {
                this._customs.delete(id);
                custom.model.destroy();
            }
        }
        for (const [id, entry] of customs) {
            if (!this._customs.has(id)) {
                this._customs.set(id, {
                    signature: entry.signature,
                    model: entry.item.type === CUSTOM_SLIDER
                        ? new CustomSliderModel(entry.item)
                        : new CustomButtonModel(entry.item),
                });
            }
        }

        this.added = added;
        const signature = JSON.stringify([...added].map(([id, entry]) => [id, entry.signature]));
        if (signature !== this._signature) {
            this._signature = signature;
            this.emit('changed');
        }
    }

    destroy() {
        this._settings.disconnectObject(this);
        for (const instance of this._controls.values())
            instance.destroy();
        this._controls.clear();
        for (const {model} of this._customs.values())
            model.destroy();
        this._customs.clear();
        for (const settings of this._schemaSettings.values())
            releaseSettings(settings);
        this._schemaSettings.clear();
        this.added = new Map();
        this._settings = null;
    }
}

let sharedModel = null;
let modelUsers = 0;

export function acquireSystemMenuControls(settings) {
    sharedModel ??= new SystemMenuControlsModel(settings);
    modelUsers++;
    return sharedModel;
}

export function releaseSystemMenuControls() {
    modelUsers--;
    if (modelUsers > 0)
        return;

    sharedModel.destroy();
    sharedModel = null;
    modelUsers = 0;
}
