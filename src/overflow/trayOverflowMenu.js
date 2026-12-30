// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Shell from 'gi://Shell';

import * as BoxPointer from 'resource:///org/gnome/shell/ui/boxpointer.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {popupAnimates, popupAnimation} from '../popupMenuUtils.js';
import {panelPosition} from '../shared/panelPositionUtils.js';
import {animatePopupIn, animatePopupOut} from '../taskbar/popupAnimation.js';

const ANIMATION_KEY = 'tray-overflow-popup-animation';
const ANIMATION_DURATION_KEY = 'tray-overflow-popup-animation-duration';

// The menu of the tray arrow, which opens and closes with the animation of
// the settings, whoever opens or closes it. Default leaves both to GNOME.
export class TrayOverflowMenu extends PopupMenu.PopupMenu {
    constructor(settings, sourceActor, arrowAlignment, arrowSide) {
        super(sourceActor, arrowAlignment, arrowSide);
        this._settings = settings;
        // Whether the box animates out; the menu is closed by then.
        this._leaving = false;
        // The box gets its place and size after it opened, and again when
        // its icons change.
        this.actor.connect('notify::allocation', () => this._syncPivot());
        this.actor.connect('destroy', () => {
            this._leaving = false;
        });
    }

    open(params) {
        this._stopLeaving();
        const style = this._settings.get_string(ANIMATION_KEY);
        if (style === 'default')
            return super.open(params);

        const opened = super.open(popupAnimation(false));
        if (opened && popupAnimates(params)) {
            this._syncPivot();
            animatePopupIn(this.actor, this._animationOptions(style));
        }
        return opened;
    }

    close(params) {
        const animate = popupAnimates(params);
        if (this._leaving) {
            // GNOME closes the menu again when its arrow leaves the screen.
            if (!animate)
                this._finishLeaving();
            return false;
        }

        const style = this._settings.get_string(ANIMATION_KEY);
        if (style === 'default')
            return super.close(params);
        if (!animate || !this.isOpen || !this.actor.visible)
            return super.close(popupAnimation(false));

        if (this._activeMenuItem)
            this._activeMenuItem.active = false;
        // The box takes no input while it animates out, as it does while
        // GNOME closes it.
        Shell.util_set_hidden_from_pick(this.actor, true);
        this._leaving = true;
        this._syncPivot();
        animatePopupOut(this.actor, this._animationOptions(style), () => this._finishLeaving());
        return PopupMenu.PopupMenuBase.prototype.close.call(this, params);
    }

    // Ends the opening animation at once: what is measured on the icons needs
    // the box at rest.
    settle() {
        if (!this.isOpen || this._settings.get_string(ANIMATION_KEY) === 'default')
            return;

        this.actor.remove_all_transitions();
        this.actor.set({opacity: 255, scale_x: 1, scale_y: 1, translation_x: 0, translation_y: 0});
    }

    destroy() {
        this._stopLeaving();
        super.destroy();
    }

    _animationOptions(style) {
        return {
            style,
            duration: this._settings.get_int(ANIMATION_DURATION_KEY),
            position: panelPosition(this._settings),
        };
    }

    // The end of the animation: GNOME's close without one hides the box and
    // puts it back to rest.
    _finishLeaving() {
        if (!this._leaving)
            return;

        this._stopLeaving();
        this.actor.close(BoxPointer.PopupAnimation.NONE, () => this.emit('menu-closed'));
    }

    _stopLeaving() {
        if (!this._leaving)
            return;

        this._leaving = false;
        this.actor.remove_all_transitions();
        Shell.util_set_hidden_from_pick(this.actor, false);
    }

    // The box grows out of the arrow, which is off its middle near a corner
    // of the screen.
    _syncPivot() {
        const source = this.actor._sourceActor;
        if (this._settings.get_string(ANIMATION_KEY) === 'default' || !source?.get_stage())
            return;

        const box = this.actor.get_allocation_box();
        const [width, height] = box.get_size();
        if (!(width > 0 && height > 0))
            return;

        const [x, y] = source.get_transformed_position();
        const [sourceWidth, sourceHeight] = source.get_transformed_size();
        const position = panelPosition(this._settings);
        const across = Math.clamp((x + sourceWidth / 2 - box.x1) / width, 0, 1);
        const along = Math.clamp((y + sourceHeight / 2 - box.y1) / height, 0, 1);
        this.actor.set_pivot_point(
            {left: 0, right: 1}[position] ?? across,
            {top: 0, bottom: 1}[position] ?? along
        );
    }
}
