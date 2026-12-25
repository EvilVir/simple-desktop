// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import St from 'gi://St';

import {GeneratedStylesheet} from '../shared/generatedStylesheet.js';
import {connectChangesOnce} from '../shared/settingsUtils.js';
import {HIGHLIGHT_FADE_DURATION} from '../shared/highlightFadeDuration.js';
import {DEFAULT_ICON_SIZE, OTHER_BUTTON_ICON_SIZE_KEY, iconSizeKeys} from '../shared/styleIconSize.js';
import {TrayIconSizer, iconsOf, isAppIndicatorIcon, isLegacyTrayIcon} from '../overflow/trayIconSizer.js';

const STATUS_ICON_CLASS = 'system-status-icon';
const SHOW_DESKTOP_CLASS = 'simple-taskbar-show-desktop';
const STATES = ['normal', 'hover', 'pressed', 'active'];

// The icons of a button that a state scales: its status icons (an
// AppIndicator icon is one; the icons inside a status icon go with it) and
// the embedded window of a legacy tray icon.
function scaledIcons(button) {
    const icons = [];
    const walk = actor => {
        if (actor instanceof St.Widget && actor.has_style_class_name(STATUS_ICON_CLASS)) {
            icons.push(actor);
            return;
        }
        actor.get_children().forEach(walk);
    };
    walk(button);
    if (isLegacyTrayIcon(button) && !icons.includes(button._icon))
        icons.push(button._icon);
    return icons;
}

// An icon that sizes itself, so the stylesheet does not reach it.
function sizesItself(button) {
    return isLegacyTrayIcon(button) || iconsOf(button).some(isAppIndicatorIcon);
}

// Sizes the icons of the other buttons of a panel by the state of each
// button (styleIconSize.js). The Normal size is the size the icons are laid
// out at: a stylesheet for the status icons and a TrayIconSizer for the icons
// that size themselves (AppIndicator and legacy tray icons). Another state
// scales each icon around its centre from there, easing like the
// highlights (instantly while GNOME animations are off), so the button keeps
// its size and neither the bar nor the neighbours move: the icon grows over
// its button as Magnify grows an application icon. While every state has
// the default size nothing is touched.
export class PanelIconSizeController {
    // shapeState gives the state a button takes its size from
    // (panelButtonStateStyle.js:panelButtonShapeState).
    constructor(settings, boxes, shapeState) {
        this._settings = settings;
        this._shapeState = shapeState;
        this._boxes = boxes;
        this._stylesheet = new GeneratedStylesheet('panel-button-icon-size.css');
        // The size of each state while any differs from the default.
        this._sizes = null;
        this._buttons = new Set();
        // Each icon scaled, with its button, its pivot of before and the
        // scale it eases to.
        this._icons = new Map();
        this._sizers = new Map();
    }

    enable() {
        connectChangesOnce(this._settings, iconSizeKeys(), () => this.sync(), this);
        for (const box of this._boxes) {
            box.connectObject(
                'child-added', (_box, actor) => {
                    if (this._sizes)
                        this._trackSubtree(actor);
                },
                'child-removed', (_box, actor) => this._releaseSubtree(actor),
                this);
        }
        this.sync();
    }

    destroy() {
        this._settings.disconnectObject(this);
        for (const box of this._boxes)
            box.disconnectObject(this);
        this._releaseAll();
        this._stylesheet.unload();
        this._shapeState = null;
        this._settings = null;
        this._boxes = null;
    }

    sync() {
        const sizes = this._readSizes();
        this._stylesheet.update(sizes.normal === DEFAULT_ICON_SIZE ? ''
            : `#panel .panel-button .${STATUS_ICON_CLASS} { icon-size: ${sizes.normal}px !important; }\n`);
        if (STATES.every(state => sizes[state] === DEFAULT_ICON_SIZE)) {
            this._releaseAll();
            this._sizes = null;
            return;
        }
        this._sizes = sizes;
        for (const box of this._boxes)
            this._trackSubtree(box);
    }

