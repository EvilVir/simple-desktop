// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {HIGHLIGHT_STYLE_FIELDS, highlightOverrideKey} from './highlightStyleScopes.js';
import {RemappedSettings} from './remappedSettings.js';
import {themedKey} from './themedKeys.js';

function scopeKeyMap(scope) {
    const map = new Map();
    for (const [key, field] of Object.entries(HIGHLIGHT_STYLE_FIELDS)) {
        const scoped = `${scope}-${field}`;
        map.set(key, scoped);
        const light = themedKey(key, true);
        if (light !== key)
            map.set(light, themedKey(scoped, true));
    }
    return map;
}

// Settings that read the highlight of a scope instead of the application
// icon highlight while the scope overrides it. A change of either, or of
// the override switch, is reported as a change of the highlight key.
export class HighlightScopeSettings extends RemappedSettings {
    constructor(settings, scope) {
        super(settings);
        this._overrideKey = highlightOverrideKey(scope);
        this._scopeKeys = scopeKeyMap(scope);
    }

    get isDock() {
        return this._settings.isDock;
    }

    get isDefaultPanelWindows() {
        return this._settings.isDefaultPanelWindows;
    }

    _settingKey(key) {
        const scoped = this._scopeKeys.get(key);
        return scoped && this._settings.get_boolean(this._overrideKey) ? scoped : key;
    }

    _settingSignal(signal) {
        return signal;
    }

    _settingSignals(signal) {
        const key = signal.startsWith('changed::') ? signal.slice('changed::'.length) : null;
        const scoped = key ? this._scopeKeys.get(key) : null;
        return scoped
            ? [signal, `changed::${scoped}`, `changed::${this._overrideKey}`]
            : [signal];
    }
}
