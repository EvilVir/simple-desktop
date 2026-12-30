// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Shell from 'gi://Shell';
import St from 'gi://St';

import * as Config from 'resource:///org/gnome/shell/misc/config.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';

import {panelIsVertical, panelPosition} from '../shared/panelPositionUtils.js';
import {MenuPopupStyler} from '../panel/menuPopupStyler.js';
import {panelArrowSide, syncMenuArrowSide} from '../panel/panelMenuPositioner.js';
import {
    closePopupMenu,
    openPanelPopupMenu,
    openPopupMenu,
    popupActorContains,
} from '../popupMenuUtils.js';
import {TRAY_HOVER_ANIMATION_TYPE_KEY, hoverRenderScale} from '../shared/applicationAnimations.js';
import {dynamicTaskbarEnabled} from '../shared/panelModeSettings.js';
import {gridSpacing, POPUP_SPACING_KEYS, popupLengthStyle, spacingStyle} from '../shared/popupSpacing.js';
import {POPUP_STYLE_SCOPES} from '../shared/popupStyleSettings.js';
import {shellMenusUseLightTheme} from '../themeUtils.js';
import {appendStyle, setStylePseudoClass} from '../shared/styleUtils.js';
import {placeRadiusCss} from '../shared/cornerRadius.js';
import {placePaddingCss} from '../shared/stylePadding.js';
import {connectElementStyles, elementEffects, elementSurface, NO_EFFECTS} from '../shared/elementStyle.js';
import {syncContentShadows, syncStyleEffects} from '../shared/styleEffectPaint.js';
import {textShadowCss} from '../shared/styleEffects.js';
import {POINTER_STATES} from '../shared/elementStylePlaces.js';
import {surfaceTextCss} from '../shared/surfaceStyle.js';
import {itemLabels, itemSurfaceCss, pointerState, realBorderWidth, setItemStyle} from '../startMenu/menuItemStyle.js';
import {stateFadeCss} from '../windowSwitching/windowThumbnailStyle.js';
import {TrayIconBox, TrayIconHoverAnimation} from './trayIconHoverAnimation.js';
import {TrayIconSizer} from './trayIconSizer.js';
import {TrayOverflowMenu} from './trayOverflowMenu.js';
import {IconDominantColorCache} from '../taskbar/iconDominantColor.js';
import {WindowsXpTrayDrawer} from './windowsXpTrayDrawer.js';

export const TRAY_OVERFLOW_ROLE = 'simple-taskbar-tray-overflow';
const RESCAN_DELAY = 120;
const GRID_MAX_COLUMNS = 5;
const LIGHT_MENU_CLASS = 'simple-taskbar-tray-overflow-light';
const TRAY_INDICATOR_STYLE =
    '-natural-hpadding: 0px; -minimum-hpadding: 0px;';
const SHELL_VERSION = parseInt(Config.PACKAGE_VERSION);
const VISIBLE_ICONS_KEY = 'tray-overflow-visible-icons';
const EXTENSION_ICONS_KEY = 'tray-overflow-extension-icons';
const ICON_ORDER_KEY = 'tray-overflow-icon-order';
const APPINDICATOR_CLASSES = ['IndicatorStatusIcon', 'IndicatorTrayIcon'];
const SNAP_BACK_ANIMATION_TIME = 200;
const ARROW_SPIN_ANIMATION_TIME = 200;
const ICON_SIZE_KEY = 'tray-overflow-menu-icon-size';
const NORMALIZE_ICONS_KEY = 'tray-overflow-menu-normalize-icon-sizes';
const TRAY_ITEM_PLACES = ['', 'Open'].flatMap(open =>
    POINTER_STATES.map(state => 'trayItem' + open + state));
const ACTIVATION_KEYS = [Clutter.KEY_space, Clutter.KEY_Return, Clutter.KEY_KP_Enter];

export function isTrayIndicator(role, indicator) {
    if (role === TRAY_OVERFLOW_ROLE || !indicator?.container)
        return false;

    switch (indicator.constructor?.name) {
    case 'IndicatorStatusIcon':
        return Boolean(indicator.icon?._indicator);
    case 'IndicatorTrayIcon':
        return Boolean(indicator.isReady?.());
    default:
        return false;
    }
}

function statusItem(indicator) {
    return indicator._indicator ?? indicator.icon?._indicator;
}

// Whether a drag did not get the pointer and the keyboard. Shell 48 to 50 tell
// with the seat state of the grab; in Shell 51 a grab has no such state and is
// never refused.
function grabRefused(grab) {
    return !grab || typeof grab.get_seat_state === 'function' &&
        grab.get_seat_state() !== Clutter.GrabState.ALL;
}

function activationInput(event) {
    switch (event.type()) {
    case Clutter.EventType.BUTTON_PRESS:
    case Clutter.EventType.BUTTON_RELEASE:
        return [event.get_source_device(), event.get_button()];
    case Clutter.EventType.TOUCH_BEGIN:
    case Clutter.EventType.TOUCH_END:
    case Clutter.EventType.TOUCH_CANCEL:
        return [event.get_source_device(), event.get_event_sequence()];
    case Clutter.EventType.KEY_PRESS:
    case Clutter.EventType.KEY_RELEASE:
        return ACTIVATION_KEYS.includes(event.get_key_symbol())
            ? [event.get_source_device(), event.get_key_symbol()]
            : null;
    default:
        return null;
    }
}

export class TrayOverflowController {
    constructor(settings) {
        this._settings = settings;
        this._iconColors = new IconDominantColorCache();
        this._outsideClickGesture = null;
        this._menuManager = null;
        this._menu = null;
        this._styler = null;
        this._grid = null;
        this._hoverAnimation = null;
        this._button = null;
        this._icon = null;
        this._secondaryButtons = new Map();
        this._secondaryButtonsVisible = false;
        this._activeMenuSource = null;
        this._xpDrawer = null;
        this._rescanId = 0;
        this._relayoutId = 0;
        this._actorsDestroyed = false;
        this._menuRaiseId = 0;
        this._activationCloseId = 0;
        this._alignBeforeUpdateId = 0;
        this._menuRaiseIndicator = null;
        this._stashed = new Map();
        this._pendingHides = new Map();
        this._pressedItem = null;
        this._inputFilterId = 0;
        this._kept = new Map();
        this._identityWatches = new Map();
        this._releaseClickIndicators = new Set();
        this._cursorTracker = global.backend.get_cursor_tracker();
        this._press = null;
        this._drag = null;
        this._snapBackClones = new Map();
    }

