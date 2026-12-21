// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {GLOBAL_POPUP_STYLE_KEYS, POPUP_STYLE_SCOPES, popupStyleOverrideKeys} from '../shared/popupStyleSettings.js';
import {withThemedSiblings} from '../shared/themedKeys.js';
import {PopupBlurSurface} from './popupBlurSurface.js';
import {popupSurfaceStyle} from './menuPopupStyler.js';

// The look of a tooltip: its own style, or else the style of the other menus
// and popups, and the blur that style asks for, which Blur My Shell does not
// replace. A null style keeps the look of the theme.
export function tooltipLook(settings, light, actor) {
    const {css, blur} = popupSurfaceStyle(settings, POPUP_STYLE_SCOPES.tooltip, light, actor,
        {important: false, keepBlur: true});
    return {style: css || null, blur};
}

export function connectTooltipStyles(settings, callback, owner) {
    for (const key of withThemedSiblings([
        ...GLOBAL_POPUP_STYLE_KEYS,
        ...popupStyleOverrideKeys(POPUP_STYLE_SCOPES.tooltip),
    ]))
        settings.connectObject(`changed::${key}`, callback, owner);
}

// The blur of a tooltip lies directly below its label, which is a plain
// actor raised above the others while it shows.
export class TooltipBlur {
    constructor(label) {
        this._label = label;
        this._surface = null;
    }

    // Takes the blur of the style, or null.
    sync(blur) {
        if (!blur) {
            this._destroySurface();
            return;
        }

        if (!this._surface) {
            this._surface = new PopupBlurSurface({
                target: this._label,
                getMonitorIndex: () => Main.layoutManager.findIndexForActor(this._label),
            });
            this._surface.enable();
        }
        this.restack();
        this._surface.update(blur);
    }

    restack() {
        const actor = this._surface?.actor;
        const parent = this._label.get_parent();
        if (actor && actor.get_parent() === parent)
            parent.set_child_below_sibling(actor, this._label);
    }

    destroy() {
        this._destroySurface();
        this._label = null;
    }

    _destroySurface() {
        this._surface?.destroy();
        this._surface = null;
    }
}
