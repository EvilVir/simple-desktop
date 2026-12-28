// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {syncSurfaceGradient} from '../shared/gradientPaint.js';
import {
    blurMyShellStylesPopups,
    getPopupBlur,
} from '../integration/blurMyShellRuntime.js';
import {
    GLOBAL_POPUP_STYLE_KEYS,
    popupStyleOverrideKeys,
    popupScopeSurfaceKeys,
} from '../shared/popupStyleSettings.js';
import {resolveSurface, surfaceTextCss} from '../shared/surfaceStyle.js';
import {appendStyle} from '../shared/styleUtils.js';
import {withThemedSiblings} from '../shared/themedKeys.js';
import {MenuBlurSurface} from './menuBlurSurface.js';
import {defaultPopupStyle, popupPadding, resolvePopupStyle} from './popupSurfaceStyle.js';

// The style of a popup scope for the actor that draws it (or null, to
// resolve without touching an actor): the CSS of its surface and shape, and
// the blur it asks for. By default the CSS is important while Blur My Shell
// styles the popups, and the blur is dropped while it blurs them; a popup
// Blur My Shell does not reach passes important false and keepBlur. Without
// a style a popup keeps its theme look, or takes the built-in look of its
// scope keys with fallbackToDefault. A style with Background off draws no
// background and no blur (stylePlaces.js:drawnPlaceStyle). text holds the
// text values the popup gives its content. paddingFallback is CSS appended while no style part sets the padding.
export function popupSurfaceStyle(settings, scope, light, actor, {
    important = blurMyShellStylesPopups(),
    keepBlur = false,
    fallbackToDefault = false,
    paddingFallback = '',
} = {}) {
    let resolved = resolvePopupStyle(settings, scope, light, {actor, important});
    if (fallbackToDefault && !resolved.style)
        resolved = defaultPopupStyle(settings, scope, light, {actor, important});
    // A style can leave the surface to the theme and give only the text
    // (stylePlaces.js: surfaceAssigned). It goes with the shape, which every
    // popup appends to whatever background it takes.
    let {shape} = resolved;
    let text = resolved.surface?.text;
    if (scope && !settings.get_boolean(`${scope}-style-override`)) {
        const own = resolveSurface(settings, popupScopeSurfaceKeys(scope), {light}).text;
        if (own.font || own.color || own.themeTransparency) {
            shape += surfaceTextCss({text: own}, {priority: important ? ' !important' : ''});
            text = own;
        }
    }
    const css = (resolved.style ?? '') + shape;
    return {
        ...resolved,
        shape,
        text,
        css: paddingFallback && !popupPadding(settings, scope) ? appendStyle(css, paddingFallback) : css,
        blur: resolved.blur && (keepBlur || !getPopupBlur()) ? resolved.blur : null,
    };
}

// Gives an actor the style it had with each CSS piece appended in turn, or
// the style it had alone once no piece is left. Nothing is written while the
// actor is not styled and no piece is set. Returns whether it wrote.
export function applyPopupCss(actor, originalStyle, pieces, styled) {
    const set = pieces.filter(Boolean);
    if (!set.length && !styled)
        return false;
    actor.set_style(set.reduce((style, piece) => appendStyle(style, piece), originalStyle));
    return true;
}

// Keeps the blur of a menu from the moment it opens until its close animation
// has finished.
export class MenuPopupBlur {
    constructor({menu, getMonitorIndex}) {
        this._menu = menu;
        this._getMonitorIndex = getMonitorIndex;
        this.surface = null;
    }

    // An animated close emits menu-closed after open-state-changed, but a close
    // without animation emits it first, while the menu is still open, so the
    // blur goes with whichever of the two comes last.
    enable() {
        this._menu.connectObject(
            'open-state-changed', (_menu, open) => {
                if (!open && !this._menu._boxPointer.visible)
                    this._destroySurface();
            },
            'menu-closed', () => {
                if (!this._menu.isOpen)
                    this._destroySurface();
            }, this);
    }

    // Takes the blur the style of the menu asks for, or null. A closed menu
    // only drops its blur; it is created when the menu opens.
    sync(blur) {
        if (!blur) {
            this._destroySurface();
            return;
        }
        if (!this._menu.isOpen)
            return;

        if (!this.surface) {
            this.surface = new MenuBlurSurface({
                menu: this._menu,
                getMonitorIndex: this._getMonitorIndex,
            });
            this.surface.enable();
        }
        this.surface.update(blur);
    }

    destroy(options = {}) {
        this._menu.disconnectObject(this);
        this._destroySurface(options);
        this._menu = null;
        this._getMonitorIndex = null;
    }

    _destroySurface(options = {}) {
        this.surface?.destroy(options);
        this.surface = null;
    }
}

// Applies the Menus and Popups style, or the override of the scope, to a
// menu the extension does not style otherwise, and the padding and spacing
// the user set for it, which layoutStyle returns from the layoutKeys.
// Nothing is written while none is set, and the style the box had is
// restored on destroy, because the menu can outlive the extension.
export class MenuPopupStyler {
    constructor({settings, menu, scope, isLight, getMonitorIndex, layoutKeys = [], layoutStyle = null}) {
        this._settings = settings;
        this._menu = menu;
        this._scope = scope;
        this._isLight = isLight;
        this._layoutKeys = layoutKeys;
        this._layoutStyle = layoutStyle;
        this._blur = new MenuPopupBlur({menu, getMonitorIndex});
        this._originalStyle = null;
        this._styled = false;
    }

    get blurSurface() {
        return this._blur.surface;
    }

    enable() {
        this._originalStyle = this._menu.box.get_style();
        this._blur.enable();
        this._menu.connectObject('open-state-changed', (_menu, open) => {
            if (open)
                this._apply();
        }, this);
        for (const key of withThemedSiblings([
            ...popupStyleOverrideKeys(this._scope),
            ...GLOBAL_POPUP_STYLE_KEYS,
        ]))
            this._settings.connectObject(`changed::${key}`, () => this._sync(), this);
        for (const key of this._layoutKeys)
            this._settings.connectObject(`changed::${key}`, () => this._sync(), this);
        St.Settings.get().connectObject('notify::color-scheme', () => this._sync(), this);
        St.ThemeContext.get_for_stage(global.stage).connectObject(
            'changed', () => this._sync(), this);
        Main.uiGroup.connectObject('notify::style-class', () => this._sync(), this);
        this._sync();
    }

    destroy({actorsDestroyed = false} = {}) {
        this._settings.disconnectObject(this);
        St.Settings.get().disconnectObject(this);
        St.ThemeContext.get_for_stage(global.stage).disconnectObject(this);
        Main.uiGroup.disconnectObject(this);
        this._menu.disconnectObject(this);
        this._blur.destroy({actorsDestroyed});
        this._blur = null;
        if (this._styled && !actorsDestroyed) {
            syncSurfaceGradient(this._menu.box, null);
            this._menu.box.set_style(this._originalStyle);
        }
        this._styled = false;
        this._originalStyle = null;
        this._menu = null;
        this._settings = null;
        this._isLight = null;
        this._layoutStyle = null;
    }

    _sync() {
        if (this._menu.isOpen)
            this._apply();
    }

    _apply() {
        const {css, blur} = popupSurfaceStyle(this._settings, this._scope, this._isLight(), this._menu.box);
        const layout = this._layoutStyle?.() ?? '';
        if (applyPopupCss(this._menu.box, this._originalStyle, [layout, css], this._styled))
            this._styled = Boolean(css || layout);
        this._blur.sync(blur);
    }
}