    enable() {
        this._createButton();
        this._xpDrawer = new WindowsXpTrayDrawer({
            button: this._button,
            isBusy: () => this.menuIsOpen,
        });
        this._menuManager = new PopupMenu.PopupMenuManager(this._button);
        this._overrideOutsideClicks();

        this._menu = new TrayOverflowMenu(
            this._settings,
            this._button,
            0.5,
            panelArrowSide(this._settings)
        );
        this._menu.actor.add_style_class_name('panel-menu');
        this._menu.actor.add_style_class_name('simple-taskbar-tray-overflow-menu');

        const section = new PopupMenu.PopupMenuSection();
        this._grid = new TrayIconBox({
            style_class: 'simple-taskbar-tray-overflow-grid',
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
        });
        section.actor.add_child(this._grid);
        this._menu.addMenuItem(section);
        this._menu.actor.hide();
        Main.uiGroup.add_child(this._menu.actor);
        this._menuManager.addMenu(this._menu);
        this._hoverAnimation = new TrayIconHoverAnimation({
            settings: this._settings,
            menu: this._menu,
            grid: this._grid,
            getEntries: () => [...this._stashed.values()],
            isBusy: () => Boolean(this._drag),
        });
        // The stashed indicators keep the menus of their applications, so
        // only the menu of the arrow itself is styled.
        this._styler = new MenuPopupStyler({
            settings: this._settings,
            menu: this._menu,
            scope: POPUP_STYLE_SCOPES.tray,
            isLight: shellMenusUseLightTheme,
            getMonitorIndex: () => Main.layoutManager.findIndexForActor(this._button),
            layoutKeys: [POPUP_SPACING_KEYS.tray.padding],
            layoutStyle: () => popupLengthStyle(this._settings, POPUP_SPACING_KEYS.tray.padding, 'padding'),
        });
        this._styler.enable();

        this._menu.connectObject('open-state-changed', (_menu, open) => {
            this._hoverAnimation.sync();
            if (open) {
                const source = this._menu.sourceActor ?? this._button;
                this._activeMenuSource = source;
                source.add_style_pseudo_class('active');
                this._turnArrow(source, true);
                this._syncTheme();
                this._queueMenuArrowAlignment();
            } else {
                this._turnArrow(this._activeMenuSource, false);
                // While the BoxPointer fades out at a secondary arrow, moving
                // it back to the primary arrow would make the menu jump there.
                if (this._menu._boxPointer.visible)
                    this._clearActiveMenuSource();
                else
                    this._restoreMenuSource();
                this._closeStashedMenus();
            }
        }, 'menu-closed', () => {
            if (!this._menu.isOpen)
                this._restoreMenuSource();
        }, this);
        this._button.menu.connectObject('open-state-changed', (menu, open) => {
            if (!open)
                return;

            menu.close();
            if (!this._usesXpDrawer())
                this._toggleMenuFrom(this._button);
        }, this);
        this._menu.actor.connectObject(
            'captured-event',
            (_actor, event) => {
                if (event.type() === Clutter.EventType.MOTION)
                    this._hoverAnimation.sync();
                return this._switchToHoveredPanelMenu(event);
            },
            'destroy',
            () => this._onActorDestroyed(),
            this
        );
        this._button.connectObject('destroy', () => this._onActorDestroyed(), this);
        // The submenu can grab the release before the tray or stage gets it.
        // A filter for every stage (Shell has one): one for global.stage
        // makes Clutter look up the stage of events without an actor, such
        // as a new input device, which logs a clutter_actor_get_stage
        // CRITICAL.
        this._inputFilterId = Clutter.event_add_filter(
            null, event => this._handleItemRelease(event)
        );
        connectElementStyles(this._settings, TRAY_ITEM_PLACES, () => {
            for (const entry of this._stashed.values())
                this._syncItemStyle(entry);
        }, this);
        this._settings.connectObject(
            'changed::tray-overflow-enabled', () => this._sync(),
            `changed::${ICON_SIZE_KEY}`, () => this._syncIconSizes(),
            `changed::${NORMALIZE_ICONS_KEY}`, () => this._syncIconSizes(),
            `changed::${TRAY_HOVER_ANIMATION_TYPE_KEY}`, () => this._syncIconSizes(),
            `changed::${POPUP_SPACING_KEYS.tray.spacing}`, () => this._queueRelayout(),
            `changed::${POPUP_SPACING_KEYS.tray.vertical}`, () => this._queueRelayout(),
            `changed::${VISIBLE_ICONS_KEY}`, () => this._sync(),
            `changed::${EXTENSION_ICONS_KEY}`, () => this._sync(),
            `changed::${ICON_ORDER_KEY}`, () => this._relayoutGrid(),
            'changed::windows-xp-theme-enabled',
            () => this._onXpThemeChanged(),
            this
        );
        for (const box of [
            Main.panel._leftBox,
            Main.panel._centerBox,
            Main.panel._rightBox,
        ]) {
            box.connectObject(
                'child-added',
                (_box, container) => this._onPanelChildAdded(container),
                this
            );
        }

        this._syncPanelPosition();
        this._hidePanelTrayIndicators();
        this._syncButtonVisibility(false);
        this._queueRescan();
    }

    destroy() {
        this._iconColors?.destroy();
        this._iconColors = null;
        if (this._rescanId) {
            GLib.Source.remove(this._rescanId);
            this._rescanId = 0;
        }
        if (this._relayoutId) {
            GLib.Source.remove(this._relayoutId);
            this._relayoutId = 0;
        }
        if (this._menuRaiseId) {
            GLib.Source.remove(this._menuRaiseId);
            this._menuRaiseId = 0;
        }
        if (this._activationCloseId) {
            GLib.Source.remove(this._activationCloseId);
            this._activationCloseId = 0;
        }
        if (this._alignBeforeUpdateId) {
            global.stage.disconnect(this._alignBeforeUpdateId);
            this._alignBeforeUpdateId = 0;
        }
        this._menuRaiseIndicator = null;
        this._cancelDrag();
        this._resetArrows();
        this._menu.disconnectObject(this);
        this._button.menu.disconnectObject(this);
        this._menu.actor.disconnectObject(this);
        this._button.disconnectObject(this);
        this._settings.disconnectObject(this);
        Clutter.event_remove_filter(this._inputFilterId);
        this._inputFilterId = 0;
        this._pressedItem = null;
        Main.panel._leftBox.disconnectObject(this);
        Main.panel._centerBox.disconnectObject(this);
        Main.panel._rightBox.disconnectObject(this);
        if (this._outsideClickGesture)
            this._outsideClickGesture.disconnectObject(this);
        this._outsideClickGesture = null;

        this._hoverAnimation.destroy();
        this._releaseAll();
        this._unwatchAllKept();

        this._styler.destroy({actorsDestroyed: this._actorsDestroyed});
        this._styler = null;
        if (this._menu) {
            this._menuManager.removeMenu(this._menu);
            this._menu.destroy();
        }
        this._menu = null;
        this._menuManager = null;
        this._grid = null;
        this._hoverAnimation = null;
        this._xpDrawer.destroy();
        this._xpDrawer = null;
        this._icon.destroy();

        if (this._button) {
            delete Main.panel.statusArea[TRAY_OVERFLOW_ROLE];
            this._button.menu?.disconnectObject?.(Main.panel);
            if (this._button.menu)
                Main.panel.menuManager?.removeMenu?.(this._button.menu);
            this._button.destroy();
        }
        for (const button of [...this._secondaryButtons.keys()])
            this.destroySecondaryButton(button);
        this._button = null;
        this._icon = null;
        this._secondaryButtons = null;
        this._activeMenuSource = null;
        this._cursorTracker = null;
        this._settings = null;
    }

    // The shell destroys the panel and uiGroup actors on shutdown without
    // disabling extensions first, so a queued relayout must not touch them.
    _onActorDestroyed() {
        this._actorsDestroyed = true;
        if (this._relayoutId) {
            GLib.Source.remove(this._relayoutId);
            this._relayoutId = 0;
        }
    }

    get drawerActor() {
        return this._xpDrawer.actor;
    }

    close() {
        closePopupMenu(this._menu, false);
    }

    _switchToHoveredPanelMenu(event) {
        if (event.type() !== Clutter.EventType.MOTION || !this._menu.isOpen ||
            this._settings.get_boolean('panel-menu-click-only'))
            return Clutter.EVENT_PROPAGATE;

        const [x, y] = event.get_coords();
        const target = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, x, y);
        if (!Main.panel.contains(target))
            return Clutter.EVENT_PROPAGATE;

