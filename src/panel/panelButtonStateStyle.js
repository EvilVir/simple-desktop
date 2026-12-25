// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {paintSurfaceCss, syncSurfaceGradient} from '../shared/gradientPaint.js';
import {cssRgba} from '../shared/surfaceStyle.js';
import {setHighlightLayerStyle} from '../shared/highlightSettings.js';
import {setHighlightLayerOpacity} from './highlightLayerFade.js';
import {highlightFadeCss} from '../shared/highlightFadeDuration.js';
import {HIGHLIGHT_STYLE_SCOPES} from '../shared/highlightStyleScopes.js';

export const PANEL_BUTTON_FOLLOW_KEYS = [
    'default-gnome-panel',
    'windows-xp-theme-enabled',
];

export const PLAIN_BUTTON_ELEMENT_PLACES = ['plainButtonRest', 'plainButtonHover', 'plainButtonPressed'];
export const MENU_BUTTON_ELEMENT_PLACES = [
    'menuButtonRest', 'menuButtonHover', 'menuButtonPressed',
    'menuButtonOpenRest', 'menuButtonOpenHover', 'menuButtonOpenPressed',
];

// The other buttons of the extension's panel take the hover highlight of
// the application icons, as the retired Match Application Highlight switch
// did by default; the GNOME top panel keeps the theme's hover. A style of
// the other buttons wins over it.
export function panelButtonsFollowAppHighlight(settings) {
    return !settings.get_boolean('default-gnome-panel') &&
        !settings.get_boolean('windows-xp-theme-enabled');
}

// The scope whose highlight override a panel button uses, or null for the
// application icon highlight.
export function buttonHighlightScope(button) {
    const actors = [button, ...button.get_children()];
    const hasClass = styleClass => actors.some(actor => actor.has_style_class_name?.(styleClass));
    const quickSettings = Main.panel.statusArea.quickSettings;
    if (hasClass('clock-display'))
        return HIGHLIGHT_STYLE_SCOPES.clock;
    if (quickSettings && actors.some(actor => actor === quickSettings || actor === quickSettings.container))
        return HIGHLIGHT_STYLE_SCOPES.system;
    if (hasClass('simple-taskbar-tray-overflow'))
        return HIGHLIGHT_STYLE_SCOPES.tray;
    if (hasClass('simple-taskbar-folder-menu-button'))
        return HIGHLIGHT_STYLE_SCOPES.folderMenu;
    return null;
}

function buttonHasMenu(button, scope) {
    // The Activities and focused-app buttons use the same three pointer
    // states even though the focused-app button also has a context menu.
    return Boolean(scope || (button !== Main.panel.statusArea.activities &&
        !button.has_style_class_name('simple-taskbar-focused-app-button') && button.menu?.actor));
}

// What a panel button is doing: held down (its own press, or the one tracked
// by PanelButtonPointerTracker, which buttons with a menu need), under the
// pointer or focused, open or checked, and whether it is a menu button.
export function panelButtonPointerState(button, tracked, scope = buttonHighlightScope(button)) {
    const has = pseudoClass => button.has_style_pseudo_class(pseudoClass);
    const ownPress = button instanceof St.Button && button.pressed;
    return {
        ownPress,
        pressed: ownPress || tracked,
        hovered: has('hover') || has('focus'),
        open: has('active') || has('checked'),
        menu: buttonHasMenu(button, scope),
    };
}

// Whether the pointer is on a button, also while a grab hides its hover.
// A size that is still to be laid out counts: reading the box lays it out.
export function pointerOverButton(button) {
    if (!button.mapped)
        return false;

    button.get_allocation_box();
    const [x, y] = global.get_pointer();
    const [left, top] = button.get_transformed_position();
    const [width, height] = button.get_transformed_size();
    return x >= left && x < left + width && y >= top && y < top + height;
}

// The page of the other buttons a panel button takes its shape (padding,
// icon size) from, the one of the place that draws its look
// (panelButtonElementPlace, styleGroupData.js): Menu open while its menu is
// open, whatever the pointer does. A button without a menu that is checked
// (Activities in the Overview) stays on its pointer states.
export function panelButtonShapeState(button, tracked) {
    const {pressed, hovered, open, menu} = panelButtonPointerState(button, tracked);
    if (menu && open)
        return 'active';
    return pressed ? 'pressed' : hovered ? 'hover' : 'normal';
}

