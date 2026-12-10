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

const PREVIEW_BLUR_KEYS = new Map([
    ['highlight-blur-enabled', 'window-preview-highlight-blur-enabled'],
    ['highlight-blur-radius', 'window-preview-highlight-blur-radius'],
]);
const PREVIEW_CUSTOM_KEY = 'window-preview-highlight-custom-enabled';

// Settings that read the blur of the window preview highlight while the
// preview has a custom highlight in the theme getLight names, and the blur
// of the application icon highlight otherwise.
export class PreviewHighlightBlurSettings extends RemappedSettings {
    constructor(settings, getLight) {
        super(settings);
        this._getLight = getLight;
    }

    _settingKey(key) {
        const own = PREVIEW_BLUR_KEYS.get(key);
        return own && this._settings.get_boolean(themedKey(PREVIEW_CUSTOM_KEY, this._getLight()))
            ? own
            : key;
    }

    _settingSignal(signal) {
        return signal;
    }

    _settingSignals(signal) {
        const key = signal.startsWith('changed::') ? signal.slice('changed::'.length) : null;
        const own = key ? PREVIEW_BLUR_KEYS.get(key) : null;
        return own
            ? [signal, `changed::${own}`, ...[false, true].map(light =>
                `changed::${themedKey(PREVIEW_CUSTOM_KEY, light)}`)]
            : [signal];
    }
}