        const buttons = Object.values(Main.panel.statusArea);
        for (let actor = target; actor !== Main.panel; actor = actor.get_parent()) {
            if (!buttons.includes(actor))
                continue;
            if (actor.menu instanceof PopupMenu.PopupMenu) {
                closePopupMenu(this._menu);
                openPopupMenu(actor.menu);
            }
            break;
        }
        return Clutter.EVENT_PROPAGATE;
    }

    get menuIsOpen() {
        if (this._menu.isOpen || this._drag)
            return true;

        return [...this._stashed.values()].some(
            ({indicator}) => indicator.menu.isOpen
        );
    }

    createSecondaryButton() {
        const button = new St.Button({
            style_class:
                'panel-button simple-taskbar-tray-overflow',
            accessible_name: _('Tray icons'),
            reactive: true,
            can_focus: true,
            track_hover: true,
            visible: this._secondaryButtonsVisible,
        });
        const icon = new St.Icon({
            icon_name: this._icon.icon_name,
            style_class: 'system-status-icon',
        });
        icon.set_pivot_point(0.5, 0.5);
        button.child = icon;
        button.connectObject(
            'button-press-event',
            () => {
                if (this._usesXpDrawer())
                    this._xpDrawer.toggle();
                else
                    this._toggleMenuFrom(button);
                return Clutter.EVENT_STOP;
            },
            this
        );
        this._secondaryButtons.set(button, icon);
        return button;
    }

    destroySecondaryButton(button) {
        if (!this._secondaryButtons.has(button))
            return;

        if (this._menu?.sourceActor === button) {
            closePopupMenu(this._menu, false);
            this._restoreMenuSource();
        }
        this._turnArrow(button, false, false);
        button.disconnectObject(this);
        this._secondaryButtons.delete(button);
        button.destroy();
    }

    _turnArrow(source, open, animate = true) {
        const icon = source === this._button ? this._icon : this._secondaryButtons.get(source);
        if (!icon)
            return;

        icon.remove_transition('rotation-angle-z');
        const angle = open && !this._settings.get_boolean('windows-xp-theme-enabled') ? 180 : 0;
        if (!animate || !St.Settings.get().enable_animations) {
            icon.rotation_angle_z = angle;
            return;
        }
        icon.ease({
            rotation_angle_z: angle,
            duration: ARROW_SPIN_ANIMATION_TIME,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
        });
    }

    _resetArrows() {
        this._turnArrow(this._button, false, false);
        for (const button of this._secondaryButtons.keys())
            this._turnArrow(button, false, false);
    }

    _syncButtonVisibility(visible) {
        visible ||= Boolean(this._drag && !this._drag.fromOverflow);
        this._secondaryButtonsVisible = visible;
        this._button.visible = visible;
        this._button.container.visible = visible;
        for (const button of this._secondaryButtons.keys())
            button.visible = visible;
    }

    _syncTheme() {
        this._menu.actor.remove_style_class_name(LIGHT_MENU_CLASS);
        if (shellMenusUseLightTheme())
            this._menu.actor.add_style_class_name(LIGHT_MENU_CLASS);
    }

    _queueMenuArrowAlignment() {
        if (this._alignBeforeUpdateId)
            return;

        this._alignBeforeUpdateId = global.stage.connect('before-update', () => {
            global.stage.disconnect(this._alignBeforeUpdateId);
            this._alignBeforeUpdateId = 0;
            this._alignMenuArrow();
        });
    }

    _alignMenuArrow() {
        const boxPointer = this._menu._boxPointer;
        if (boxPointer._arrowSide !== St.Side.LEFT &&
            boxPointer._arrowSide !== St.Side.RIGHT)
            return;

        const allocation = boxPointer.get_allocation_box();
        const height = allocation.y2 - allocation.y1;
        const [, , , naturalHeight] = boxPointer.get_preferred_size();
        if (height === naturalHeight)
            return;

        const themeNode = boxPointer.get_theme_node();
        const margin = 4 * themeNode.get_length('-arrow-border-radius') +
            themeNode.get_length('-arrow-border-width') +
            themeNode.get_length('-arrow-base');
        const span = naturalHeight - margin;
        if (span <= 0)
            return;

        const alignment = Math.clamp((height - margin) / (2 * span), 0, 1);
        if (alignment === boxPointer._arrowAlignment)
            return;

        boxPointer.setPosition(boxPointer._sourceActor, alignment);
    }

    _syncPanelPosition() {
        syncMenuArrowSide(this._menu, this._settings);
        this._setMenuSource(this._button);
        this._button.remove_all_children();
        if (this._usesXpDrawer()) {
            this._button.add_child(this._xpDrawer.arrowSlot);
            return;
        }

        this._icon.rotation_angle_z = 0;
        this._button.add_child(this._icon);
        const position = panelPosition(this._settings);
        let iconName;
        if (position === 'top') {
            iconName = 'pan-down-symbolic';
            this._menu.actor.remove_style_class_name(
                'simple-taskbar-bottom-panel-menu'
            );
        } else if (position === 'bottom') {
            iconName = 'pan-up-symbolic';
            this._menu.actor.add_style_class_name(
                'simple-taskbar-bottom-panel-menu'
            );
        } else {
            iconName = position === 'left'
                ? 'pan-end-symbolic'
                : 'pan-start-symbolic';
            this._menu.actor.remove_style_class_name(
                'simple-taskbar-bottom-panel-menu'
            );
        }
        this._icon.icon_name = iconName;
        for (const icon of this._secondaryButtons.values())
            icon.icon_name = iconName;
    }

    _usesXpDrawer() {
        return this._settings.get_boolean('windows-xp-theme-enabled');
    }

    _onXpThemeChanged() {
        this._cancelDrag();
        this._resetArrows();
        closePopupMenu(this._menu, false);
        this._xpDrawer.collapse();
        this._releaseAll();
        this._syncPanelPosition();
        this._sync();
    }

    _createButton() {
        this._button = new PanelMenu.Button(0.5, _('Tray icons'), true);
        this._button.add_style_class_name('simple-taskbar-tray-overflow');
        this._icon = new St.Icon({
            icon_name: 'pan-up-symbolic',
            style_class: 'system-status-icon',
        });
        this._icon.set_pivot_point(0.5, 0.5);
        this._button.connect('button-press-event', () => {
            if (this._usesXpDrawer())
                this._xpDrawer.toggle();
            else
                this._toggleMenuFrom(this._button);
            return Clutter.EVENT_STOP;
        });
        Main.panel.addToStatusArea(
            TRAY_OVERFLOW_ROLE,
            this._button,
            0,
            this._settings.get_string('tray-overflow-position')
        );
    }

    _toggleMenuFrom(source) {
        if (this._menu.isOpen && this._menu.sourceActor === source) {
            closePopupMenu(this._menu);
            return;
        }
        if (this._menu.isOpen)
            closePopupMenu(this._menu, false);

        this._setMenuSource(source);
        openPanelPopupMenu(
            this._menu,
            source,
            dynamicTaskbarEnabled(this._settings)
        );
    }

    _setMenuSource(source) {
        this._menu.sourceActor = source;
        this._menu.focusActor = source;
        this._menu._boxPointer.setPosition(source, 0.5);
    }

    _clearActiveMenuSource() {
        if (this._activeMenuSource)
            this._activeMenuSource.remove_style_pseudo_class('active');
        this._activeMenuSource = null;
    }

    _restoreMenuSource() {
        this._clearActiveMenuSource();
        if (this._button && this._menu)
            this._setMenuSource(this._button);
    }

    _overrideOutsideClicks() {
        const manager = this._menuManager;
        if (SHELL_VERSION >= 51) {
            const gesture = manager._clickGesture;
            this._outsideClickGesture = gesture;
            gesture.connectObject(
                'may-recognize',
                () => !this._eventInStashedMenu(gesture.get_point_event(0)),
                this
            );
            return;
        }

        const inherited = manager._onCapturedEvent.bind(manager);
        manager._onCapturedEvent = (actor, event) => {
            const type = event.type();
            const isPress = type === Clutter.EventType.BUTTON_PRESS ||
                type === Clutter.EventType.TOUCH_BEGIN;
            if (isPress && this._eventInStashedMenu(event))
                return Clutter.EVENT_PROPAGATE;
            return inherited(actor, event);
        };
    }

    _eventInStashedMenu(event) {
        const target = global.stage.get_event_actor(event);
        if (!target)
            return false;

        for (const {indicator} of this._stashed.values()) {
            const menuActor = indicator.menu.actor;
            if (popupActorContains(menuActor, target))
                return true;
        }
        return false;
    }

    _closeStashedMenus() {
        for (const {indicator} of this._stashed.values())
            closePopupMenu(indicator.menu, false);
    }

    _queueRescan() {
        if (this._rescanId)
            return;

        this._rescanId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            RESCAN_DELAY,
            () => {
                this._rescanId = 0;
                this._sync();
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    _onPanelChildAdded(container) {
        if (!this._settings.get_boolean('tray-overflow-enabled'))
            return;

        for (const [role, indicator] of Object.entries(Main.panel.statusArea)) {
            if (this._isCollectable(role, indicator) &&
                indicator.container === container) {
                if (this._isKept(role, indicator))
                    break;
                // The container belongs to another extension, whose own
                // handlers run from hide(). Ubuntu AppIndicator dereferences
                // a null SettingsManager while it is mid-disable, which would
                // otherwise escape into enable() and skip the controllers
                // built after this one.
                try {
                    if (container.visible && !this._pendingHides.has(container)) {
                        const id = container.connect('destroy', () =>
                            this._pendingHides.delete(container));
                        this._pendingHides.set(container, id);
                    }
                    container.hide();
                } catch (error) {
                    logError(error, 'Unable to hide tray indicator');
                }
                break;
            }
        }
        this._queueRescan();
    }

    _forgetPendingHide(container) {
        const id = this._pendingHides.get(container);
        if (id) {
            this._pendingHides.delete(container);
            container.disconnect(id);
        }
    }

    _restorePendingHides() {
        for (const container of this._pendingHides.keys()) {
            this._forgetPendingHide(container);
            try {
                container.show();
            } catch (error) {
                logError(error, 'Unable to restore tray indicator');
            }
        }
    }

    _hidePanelTrayIndicators() {
        for (const box of [
            Main.panel._leftBox,
            Main.panel._centerBox,
            Main.panel._rightBox,
        ]) {
            for (const container of box.get_children())
                this._onPanelChildAdded(container);
        }
    }

    _queueRelayout() {
        if (this._actorsDestroyed)
            return;

        if (this._relayoutId) {
            GLib.Source.remove(this._relayoutId);
            this._relayoutId = 0;
        }
        this._relayoutId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._relayoutId = 0;
            this._relayoutGrid();
            return GLib.SOURCE_REMOVE;
        });
    }

    _queueActivationMenuClose() {
        if (this._activationCloseId)
            return;

        this._activationCloseId = GLib.idle_add(
            GLib.PRIORITY_DEFAULT_IDLE,
            () => {
                this._activationCloseId = 0;
                closePopupMenu(this._menu);
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    _indicatorSupportsActivation(indicator) {
        if (!this._isAppIndicator(indicator))
            return false;
        if (indicator.constructor.name !== 'IndicatorStatusIcon')
            return true;
        return statusItem(indicator)?.supportsActivation !== false;
    }

    _handleIndicatorCapturedEvent(role, entry, event) {
        const handled = this._trackPress(role, entry.indicator, event);
        const type = event.type();
        if (type === Clutter.EventType.BUTTON_PRESS || type === Clutter.EventType.TOUCH_BEGIN ||
            type === Clutter.EventType.KEY_PRESS) {
            const input = activationInput(event);
            if (input)
                this._pressItem(entry, input);
        }
        if (event.type() !== Clutter.EventType.BUTTON_PRESS ||
            event.get_button() !== Clutter.BUTTON_PRIMARY)
            return Clutter.EVENT_PROPAGATE;

        const [x, y] = event.get_coords();
        const time = event.get_time();
        const {doubleClickDistance, doubleClickTime} =
            global.stage.context.get_settings();
        if (time > entry.lastClickTime + doubleClickTime ||
            Math.abs(x - entry.lastClickX) > doubleClickDistance ||
            Math.abs(y - entry.lastClickY) > doubleClickDistance)
            entry.clickCount = 0;

        entry.lastClickTime = time;
        entry.lastClickX = x;
        entry.lastClickY = y;
        entry.clickCount = (entry.clickCount % 2) + 1;

        if (entry.clickCount === 2 &&
            this._indicatorSupportsActivation(entry.indicator))
            this._queueActivationMenuClose();

        return handled;
    }

    _pressItem(entry, [device, detail]) {
        if (this._pressedItem?.entry === entry &&
            this._pressedItem.device === device && this._pressedItem.detail === detail)
            return;

        this._releasePressedItem();
        this._pressedItem = {entry, device, detail};
        this._syncItemStyle(entry);
    }

    _handleItemRelease(event) {
        if (this._press && event.type() === Clutter.EventType.BUTTON_RELEASE &&
            event.get_button() === Clutter.BUTTON_PRIMARY)
            this._stopPressTracking();
        if (this._pressedItem) {
            const type = event.type();
            if (type === Clutter.EventType.BUTTON_RELEASE || type === Clutter.EventType.TOUCH_END ||
                type === Clutter.EventType.TOUCH_CANCEL || type === Clutter.EventType.KEY_RELEASE) {
                const {device, detail} = this._pressedItem;
                const input = activationInput(event);
                if (input?.[0] === device && input?.[1] === detail)
                    this._releasePressedItem();
            }
        }
        return Clutter.EVENT_PROPAGATE;
    }

    _releasePressedItem() {
        if (!this._pressedItem)
            return;

        const {entry} = this._pressedItem;
        this._pressedItem = null;
        this._syncItemStyle(entry);
    }

    _syncItemStyle(entry) {
        // An indicator that went away is disposed before its cell is.
        if (this._usesXpDrawer() || this._stashed.get(entry.role) !== entry)
            return;

        const {cell, indicator, labelStyles} = entry;
        const pressed = this._pressedItem?.entry === entry;
        const pointer = cell.hover && !pressed ? 'Hover' : pointerState(indicator, pressed);
        const place = 'trayItem' + (indicator.menu.isOpen ? 'Open' : '') + pointer;
        // Icon Dominant takes the colour of the item's own icon (fix list
        // F11).
        const surface = elementSurface(this._settings, place,
            {dominant: () => this._iconColors?.getActorIconColor(indicator) ?? null});
        // Every state keeps the border width of the item at rest, so the
        // menu does not change size under the pointer.
        const frameBorder = realBorderWidth(elementSurface(this._settings, 'trayItemRest'));
        setItemStyle(cell, stateFadeCss(this._settings, TRAY_ITEM_PLACES) +
            itemSurfaceCss(cell, surface, {realBorder: true, frameBorder}) +
            placeRadiusCss(this._settings, place) + placePaddingCss(this._settings, place));
        const effects = elementEffects(this._settings, place);
        syncStyleEffects(cell, effects);
        syncContentShadows(indicator, {iconShadow: effects.iconShadow});
        const text = (surface ? surfaceTextCss(surface) : '') + textShadowCss(effects.textShadow);
        if (!text) {
            this._restoreItemLabels(entry);
            return;
        }

        for (const label of itemLabels(indicator)) {
            if (!labelStyles.has(label)) {
                labelStyles.set(label, {
                    style: label.get_style(),
                    destroyId: label.connect('destroy', () => labelStyles.delete(label)),
                });
            }
            const {style} = labelStyles.get(label);
            setItemStyle(label, appendStyle(style, text));
        }
    }

    _restoreItemLabels({labelStyles}) {
        for (const [label, {style, destroyId}] of labelStyles) {
            label.disconnect(destroyId);
            setItemStyle(label, style);
        }
        labelStyles.clear();
    }

    _syncIndicatorMenuStacking(indicator, open) {
        if (!open && this._menuRaiseIndicator !== indicator)
            return;

        this._menuRaiseIndicator = null;
        if (!open || indicator.menu.actor.get_parent() !== Main.uiGroup) {
            if (this._menuRaiseId) {
                GLib.Source.remove(this._menuRaiseId);
                this._menuRaiseId = 0;
            }
            return;
        }
        if (this._usesXpDrawer())
            return;

        this._menu.settle();
        const [overflowX, overflowY] =
            this._menu.actor.get_transformed_position();
        const [overflowWidth, overflowHeight] =
            this._menu.actor.get_transformed_size();
        // The icon at rest: a hover animation holds it there, along the
        // panel, while its menu is open.
        const {container} = indicator;
        const [cellX, cellY] = container.get_parent().get_transformed_position();
        const centerX = cellX + (container.allocation.x1 + container.allocation.x2) / 2;
        const centerY = cellY + (container.allocation.y1 + container.allocation.y2) / 2;
        const sourceAlignment = panelIsVertical(this._settings)
            ? (centerY - overflowY) / overflowHeight
            : (centerX - overflowX) / overflowWidth;
        indicator.menu._boxPointer.setPosition(this._menu.actor, 0.5);
        indicator.menu.setSourceAlignment(sourceAlignment);

        this._menuRaiseIndicator = indicator;
        if (this._menuRaiseId) {
            GLib.Source.remove(this._menuRaiseId);
            this._menuRaiseId = 0;
        }
        this._menuRaiseId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._menuRaiseId = 0;
            this._menuRaiseIndicator = null;
            Main.uiGroup.set_child_above_sibling(indicator.menu.actor, null);
            return GLib.SOURCE_REMOVE;
        });
    }

    _handleIndicatorMenuCapturedEvent(entry, actor, event) {
        const type = event.type();
        const isPress = type === Clutter.EventType.BUTTON_PRESS ||
            type === Clutter.EventType.TOUCH_BEGIN;
        if (!isPress)
            return Clutter.EVENT_PROPAGATE;

        const target = global.stage.get_event_actor(event);
        if (target && actor.contains(target))
            return Clutter.EVENT_PROPAGATE;

        const sameIndicator = target &&
            entry.cell.contains(target);
        if (type === Clutter.EventType.BUTTON_PRESS && sameIndicator &&
            (event.get_button() === Clutter.BUTTON_PRIMARY ||
             event.get_button() === Clutter.BUTTON_SECONDARY))
            return Clutter.EVENT_PROPAGATE;

        closePopupMenu(this._menu);
        return Clutter.EVENT_PROPAGATE;
    }

    _isAppIndicator(indicator) {
        return APPINDICATOR_CLASSES.includes(indicator.constructor.name);
    }

    _isCollectable(role, indicator) {
        return isTrayIndicator(role, indicator) || this._isExtensionIndicator(role, indicator);
    }

    _isExtensionIndicator(role, indicator) {
        if (role === TRAY_OVERFLOW_ROLE || !indicator?.container || !indicator.menu || this._isAppIndicator(indicator))
            return false;

        const {left, center, right} = Main.sessionMode.panel;
        return ![...left, ...center, ...right].includes(role);
    }

    _sync() {
        if (!this._settings.get_boolean('tray-overflow-enabled')) {
            this._cancelDrag();
            this._releaseAll();
            this._unwatchAllKept();
            this._syncButtonVisibility(false);
            return;
        }

        for (const [role, entry] of [...this._stashed]) {
            const {indicator} = entry;
            if (Main.panel.statusArea[role] !== indicator || this._isKept(role, indicator)) {
                this._release(role);
                continue;
            }
            const key = this._indicatorKey(role, indicator);
            if (entry.orderKey !== key) {
                entry.orderKey = key;
                this._queueRelayout();
            }
        }

        const panelBoxes = [
            Main.panel._leftBox,
            Main.panel._centerBox,
            Main.panel._rightBox,
        ];
        for (const entry of this._stashed.values()) {
            const parent = entry.indicator.container.get_parent();
            if (panelBoxes.includes(parent))
                this._reclaim(entry, parent);
        }

        const indicatorsByContainer = new Map();
        for (const [role, indicator] of Object.entries(Main.panel.statusArea)) {
            if (!this._stashed.has(role) &&
                this._isCollectable(role, indicator))
                indicatorsByContainer.set(indicator.container, [role, indicator]);
        }

        for (const box of panelBoxes) {
            for (const container of box.get_children()) {
                const entry = indicatorsByContainer.get(container);
                if (!entry)
                    continue;
                if (this._isKept(...entry)) {
                    this._watchKept(...entry);
                } else {
                    this._unwatchKept(entry[0]);
                    this._stash(...entry);
                }
            }
        }

        this._restorePendingHides();
        for (const role of [...this._kept.keys()]) {
            if (Main.panel.statusArea[role] !== this._kept.get(role))
                this._unwatchKept(role);
        }

        this._syncButtonVisibility(this._buttonIsNeeded());
        this._syncTheme();
    }

    // The title and the id without the number some apps add at each start.
    // Null for an icon that names itself with neither.
    _iconKey(indicator) {
        const legacy = indicator.constructor.name === 'IndicatorTrayIcon';
        const id = legacy ? indicator._icon?.wm_class : statusItem(indicator)?.id;
        if (typeof id !== 'string' || !id.trim() || id.includes('\0'))
            return null;
        if (legacy)
            return `legacy:${id}`;

        const title = statusItem(indicator).title ?? '';
        const name = id.replace(/[-_]?\d+$/, '');
        return title || name ? `${title}:${name}` : null;
    }

    _watchIdentity(indicator) {
        const legacy = indicator.constructor.name === 'IndicatorTrayIcon';
        const provider = legacy ? indicator._icon : statusItem(indicator);
        if (typeof provider?.connect !== 'function')
            return;

        const ids = [];
        if (provider instanceof GObject.Object) {
            const signals = legacy ? ['notify::wm-class'] : ['notify::id', 'notify::title'];
            if (GObject.signal_lookup('ready', provider.constructor.$gtype))
                signals.push('ready');
            ids.push(...signals.map(signal => provider.connect(signal, () => this._queueRescan())));
        } else {
            // The items of AppIndicator are no GObjects. They report a new
            // title as a new accessible name, as they do a label or status.
            let key = this._iconKey(indicator);
            ids.push(provider.connect('accessible-name', () => {
                const newKey = this._iconKey(indicator);
                if (newKey === key)
                    return;
                key = newKey;
                this._queueRescan();
            }));
        }
        this._identityWatches.set(indicator, () => ids.forEach(id => provider.disconnect(id)));
    }

    _unwatchIdentity(indicator) {
        this._identityWatches.get(indicator)?.();
        this._identityWatches.delete(indicator);
    }

    _isKept(role, indicator) {
        const key = this._indicatorKey(role, indicator);
        return this._isCollectedByDefault(indicator)
            ? this._settings.get_strv(VISIBLE_ICONS_KEY).includes(key)
            : !this._settings.get_strv(EXTENSION_ICONS_KEY).includes(key);
    }

    _isCollectedByDefault(indicator) {
        return this._isAppIndicator(indicator) || this._usesXpDrawer();
    }

    _setKept(role, indicator, kept) {
        const key = this._indicatorKey(role, indicator);
        if (!key)
            return;
        if (this._isCollectedByDefault(indicator))
            this._setListed(VISIBLE_ICONS_KEY, key, kept);
        else
            this._setListed(EXTENSION_ICONS_KEY, key, !kept);
    }

    _setListed(settingKey, value, listed) {
        const values = this._settings.get_strv(settingKey)
            .filter(candidate => candidate !== value);
        if (listed)
            values.push(value);
        this._settings.set_strv(settingKey, values);
    }

    _watchKept(role, indicator) {
        if (this._kept.get(role) === indicator)
            return;

        this._unwatchKept(role);
        this._kept.set(role, indicator);
        this._watchIdentity(indicator);
        if (this._isAppIndicator(indicator))
            indicator.container.show();
        indicator.connectObject(
            'captured-event',
            (_indicator, event) => this._trackPress(role, indicator, event),
            'destroy', () => {
                this._unwatchKept(role);
                this._releaseClickIndicators.delete(indicator);
            },
            this
        );
        this._clickOnRelease(indicator);
    }

    _unwatchKept(role) {
        const indicator = this._kept.get(role);
        if (!indicator)
            return;

        this._kept.delete(role);
        this._cancelDrag(indicator);
        this._unwatchIdentity(indicator);
        indicator.disconnectObject(this);
        this._restoreClickOnPress(indicator);
    }

    _unwatchAllKept() {
        for (const role of [...this._kept.keys()])
            this._unwatchKept(role);
    }

    _clickOnRelease(indicator) {
        if (SHELL_VERSION < 50 || this._isAppIndicator(indicator) ||
            !indicator._clickGesture?.get_recognize_on_press())
            return;

        indicator._clickGesture.set_recognize_on_press(false);
        this._releaseClickIndicators.add(indicator);
    }

    _restoreClickOnPress(indicator) {
        if (this._releaseClickIndicators.delete(indicator))
            indicator._clickGesture.set_recognize_on_press(true);
    }

    _shouldHoldPress(indicator, event) {
        return SHELL_VERSION < 50 && !this._isAppIndicator(indicator) &&
            global.stage.get_event_actor(event) === indicator;
    }

    _trackPress(role, indicator, event) {
        const type = event.type();
        if (type === Clutter.EventType.BUTTON_RELEASE) {
            const heldEvent = this._press?.heldEvent;
            this._stopPressTracking();
            if (heldEvent)
                indicator.event(heldEvent, false);
            return Clutter.EVENT_PROPAGATE;
        }
        if (type !== Clutter.EventType.BUTTON_PRESS ||
            event.get_button() !== Clutter.BUTTON_PRIMARY || this._drag)
            return Clutter.EVENT_PROPAGATE;

        this._stopPressTracking();
        if (!this._settings.get_boolean('tray-overflow-enabled') ||
            !this._indicatorKey(role, indicator))
            return Clutter.EVENT_PROPAGATE;

        const [x, y] = event.get_coords();
        const heldEvent = this._shouldHoldPress(indicator, event) ? event.copy() : null;
        this._press = {role, indicator, x, y, heldEvent};
        this._cursorTracker.connectObject(
            'position-invalidated', () => this._onPressMotion(),
            this
        );
        return heldEvent ? Clutter.EVENT_STOP : Clutter.EVENT_PROPAGATE;
    }

    _stopPressTracking() {
        this._press = null;
        this._cursorTracker.disconnectObject(this);
    }

    _onPressMotion() {
        const [x, y, mods] = global.get_pointer();
        if (!(mods & Clutter.ModifierType.BUTTON1_MASK)) {
            if (!this._press.heldEvent)
                this._stopPressTracking();
            return;
        }

        const {role, indicator, x: startX, y: startY} = this._press;
        const threshold = St.Settings.get().drag_threshold;
        if (Math.abs(x - startX) < threshold && Math.abs(y - startY) < threshold)
            return;

        this._stopPressTracking();
        if (Main.panel.statusArea[role] === indicator)
            this._beginDrag(role, indicator, x, y);
    }

    _beginDrag(role, indicator, x, y) {
        indicator._waitDoubleClickPromise?.cancel();
        closePopupMenu(indicator.menu, false);
        indicator.remove_style_pseudo_class('active');
        this._menu.settle();
        this._hoverAnimation.reset();

        const [sourceX, sourceY] = indicator.get_transformed_position();
        const [width, height] = indicator.allocation.get_size();
        const clone = new Clutter.Clone({
            source: indicator,
            x: sourceX,
            y: sourceY,
            width,
            height,
        });
        Main.uiGroup.add_child(clone);
        Shell.util_set_hidden_from_pick(clone, true);

        const eventActor = new Clutter.Actor({reactive: true});
        Main.uiGroup.add_child(eventActor);
        let grab = null;
        // A grab without a drag would take all input for good, so any failure
        // gives it back.
        try {
            grab = Main.pushModal(eventActor);
            if (!grabRefused(grab)) {
                this._releasePressedItem();
                this._drag = {
                    role,
                    indicator,
                    fromOverflow: this._stashed.has(role),
                    clone,
                    eventActor,
                    offsetX: sourceX - x,
                    offsetY: sourceY - y,
                    grab,
                    opacity: indicator.opacity,
                    order: null,
                };
                eventActor.connectObject(
                    'event', (_actor, event) => {
                        try {
                            return this._onDragEvent(eventActor, event);
                        } catch (error) {
                            if (this._drag?.eventActor === eventActor)
                                this._endDrag(null, false);
                            throw error;
                        }
                    },
                    this
                );
                indicator.opacity = 128;
                if (!this._drag.fromOverflow)
                    this._syncButtonVisibility(true);
                return;
            }
        } catch (error) {
            logError(error, 'Unable to drag tray indicator');
        }

        if (this._drag) {
            this._endDrag(null, false);
            return;
        }
        if (grab)
            Main.popModal(grab);
        eventActor.destroy();
        clone.destroy();
    }

    _onDragEvent(eventActor, event) {
        if (this._drag?.eventActor !== eventActor) {
            // Shell gives back the grab of a destroyed actor.
            eventActor.destroy();
            return Clutter.EVENT_PROPAGATE;
        }

        const type = event.type();
        if (type === Clutter.EventType.MOTION && !(event.get_state() & Clutter.ModifierType.BUTTON1_MASK)) {
            // Another grab, such as a system dialog, got the release.
            this._endDrag(null);
        } else if (type === Clutter.EventType.MOTION) {
            const [x, y] = event.get_coords();
            const {clone, offsetX, offsetY, fromOverflow} = this._drag;
            clone.set_position(x + offsetX, y + offsetY);
            if (fromOverflow)
                this._reorderDragged(x, y);
            else
                this._highlightDropTarget(this._dropTarget(x, y));
        } else if (type === Clutter.EventType.BUTTON_RELEASE &&
            event.get_button() === Clutter.BUTTON_PRIMARY) {
            this._endDrag(event.get_coords());
        } else if (type === Clutter.EventType.KEY_PRESS &&
            event.get_key_symbol() === Clutter.KEY_Escape) {
            this._endDrag(null);
        }
        return Clutter.EVENT_STOP;
    }

    _reorderDragged(x, y) {
        const {role, indicator} = this._drag;
        const order = this._orderAt(this._indicatorKey(role, indicator), x, y);
        if (!order)
            return;

        this._drag.order = order;
        this._relayoutGrid();
    }

    _orderAt(key, x, y) {
        const actor = global.stage.get_actor_at_pos(Clutter.PickMode.ALL, x, y);
        if (!actor || !key)
            return null;
        const target = this._orderedEntries().find(({cell}) => cell.contains(actor));
        if (!target?.orderKey || target.orderKey === key)
            return null;

        const {cell, orderKey} = target;
        const [cellX] = cell.get_transformed_position();
        const [cellWidth] = cell.get_transformed_size();
        const rtl = cell.get_text_direction() === Clutter.TextDirection.RTL;
        const after = x > cellX + cellWidth / 2 !== rtl;
        const stashedKeys = [...this._stashed.values()].map(entry => entry.orderKey).filter(Boolean);
        const current = [...new Set([...this._iconOrder(), ...stashedKeys])];
        const order = current.filter(candidate => candidate !== key);
        order.splice(order.indexOf(orderKey) + (after ? 1 : 0), 0, key);
        return order.join() === current.join() ? null : order;
    }

    _iconOrder() {
        return this._drag?.order ?? this._settings.get_strv(ICON_ORDER_KEY);
    }

    _indicatorKey(role, indicator) {
        return this._isAppIndicator(indicator) ? this._iconKey(indicator) : role;
    }

    _orderedEntries() {
        const order = this._iconOrder();
        const position = ({orderKey}) => {
            const index = order.indexOf(orderKey);
            return index < 0 ? order.length : index;
        };
        return [...this._stashed.values()].sort((a, b) => position(a) - position(b));
    }

    _dropTarget(x, y) {
        const target = global.stage.get_actor_at_pos(Clutter.PickMode.ALL, x, y);
        if (!target)
            return null;
        if (this._button.container.contains(target) || this._xpDrawer.actor.contains(target) ||
            this._menu.actor.contains(target))
            return this._button;
        for (const button of this._secondaryButtons.keys()) {
            if (button.contains(target))
                return button;
        }
        return Main.panel.contains(target) ? Main.panel : null;
    }

    _highlightDropTarget(target) {
        for (const button of [this._button, ...this._secondaryButtons.keys()])
            setStylePseudoClass(button, 'active', button === target || button === this._activeMenuSource);
    }

    _cancelDrag(source = null) {
        if (!source || this._press?.indicator === source)
            this._stopPressTracking();
        if (!source || this._pressedItem?.entry.indicator === source)
            this._releasePressedItem();
        if (this._drag && (!source || this._drag.indicator === source))
            this._endDrag(null, false);
        for (const [clone, indicator] of this._snapBackClones) {
            if (!source || source === indicator) {
                this._snapBackClones.delete(clone);
                clone.remove_all_transitions();
                clone.destroy();
            }
        }
    }

    _endDrag(coords, animate = true) {
        const {role, indicator, fromOverflow, clone, eventActor, grab, opacity, order} = this._drag;
        this._drag = null;
        let target = null;
        try {
            target = coords ? this._dropTarget(...coords) : null;
        } finally {
            Main.popModal(grab);
            eventActor.disconnectObject(this);
            eventActor.destroy();
        }
        this._xpDrawer.restartCollapseTimeout();
        indicator.opacity = opacity;
        this._highlightDropTarget(null);
        if (!fromOverflow)
            this._syncButtonVisibility(this._buttonIsNeeded());

        if (Main.panel.statusArea[role] !== indicator || !animate) {
            clone.destroy();
            return;
        }

        if (fromOverflow ? target === Main.panel : target === this._button || this._secondaryButtons.has(target)) {
            clone.destroy();
            if (fromOverflow) {
                closePopupMenu(this._menu);
            } else {
                const newOrder = this._orderAt(this._indicatorKey(role, indicator), ...coords);
                if (newOrder)
                    this._settings.set_strv(ICON_ORDER_KEY, newOrder);
            }
            this._setKept(role, indicator, fromOverflow);
            return;
        }
        if (order && target !== this._button && !this._secondaryButtons.has(target)) {
            clone.destroy();
            this._relayoutGrid();
            return;
        }

        const [x, y] = indicator.get_transformed_position();
        if (order)
            this._settings.set_strv(ICON_ORDER_KEY, order);
        this._snapBackClones.set(clone, indicator);
        clone.ease({
            x,
            y,
            duration: SNAP_BACK_ANIMATION_TIME,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            onStopped: () => {
                if (this._snapBackClones.delete(clone))
                    clone.destroy();
            },
        });
    }

    _buttonIsNeeded() {
        if (this._drag && !this._drag.fromOverflow)
            return true;

        return [...this._stashed.values()]
            .some(({indicator}) => indicator.visible);
    }

    _recordOrigin(parent, container) {
        const siblings = parent.get_children();
        const ownContainer = this._button.container;
        for (let index = siblings.indexOf(container) - 1; index >= 0; index--) {
            if (siblings[index] !== ownContainer)
                return {parent, after: siblings[index]};
        }
        return {parent, after: null};
    }

    _applyTrayIndicatorStyle(entry) {
        const currentStyle = entry.indicator.get_style() ?? '';
        if (currentStyle === entry.appliedStyle)
            return;

        entry.originalStyle = currentStyle;
        entry.appliedStyle = appendStyle(currentStyle, TRAY_INDICATOR_STYLE);
        entry.indicator.set_style(entry.appliedStyle);
        entry.indicator.queue_relayout();
    }

    _reclaim(entry, parent) {
        const container = entry.indicator.container;
        entry.origin = this._recordOrigin(parent, container);
        parent.remove_child(container);
        entry.cell.child = container;
        this._forgetPendingHide(container);
        container.show();
        this._queueRelayout();
    }

    _stash(role, indicator) {
        if (!this._isCollectable(role, indicator))
            return;

        const container = indicator.container;
        const parent = container.get_parent();
        if (!parent)
            return;

        const origin = this._recordOrigin(parent, container);
        parent.remove_child(container);
        const cell = new St.Bin({
            style_class: 'simple-taskbar-tray-overflow-cell',
            child: container,
            reactive: true,
            track_hover: true,
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._forgetPendingHide(container);
        if (!this._isAppIndicator(indicator))
            cell.add_style_class_name('simple-taskbar-tray-overflow-extension-cell');
        container.show();
        const entry = {
            role,
            indicator,
            origin,
            cell,
            orderKey: this._indicatorKey(role, indicator),
            originalStyle: indicator.get_style() ?? '',
            iconSizer: new TrayIconSizer(indicator),
            labelStyles: new Map(),
            clickCount: 0,
            lastClickTime: -1,
            lastClickX: -1,
            lastClickY: -1,
        };
        this._stashed.set(role, entry);
        this._watchIdentity(indicator);
        this._queueRelayout();

        cell.connect('notify::hover', () => {
            this._syncItemStyle(entry);
            this._hoverAnimation.sync();
        });
        // The cell draws the frame, while the app indicator owns activation.
        // Events picked inside the indicator already take their normal path.
        const forwardFrameEvent = (_cell, event) => {
            if (global.stage.get_event_actor(event) !== cell)
                return Clutter.EVENT_PROPAGATE;

            return indicator.event(event, true) || indicator.event(event, false);
        };
        cell.connect('button-press-event', forwardFrameEvent);
        cell.connect('button-release-event', forwardFrameEvent);
        cell.connect('touch-event', forwardFrameEvent);
        cell.connect('scroll-event', forwardFrameEvent);

        indicator.connectObject(
            'captured-event',
            (_indicator, event) =>
                this._handleIndicatorCapturedEvent(role, entry, event),
            this
        );

        indicator.connectObject(
            'destroy',
            () => this._forget(role),
            this
        );
        indicator.connectObject(
            'notify::visible',
            () => {
                this._queueRelayout();
                this._queueRescan();
            },
            'notify::hover',
            () => this._syncItemStyle(entry),
            'notify::pseudo-class',
            () => this._syncItemStyle(entry),
            'notify::mapped',
            () => {
                if (!indicator.mapped && this._pressedItem?.entry === entry)
                    this._releasePressedItem();
            },
            this
        );
        indicator.connectObject(
            'notify::style',
            () => {
                if (!this._xpDrawer.actor.contains(indicator))
                    this._applyTrayIndicatorStyle(entry);
            },
            this
        );
        indicator.menu.connectObject(
            'open-state-changed',
            (_menu, open) => {
                this._syncIndicatorMenuStacking(indicator, open);
                setStylePseudoClass(cell, 'checked', open);
                this._syncItemStyle(entry);
                this._hoverAnimation.sync();
                this._xpDrawer.restartCollapseTimeout();
            },
            'activate', () => closePopupMenu(this._menu),
            this
        );
        indicator.menu.actor.connectObject(
            'captured-event',
            (actor, event) =>
                this._handleIndicatorMenuCapturedEvent(entry, actor, event),
            this
        );
        this._applyTrayIndicatorStyle(entry);
        this._clickOnRelease(indicator);
        if (this._usesXpDrawer())
            return;
        entry.iconSizer.setRenderScale(hoverRenderScale(this._settings, TRAY_HOVER_ANIMATION_TYPE_KEY));
        entry.iconSizer.setNormalized(this._settings.get_boolean(NORMALIZE_ICONS_KEY));
        entry.iconSizer.setSize(this._settings.get_int(ICON_SIZE_KEY));
        this._syncItemStyle(entry);
    }

    _syncIconSizes() {
        if (this._usesXpDrawer())
            return;
        const size = this._settings.get_int(ICON_SIZE_KEY);
        const normalize = this._settings.get_boolean(NORMALIZE_ICONS_KEY);
        const renderScale = hoverRenderScale(this._settings, TRAY_HOVER_ANIMATION_TYPE_KEY);
        for (const {iconSizer} of this._stashed.values()) {
            iconSizer.setRenderScale(renderScale);
            iconSizer.setNormalized(normalize);
            iconSizer.setSize(size);
        }
        this._queueRelayout();
    }

    _forget(role) {
        const entry = this._stashed.get(role);
        if (!entry)
            return;

        this._stashed.delete(role);
        if (this._pressedItem?.entry === entry)
            this._pressedItem = null;
        this._cancelDrag(entry.indicator);
        this._unwatchIdentity(entry.indicator);
        // Clutter still reports the hover and the mapping of a destroyed
        // actor once its destroy handlers have run.
        entry.indicator.disconnectObject(this);
        this._releaseClickIndicators.delete(entry.indicator);
        this._syncIndicatorMenuStacking(entry.indicator, false);
        this._queueRelayout();
    }

    _release(role) {
        const entry = this._stashed.get(role);
        if (!entry)
            return;

        this._stashed.delete(role);
        const {indicator, origin, cell} = entry;
        this._cancelDrag(indicator);
        this._unwatchIdentity(indicator);
        this._restoreItemLabels(entry);
        syncContentShadows(indicator, NO_EFFECTS);
        indicator.disconnectObject(this);
        this._restoreClickOnPress(indicator);
        this._syncIndicatorMenuStacking(indicator, false);
        indicator.menu.actor.disconnectObject(this);
        indicator.menu.disconnectObject(this);
        closePopupMenu(indicator.menu, false);
        entry.iconSizer.destroy();
        if (indicator.menu instanceof PopupMenu.PopupMenu)
            indicator.menu.setSourceAlignment(0.5);
        indicator.set_style(entry.originalStyle || null);
        indicator.queue_relayout();

        const container = indicator.container;
        if (cell.get_parent() === this._grid)
            this._grid.remove_child(cell);
        cell.child = null;
        cell.destroy();
        if (origin.parent) {
            const anchorIndex = origin.after
                ? origin.parent.get_children().indexOf(origin.after)
                : -1;
            origin.parent.insert_child_at_index(container, anchorIndex + 1);
            container.show();
            container.ensure_style();
            indicator.ensure_style();
        }
        this._relayoutGrid();
    }

    _relayoutGrid() {
        if (this._actorsDestroyed)
            return;

        const retainedCells = new Set(
            [...this._stashed.values()].map(({cell}) => cell)
        );
        const gridRows = this._grid.get_children();
        for (const row of [...gridRows, this._xpDrawer.row]) {
            for (const cell of row.get_children()) {
                row.remove_child(cell);
                if (!retainedCells.has(cell))
                    cell.destroy();
            }
        }
        for (const row of gridRows)
            row.destroy();

        const spacing = gridSpacing(this._settings, POPUP_SPACING_KEYS.tray);
        this._grid.set_style(spacingStyle(spacing.vertical));
        const cells = this._orderedEntries()
            .filter(({indicator}) => indicator.visible)
            .map(({cell}) => cell);
        if (this._usesXpDrawer()) {
            for (const cell of cells)
                this._xpDrawer.row.add_child(cell);
            if (cells.length === 0)
                this._xpDrawer.collapse();
        } else {
            this._addGridRows(cells, spacing);
        }
        this._menu.actor.set_width(-1);
        this._menu.actor.set_height(-1);
        this._syncButtonVisibility(this._buttonIsNeeded());
    }

    _addGridRows(cells, spacing) {
        for (let index = 0; index < cells.length; index += GRID_MAX_COLUMNS) {
            const row = new TrayIconBox({
                style_class: 'simple-taskbar-tray-overflow-row',
                style: spacingStyle(spacing.horizontal),
                orientation: Clutter.Orientation.HORIZONTAL,
                x_expand: true,
            });
            for (const cell of cells.slice(index, index + GRID_MAX_COLUMNS))
                row.add_child(cell);
            this._grid.add_child(row);
        }
    }

    _releaseAll() {
        this._restorePendingHides();
        for (const role of [...this._stashed.keys()].reverse())
            this._release(role);
    }
}