// The element place that draws the look of a panel button.
export function panelButtonElementPlace({pressed, hovered, open, menu}) {
    return (menu ? open ? 'menuButtonOpen' : 'menuButton' : 'plainButton') + pointerState(pressed, hovered);
}

export function pointerState(pressed, hovered) {
    return pressed ? 'Pressed' : hovered ? 'Hover' : 'Rest';
}

export function panelButtonFadeStyle(fade) {
    return fade ? highlightFadeCss() : '';
}

// Keep state borders on a layer of their own so changing the border width
// cannot resize a button or alter the opacity of an inherited background.
export function syncButtonStateLayer(layer, blur, surface, radiusStyle, {fade, scale = 1}) {
    if (surface?.custom || surface?.border) {
        if (!surface.custom)
            syncSurfaceGradient(layer, null);
        const fill = surface.custom ? paintSurfaceCss(layer, {...surface, border: null, text: null}) : '';
        const border = surface.border
            ? `border: ${surface.borderWidth * scale}px solid ${cssRgba(surface.border)}; `
            : '';
        blur?.setTargetOverride(layer, surface.blur);
        setHighlightLayerStyle(layer, radiusStyle + fill + border + panelButtonFadeStyle(fade),
            surface.custom && !surface.translucent);
        setHighlightLayerOpacity(layer, 255, fade);
    } else {
        setHighlightLayerOpacity(layer, 0, fade);
    }
}

// Menus can grab the pointer on button-down and consume the release. Watch
// the primary release through a stage event filter so it still clears the
// pressed state even when a grab keeps captured-event from seeing it.
export class PanelButtonPointerTracker {
    constructor(findButton, changed) {
        this._changed = changed;
        this._pressed = null;
        this._releaseFilterId = 0;
        this._openHover = new Map();
        this._cursorTracker = global.backend.get_cursor_tracker();
        this._cursorChangedId = 0;
        global.stage.connectObject('captured-event', (_stage, event) => {
            if (event.type() === Clutter.EventType.BUTTON_PRESS &&
                event.get_button() === Clutter.BUTTON_PRIMARY) {
                const button = findButton(global.stage.get_event_actor(event));
                if (button) {
                    this._setPressed(button);
                    this._watchRelease();
                }
            }
            return Clutter.EVENT_PROPAGATE;
        }, this);
    }

    isPressed(button) {
        return button === this._pressed;
    }

    // A popup grab clears :hover on its source. Track the physical pointer
    // while the grab is held so crossing the source still changes its row.
    watchOpenHover(button, open) {
        if (!open) {
            this._openHover.delete(button);
            if (this._cursorChangedId && !this._openHover.size) {
                this._cursorTracker.disconnect(this._cursorChangedId);
                this._cursorChangedId = 0;
            }
            return false;
        }

        const hovered = pointerOverButton(button);
        this._openHover.set(button, hovered);
        if (!this._cursorChangedId) {
            this._cursorChangedId = this._cursorTracker.connect('position-invalidated',
                () => this._syncOpenHover());
        }
        return hovered;
    }

    forget(button) {
        this.watchOpenHover(button, false);
        if (this._pressed === button) {
            this._pressed = null;
            this._stopReleaseWatch();
        }
    }

    destroy() {
        global.stage.disconnectObject(this);
        if (this._cursorChangedId)
            this._cursorTracker.disconnect(this._cursorChangedId);
        this._cursorChangedId = 0;
        this._openHover.clear();
        this._pressed = null;
        this._stopReleaseWatch();
    }

    _syncOpenHover() {
        for (const [button, wasHovered] of this._openHover) {
            if (wasHovered !== pointerOverButton(button))
                this._changed(button);
        }
    }

    _watchRelease() {
        if (this._releaseFilterId)
            return;

        // For every stage, as trayOverflowController.js explains.
        this._releaseFilterId = Clutter.event_add_filter(null, event => {
            if (event.type() === Clutter.EventType.BUTTON_RELEASE &&
                event.get_button() === Clutter.BUTTON_PRIMARY) {
                this._stopReleaseWatch();
                this._setPressed(null);
            }
            return Clutter.EVENT_PROPAGATE;
        });
    }

    _stopReleaseWatch() {
        if (!this._releaseFilterId)
            return;

        Clutter.event_remove_filter(this._releaseFilterId);
        this._releaseFilterId = 0;
    }

    _setPressed(button) {
        const previous = this._pressed;
        if (previous === button)
            return;

        this._pressed = button;
        if (previous)
            this._changed(previous);
        if (button)
            this._changed(button);
    }
}
