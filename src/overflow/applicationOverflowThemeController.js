// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {syncSurfaceGradient} from '../shared/gradientPaint.js';
import {getPopupBlur} from '../integration/blurMyShellRuntime.js';
import {panelUsesLightTheme} from '../themeUtils.js';
import {panelTransparencyOpacity} from '../panel/dynamicTransparency.js';
import {MenuPopupBlur, popupSurfaceStyle} from '../panel/menuPopupStyler.js';
import {popupPadding} from '../panel/popupSurfaceStyle.js';
import {POPUP_STYLE_SCOPES} from '../shared/popupStyleSettings.js';
import {kindPadding, paddingCss} from '../shared/stylePadding.js';

const LIGHT_MENU_CLASS = 'simple-taskbar-application-overflow-light';
const DARK_MENU_CLASS = 'simple-taskbar-application-overflow-dark';
const XP_MENU_CLASS = 'simple-taskbar-application-overflow-xp';
const LIGHT_GRADIENT_START_MAX_OPACITY = 0.62;
const LIGHT_GRADIENT_END_MAX_OPACITY = 0.54;

export class ApplicationOverflowThemeController {
    constructor(settings, menu, getStyle) {
        this._settings = settings;
        this._menu = menu;
        this._getStyle = getStyle;
        this._blur = new MenuPopupBlur({
            menu,
            getMonitorIndex: () => Main.layoutManager.findIndexForActor(menu.sourceActor),
        });
        this._blur.enable();
    }

    sync() {
        const light = panelUsesLightTheme(this._settings);
        const windowsXpThemeEnabled = this._settings.get_boolean(
            'windows-xp-theme-enabled'
        );
        this._menu.actor.remove_style_class_name(LIGHT_MENU_CLASS);
        this._menu.actor.remove_style_class_name(DARK_MENU_CLASS);
        this._menu.actor.remove_style_class_name(XP_MENU_CLASS);
        this._menu.actor.add_style_class_name(
            light ? LIGHT_MENU_CLASS : DARK_MENU_CLASS
        );

        // The corners and padding of a style part come last, and are not
        // taken for the corners the box had.
        let boxStyle = this._menu.box.get_style() || '';
        if (this._partShape)
            boxStyle = boxStyle.replace(this._partShape, '');
        this._partShape = '';
        const radiusMatch = boxStyle.match(
            /(?:^|;)\s*(border-radius:\s*[^;]+)/
        );
        const radiusDeclaration = radiusMatch ? radiusMatch[1] : '';
        if (windowsXpThemeEnabled && this._getStyle() === 'taskbar') {
            this._menu.actor.add_style_class_name(XP_MENU_CLASS);
            syncSurfaceGradient(this._menu.box, null);
            this._menu.box.set_style(null);
            this._blur.sync(null);
            return;
        }

        // Without a style of its own the overflow follows the global one.
        const popupBlurEnabled = Boolean(getPopupBlur());
        const popupStyle = popupSurfaceStyle(this._settings, POPUP_STYLE_SCOPES.overflow, light, this._menu.box,
            {important: true});
        this._blur.sync(popupStyle.blur);
        const padding = kindPadding(popupPadding(this._settings, POPUP_STYLE_SCOPES.overflow), 'overflowPopup');
        this._partShape = popupStyle.shape + paddingCss(padding, true);
        const corners = this._partShape
            ? (radiusDeclaration ? `${radiusDeclaration}; ` : '') + this._partShape
            : radiusDeclaration;
        if (popupStyle.style) {
            this._menu.box.set_style(popupStyle.style + corners);
            return;
        }

        if (popupBlurEnabled && !light) {
            this._menu.box.set_style(
                'background: transparent !important; ' + corners
            );
            return;
        }

        const panelOpacity = popupBlurEnabled
            ? 1
            : panelTransparencyOpacity(this._settings);
        const gradientStart = light ? '249, 250, 253' : '42, 42, 47';
        const gradientEnd = light ? '230, 234, 242' : '30, 30, 34';
        const startOpacity = light
            ? Math.min(panelOpacity, LIGHT_GRADIENT_START_MAX_OPACITY)
            : panelOpacity;
        const endOpacity = light
            ? Math.min(panelOpacity, LIGHT_GRADIENT_END_MAX_OPACITY)
            : panelOpacity;
        this._menu.box.set_style(
            'background: transparent !important; ' +
            'background-gradient-direction: vertical !important; ' +
            `background-gradient-start: rgba(${gradientStart}, ` +
                `${startOpacity.toFixed(2)}) !important; ` +
            `background-gradient-end: rgba(${gradientEnd}, ` +
                `${endOpacity.toFixed(2)}) !important; ` +
            corners
        );
    }

    destroy() {
        this._blur.destroy();
        this._blur = null;
        this._getStyle = null;
        this._menu = null;
        this._settings = null;
    }
}
