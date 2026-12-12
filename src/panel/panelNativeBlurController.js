// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import GLib from 'gi://GLib';
import Meta from 'gi://Meta';

import {
    SURFACE_KEYS,
    customPanelColorLight,
    resolveSurface,
} from '../shared/surfaceStyle.js';
import {withThemedSiblings} from '../shared/themedKeys.js';
import {TOUCHED_PANEL_LOOK_KEYS, panelLookSettings} from '../shared/panelTouchedKeys.js';
import {panelDynamicTransparencyOpacity} from './dynamicTransparency.js';
import {NativeBlurSurface} from './nativeBlurSurface.js';

const NATIVE_BLUR_KEYS = withThemedSiblings([
    'native-blur-enabled',
    'native-blur-mode',
    'native-blur-radius',
    'transparency-enabled',
    'transparency-level',
    'transparency-on-unmaximized',
    'transparency-dynamic-level',
    'custom-panel-color-enabled',
    'custom-panel-color',
    'custom-panel-gradient-enabled',
    'custom-panel-gradient-color',
    'windows-xp-theme-enabled',
    'panel-theme',
    ...TOUCHED_PANEL_LOOK_KEYS,
]);

export function panelNativeBlurEnabled(settings) {
    return settings.get_boolean('native-blur-enabled') &&
        !settings.get_boolean('windows-xp-theme-enabled');
}

// A picked colour with alpha is translucent at any transparency level.
function panelBackgroundIsTranslucent(settings) {
    return resolveSurface(settings, SURFACE_KEYS.taskbar, {
        keysLight: customPanelColorLight(settings),
    }).translucent ||
        settings.get_boolean('transparency-on-unmaximized') &&
        panelDynamicTransparencyOpacity(settings) < 1;
}

export class PanelNativeBlurController {
    constructor({settings, target, getMonitorIndex}) {
        this._settings = settings;
        this._target = target;
        this._getMonitorIndex = getMonitorIndex;
        this._surface = null;
        this._syncLaterId = 0;
        this._touched = false;
    }

    // While a window touches the panel, the blur of the style for a
    // touching window is used.
    setTouched(touched) {
        if (touched === this._touched)
            return;

        this._touched = touched;
        this.queueSync();
    }

    enable() {
        for (const key of NATIVE_BLUR_KEYS)
            this._settings.connectObject(`changed::${key}`, () => this.queueSync(), this);
        this.queueSync();
    }

    destroy() {
        if (this._syncLaterId) {
            global.compositor.get_laters().remove(this._syncLaterId);
            this._syncLaterId = 0;
        }
        this._settings.disconnectObject(this);
        this._destroySurface();
        this._getMonitorIndex = null;
        this._target = null;
        this._settings = null;
    }

    queueSync() {
        if (this._syncLaterId)
            return;

        this._syncLaterId = global.compositor.get_laters().add(
            Meta.LaterType.BEFORE_REDRAW,
            () => {
                this._syncLaterId = 0;
                this._sync();
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    _sync() {
        const settings = panelLookSettings(this._settings, this._touched);
        const radius = settings.get_int('native-blur-radius');
        if (!panelNativeBlurEnabled(settings) ||
            !panelBackgroundIsTranslucent(settings) ||
            radius <= 0) {
            this._destroySurface();
            return;
        }

        if (!this._surface) {
            this._surface = new NativeBlurSurface({
                target: this._target,
                getMonitorIndex: this._getMonitorIndex,
            });
            this._surface.enable();
        }
        this._surface.update({
            mode: settings.get_string('native-blur-mode'),
            radius,
        });
    }

    _destroySurface() {
        if (!this._surface)
            return;

        this._surface.destroy();
        this._surface = null;
    }
}
