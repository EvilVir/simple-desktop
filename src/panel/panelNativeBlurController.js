// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import GLib from 'gi://GLib';
import Meta from 'gi://Meta';

import {styleSignal} from '../shared/styleService.js';
import {panelNativeBlur} from './panelBackgroundStyle.js';
import {NativeBlurSurface} from './nativeBlurSurface.js';

const NATIVE_BLUR_SIGNALS = [
    styleSignal('taskbar'),
    styleSignal('taskbarTouched'),
    'changed::transparency-on-unmaximized',
    'changed::windows-xp-theme-enabled',
];

// The native blur is drawn when the style of the panel blurs, in either of
// its looks, and Blur My Shell then leaves the panel alone.
export function panelNativeBlurEnabled(settings) {
    return panelNativeBlur(settings) !== null;
}

export class PanelNativeBlurController {
    constructor({settings, target, getMonitorIndex}) {
        this._settings = settings;
        this._target = target;
        this._getMonitorIndex = getMonitorIndex;
        this._surface = null;
        this._syncLaterId = 0;
    }

    enable() {
        for (const signal of NATIVE_BLUR_SIGNALS)
            this._settings.connectObject(signal, () => this.queueSync(), this);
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
        const blur = panelNativeBlur(this._settings);
        if (!blur) {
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
        this._surface.update({mode: blur.mode, radius: blur.radius});
    }

    _destroySurface() {
        if (!this._surface)
            return;

        this._surface.destroy();
        this._surface = null;
    }
}
