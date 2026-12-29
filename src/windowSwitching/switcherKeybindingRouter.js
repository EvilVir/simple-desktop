// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {newSettings, releaseSettings} from '../shared/settingsRegistry.js';
import {systemSettings} from '../shared/settingsUtils.js';

const SWITCHER_BINDINGS = [
    'switch-applications',
    'switch-applications-backward',
    'switch-windows',
    'switch-windows-backward',
    'switch-group',
    'switch-group-backward',
];
const SUPER_MASK = Clutter.ModifierType.MOD4_MASK |
    Clutter.ModifierType.SUPER_MASK;
const SUPER_TAB_KEYS = new Set(['tab', 'iso_left_tab']);
const ACCELERATOR_MODIFIERS = new Map([
    ['primary', Clutter.ModifierType.CONTROL_MASK],
    ['control', Clutter.ModifierType.CONTROL_MASK],
    ['ctrl', Clutter.ModifierType.CONTROL_MASK],
    ['ctl', Clutter.ModifierType.CONTROL_MASK],
    ['shift', Clutter.ModifierType.SHIFT_MASK],
    ['shft', Clutter.ModifierType.SHIFT_MASK],
    ['alt', Clutter.ModifierType.MOD1_MASK],
    ['mod1', Clutter.ModifierType.MOD1_MASK],
    ['mod2', Clutter.ModifierType.MOD2_MASK],
    ['mod3', Clutter.ModifierType.MOD3_MASK],
    ['mod4', Clutter.ModifierType.MOD4_MASK],
    ['mod5', Clutter.ModifierType.MOD5_MASK],
    ['meta', Clutter.ModifierType.META_MASK],
    ['hyper', Clutter.ModifierType.HYPER_MASK],
    ['super', Clutter.ModifierType.SUPER_MASK],
]);

// Follows mutter's accelerator parser: unknown modifiers are skipped and the
// rest is one key name, looked up case-insensitively unless it is a keycode
// or Above_Tab. Two accelerators only compare equal when mutter would turn
// them into the same combo, so an invalid system shortcut never counts as
// covering a valid one.
function parseAccelerator(accelerator) {
    if (!accelerator || accelerator === 'disabled')
        return null;

    let modifiers = 0;
    let key = accelerator;
    while (key.startsWith('<')) {
        const end = key.indexOf('>');
        if (end < 0)
            return null;
        modifiers |= ACCELERATOR_MODIFIERS.get(key.slice(1, end).toLowerCase()) ?? 0;
        key = key.slice(end + 1);
    }
    if (!key)
        return null;
    if (!/^0x[0-9a-fA-F]{2}/.test(key) && key !== 'Above_Tab')
        key = key.toLowerCase();
    return {modifiers, key, id: `${modifiers}:${key}`};
}

export class SwitcherKeybindingRouter {
    constructor() {
        this._gridHandler = null;
        this._superTabHandler = null;
        this._superTabModifiers = new Set();
        this._handlerModes = Shell.ActionMode.NONE;
        this._runtimeHandler = this._handleBinding.bind(this);
        this._defaultHandler = Main.wm._startSwitcher.bind(Main.wm);
        this._wmKeybindingSettings = systemSettings('org.gnome.desktop.wm.keybindings');
        this._subsets = [];
    }

    setGridHandler(handler) {
        this._gridHandler = handler;
        this._syncHandlers();
    }

    setSuperTabHandler(handler, modifiers = new Set()) {
        this._superTabHandler = handler;
        this._superTabModifiers = modifiers;
        this._syncHandlers();
    }

    // The system switcher bindings already deliver these accelerators to the
    // installed handlers. Binding them a second time only makes mutter warn
    // about overwriting the duplicate keysym on every keybinding rebuild.
    uncoveredAccelerators(accelerators, backward = null) {
        const bound = this._systemCombos(backward);
        return accelerators.filter(accelerator => {
            const combo = parseAccelerator(accelerator);
            return combo && !bound.has(combo.id);
        });
    }

    // Returns the modifiers of the Super+Tab accelerators, which run the
    // action when they, or their Shift variant, arrive through the system
    // switcher bindings, and the accelerators left to bind.
    routeSuperTabAccelerators(accelerators) {
        const bound = this._systemCombos();
        const modifiers = new Set();
        const remaining = [];
        for (const accelerator of accelerators) {
            const combo = parseAccelerator(accelerator);
            if (!combo)
                continue;
            const superTab = (combo.modifiers & SUPER_MASK) && SUPER_TAB_KEYS.has(combo.key);
            if (superTab)
                modifiers.add(combo.modifiers);
            if (!superTab || !bound.has(combo.id))
                remaining.push(accelerator);
        }
        return {modifiers, remaining};
    }

