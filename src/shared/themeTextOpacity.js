// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import St from 'gi://St';

import {StyleChangedHook} from './styleChangedHook.js';
import {STYLE_KEY_DEFAULTS} from './styleKeyDefaults.js';
import {THEME_TEXT_TRANSPARENCY_PROPERTY} from './surfaceStyle.js';

const TRANSPARENCY_KEYS = [...STYLE_KEY_DEFAULTS.keys()].filter(key => key.endsWith('-theme-text-transparency'));

// The inherited St property follows the same selectors and state changes
// as foreground CSS. Fade only the Clutter.Text that paints the glyphs:
// neither the St label or entry background nor other popup children fade.
export class ThemeTextOpacity extends StyleChangedHook {
    _isActive() {
        return TRANSPARENCY_KEYS.some(key => this._settings.get_int(key) > 0);
    }

    _accepts(widget) {
        return widget instanceof St.Label || widget instanceof St.Entry;
    }

    _apply(widget) {
        const [found, transparency] = widget.get_theme_node().lookup_double(THEME_TEXT_TRANSPARENCY_PROPERTY, true);
        let state = this._stateOf(widget);
        if (!found || !transparency) {
            if (state)
                this._forget(widget, state);
            return;
        }

        const text = widget.clutter_text;
        state ??= this._track(widget, {opacity: text.opacity});
        text.opacity = Math.round(state.opacity * (1 - transparency / 100));
    }

    _restore(widget, {opacity}) {
        widget.clutter_text.opacity = opacity;
    }
}