    // A state without a style takes the Normal size, and Normal without one
    // the default.
    _readSizes() {
        const keys = iconSizeKeys();
        const normal = this._settings.get_int(OTHER_BUTTON_ICON_SIZE_KEY) || DEFAULT_ICON_SIZE;
        const sizes = {normal};
        for (const state of STATES.slice(1))
            sizes[state] = this._settings.get_int(keys.find(key => key.endsWith(`-${state}`))) || normal;
        return sizes;
    }

    _trackSubtree(actor) {
        if (actor instanceof St.Widget && actor.has_style_class_name('panel-button')) {
            if (!actor.has_style_class_name(SHOW_DESKTOP_CLASS))
                this._trackButton(actor);
            return;
        }
        for (const child of actor.get_children())
            this._trackSubtree(child);
    }

    _trackButton(button) {
        if (!this._buttons.has(button)) {
            this._buttons.add(button);
            button.connectObject(
                'notify::pseudo-class', () => this._syncButton(button),
                'destroy', () => this._forgetButton(button),
                this);
            if (button instanceof St.Button)
                button.connectObject('notify::pressed', () => this._syncButton(button), this);
        }
        this._syncSizer(button);
        this._syncButton(button);
    }

    // The icons that size themselves take the Normal size from a sizer,
    // which gives them their own size back.
    _syncSizer(button) {
        const size = this._sizes.normal;
        let sizer = this._sizers.get(button);
        if (size !== DEFAULT_ICON_SIZE && (sizer || sizesItself(button))) {
            if (!sizer) {
                sizer = new TrayIconSizer(button);
                this._sizers.set(button, sizer);
            }
            sizer.setSize(size);
        } else if (sizer) {
            sizer.destroy();
            this._sizers.delete(button);
        }
    }

    // A press of the button started or ended.
    pressChanged(button) {
        if (this._buttons.has(button))
            this._syncButton(button);
    }

    _syncButton(button) {
        const scale = this._sizes[this._shapeState(button)] / this._sizes.normal;
        for (const icon of scaledIcons(button))
            this._scaleIcon(button, icon, scale);
    }

    _scaleIcon(button, icon, scale) {
        let entry = this._icons.get(icon);
        if (!entry) {
            if (scale === 1)
                return;
            entry = {button, pivot: icon.pivot_point, scale: 1};
            this._icons.set(icon, entry);
            icon.connectObject('destroy', () => this._icons.delete(icon), this);
            icon.set_pivot_point(0.5, 0.5);
        }
        if (entry.scale === scale)
            return;
        entry.scale = scale;
        icon.ease({
            scale_x: scale,
            scale_y: scale,
            duration: HIGHLIGHT_FADE_DURATION,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
        });
    }

    _releaseIcon(icon) {
        const {pivot} = this._icons.get(icon);
        this._icons.delete(icon);
        icon.disconnectObject(this);
        icon.remove_transition('scale-x');
        icon.remove_transition('scale-y');
        icon.set_scale(1, 1);
        icon.pivot_point = pivot;
    }

    // A destroyed button takes its icons and their handlers with it.
    _forgetButton(button) {
        this._buttons.delete(button);
        this._sizers.delete(button);
        for (const [icon, entry] of [...this._icons]) {
            if (entry.button === button)
                this._icons.delete(icon);
        }
    }

    _releaseButton(button) {
        this._buttons.delete(button);
        button.disconnectObject(this);
        this._sizers.get(button)?.destroy();
        this._sizers.delete(button);
        for (const [icon, entry] of [...this._icons]) {
            if (entry.button === button)
                this._releaseIcon(icon);
        }
    }

    _releaseSubtree(actor) {
        for (const button of [...this._buttons]) {
            if (actor.contains(button))
                this._releaseButton(button);
        }
    }

    _releaseAll() {
        for (const button of [...this._buttons])
            this._releaseButton(button);
    }
}
