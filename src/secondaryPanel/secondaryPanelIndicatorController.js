// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {SafeInjectionManager} from '../injectionManager.js';
import {panelIsVertical, panelPosition} from '../shared/panelPositionUtils.js';
import {dynamicTaskbarEnabled} from '../shared/panelModeSettings.js';
import {POPUP_STYLE_SCOPES} from '../shared/popupStyleSettings.js';
import {MenuPopupStyler} from '../panel/menuPopupStyler.js';
import {
    panelArrowSide,
    quickSettingsAlignment,
    removeXpPopupOffset,
    syncXpPopupOffset,
} from '../panel/panelMenuPositioner.js';
import {shellMenusUseLightTheme} from '../themeUtils.js';

export const SECONDARY_PANEL_INDICATOR_ROLES = [
    'activities',
    'quickSettings',
    'dateMenu',
];

// Shell's QuickSettings builds its own system-status children (network,
// bluetooth and power among them) and defines no teardown for any of them,
// so destroying one leaves its D-Bus handlers live against a dead actor.
// Retired indicators are unparented and kept here for the next panel to
// claim. The pool outlives disable() because Shell imports an extension
// module once per session; that is the cost of reusing real Shell
// indicators rather than destroying them.
const INDICATOR_POOL = new Map(
    SECONDARY_PANEL_INDICATOR_ROLES.map(role => [role, []])
);

const MENU_STYLE_SCOPES = new Map([
    ['quickSettings', POPUP_STYLE_SCOPES.system],
    ['dateMenu', POPUP_STYLE_SCOPES.clock],
]);

export class SecondaryPanelIndicatorController {
    constructor(settings, menuManager, roles, monitor) {
        this._settings = settings;
        this._menuManager = menuManager;
        this._roles = roles;
        this._monitor = monitor;
        this._injectionManager = new SafeInjectionManager();
        this._originalChangeMenu = null;
        this._indicators = new Map();
        this._menuStylers = new Map();
    }

    acquire() {
        for (const role of this._roles) {
            const IndicatorConstructor =
                Main.panel.statusArea[role].constructor;
            const pool = INDICATOR_POOL.get(role);
            const indicator = pool.pop() ?? new IndicatorConstructor();
            this._indicators.set(role, indicator);
            const menu = indicator.menu;
            this._menuManager.addMenu(menu);
            const side = panelArrowSide(this._settings);
            const boxPointer = menu._boxPointer;
            if (boxPointer)
                boxPointer._userArrowSide = side;
            if ('_arrowSide' in menu)
                menu._arrowSide = side;
            if (MENU_STYLE_SCOPES.has(role))
                this._styleMenu(role, menu);
            if (role === 'quickSettings')
                this._alignQuickSettingsMenu(boxPointer);
            if (role !== 'quickSettings' &&
                panelPosition(this._settings) !== 'top') {
                menu.actor.add_style_class_name(
                    'simple-taskbar-bottom-panel-menu'
                );
            }
        }

        this._originalChangeMenu = this._menuManager._changeMenu;
        const originalChangeMenu = this._originalChangeMenu;
        const settings = this._settings;
        this._menuManager._changeMenu = function (menu) {
            if (!settings.get_boolean('panel-menu-click-only'))
                originalChangeMenu.call(this, menu);
        };
    }

    // The Shell owns the text colours of these menus, so their style follows
    // the light or dark Shell theme.
    _styleMenu(role, menu) {
        const monitor = this._monitor;
        const styler = new MenuPopupStyler({
            settings: this._settings,
            menu,
            scope: MENU_STYLE_SCOPES.get(role),
            isLight: shellMenusUseLightTheme,
            getMonitorIndex: () => monitor.index,
        });
        styler.enable();
        this._menuStylers.set(role, styler);
    }

    _alignQuickSettingsMenu(boxPointer) {
        const settings = this._settings;
        const monitor = this._monitor;
        this._injectionManager.overrideMethod(boxPointer, 'setPosition', original => function (sourceActor) {
            const alignment = dynamicTaskbarEnabled(settings)
                ? 0.5
                : quickSettingsAlignment(sourceActor, monitor, panelIsVertical(settings));
            original.call(this, sourceActor, alignment);
        });
    }

    get(role) {
        return this._indicators.get(role);
    }

    containerFor(role) {
        const indicator = this._indicators.get(role);
        return indicator ? indicator.container : null;
    }

    syncPopupOffsets() {
        for (const indicator of this._indicators.values()) {
            const menu = indicator.menu;
            if (menu._boxPointer)
                syncXpPopupOffset(menu, this._settings);
        }
    }

    syncActivitiesVisibility() {
        const activities = this._indicators.get('activities');
        if (!activities)
            return;

        activities.container.visible =
            this._settings.get_boolean('activities-button-visible');
    }

    destroy() {
        this._injectionManager.clear();
        this._injectionManager = null;
        this._menuManager._changeMenu = this._originalChangeMenu;
        this._originalChangeMenu = null;
        for (const [role, indicator] of this._indicators) {
            const menu = indicator.menu;
            menu.close();
            // A pooled indicator must not keep the style or the blur of
            // this panel.
            this._menuStylers.get(role)?.destroy();
            if (menu._boxPointer)
                removeXpPopupOffset(menu);
            menu.actor.remove_style_class_name(
                'simple-taskbar-bottom-panel-menu'
            );
            this._menuManager.removeMenu(menu);
            const parent = indicator.container.get_parent();
            if (parent)
                parent.remove_child(indicator.container);
            INDICATOR_POOL.get(role).push(indicator);
        }
        this._indicators.clear();
        this._indicators = null;
        this._menuStylers.clear();
        this._menuStylers = null;
        this._menuManager = null;
        this._roles = null;
        this._monitor = null;
        this._settings = null;
    }
}