    // Mutter reads the accelerators from the settings key itself, so a subset
    // is registered through an in-memory copy of the same schema.
    addKeybinding(name, settings, accelerators, flags, modes, handler) {
        if (accelerators.length === 0)
            return Meta.KeyBindingAction.NONE;

        const subset = newSettings({
            settings_schema: settings.settings_schema,
            path: settings.path,
            backend: Gio.memory_settings_backend_new(),
        });
        this._subsets.push(subset);
        subset.set_strv(name, accelerators);
        return Main.wm.addKeybinding(name, subset, flags, modes, handler);
    }

    connectSwitcherBindingsChanged(callback, owner) {
        for (const binding of SWITCHER_BINDINGS)
            this._wmKeybindingSettings.connectObject(`changed::${binding}`, callback, owner);
    }

    disconnectSwitcherBindingsChanged(owner) {
        this._wmKeybindingSettings.disconnectObject(owner);
    }

    destroy() {
        this._gridHandler = null;
        this._superTabHandler = null;
        this._superTabModifiers = null;
        this._restoreHandlers();
        this._runtimeHandler = null;
        this._defaultHandler = null;
        this._wmKeybindingSettings = null;
        // The settings outlive a rebuild; the keybindings read from these
        // are removed by now.
        for (const subset of this._subsets)
            releaseSettings(subset);
        this._subsets = null;
    }

    _systemCombos(backward = null) {
        return new Set(SWITCHER_BINDINGS
            .filter(binding => backward === null || binding.endsWith('-backward') === backward)
            .flatMap(binding => this._wmKeybindingSettings.get_strv(binding))
            .map(parseAccelerator)
            .filter(combo => combo)
            .map(combo => combo.id));
    }

    _syncHandlers() {
        if (!this._gridHandler && !this._superTabHandler) {
            this._restoreHandlers();
            return;
        }

        let modes = Shell.ActionMode.NORMAL;
        if (this._superTabHandler)
            modes |= Shell.ActionMode.OVERVIEW | Shell.ActionMode.POPUP;
        this._installHandlers(modes);
    }

    _installHandlers(modes) {
        if (this._handlerModes === modes)
            return;

        for (const binding of SWITCHER_BINDINGS) {
            Main.wm.setCustomKeybindingHandler(
                binding,
                modes,
                this._runtimeHandler
            );
        }
        this._handlerModes = modes;
    }

    _restoreHandlers() {
        if (this._handlerModes === Shell.ActionMode.NONE)
            return;

        for (const binding of SWITCHER_BINDINGS) {
            Main.wm.setCustomKeybindingHandler(
                binding,
                Shell.ActionMode.NORMAL,
                this._defaultHandler
            );
        }
        this._handlerModes = Shell.ActionMode.NONE;
    }

    _handleBinding(display, window, event, binding) {
        if (this._superTabHandler && this._isSuperTab(event) &&
            this._routesSuperTab(binding.get_modifiers())) {
            // Unlike the extension's own Super+Tab binding, the system
            // switcher bindings do not ignore autorepeat.
            if (!(event.get_flags() & Clutter.EventFlags.FLAG_REPEATED))
                this._superTabHandler();
            return;
        }
        if ((Main.actionMode & Shell.ActionMode.NORMAL) === 0)
            return;
        if (this._gridHandler) {
            this._gridHandler(display, window, event, binding);
            return;
        }
        this._defaultHandler(display, window, event, binding);
    }

    // Shift+Super+Tab arrives through the backward switcher binding and,
    // as before the bindings were deduplicated, runs the Super+Tab action.
    _routesSuperTab(modifiers) {
        return this._superTabModifiers.has(modifiers) ||
            this._superTabModifiers.has(modifiers & ~Clutter.ModifierType.SHIFT_MASK);
    }

    _isSuperTab(event) {
        const keysym = event.get_key_symbol();
        const isTab = keysym === Clutter.KEY_Tab ||
            keysym === Clutter.KEY_ISO_Left_Tab;
        return isTab && Boolean(event.get_state() & SUPER_MASK);
    }
}
