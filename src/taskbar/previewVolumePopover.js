// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Config from 'resource:///org/gnome/shell/misc/config.js';
import {BoxPointer, PopupAnimation} from 'resource:///org/gnome/shell/ui/boxpointer.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Slider} from 'resource:///org/gnome/shell/ui/slider.js';

import {paintSurfaceCss, syncSurfaceGradient} from '../shared/gradientPaint.js';
import {extentsRect} from '../popupMenuUtils.js';

const SHELL_VERSION = parseInt(Config.PACKAGE_VERSION);
const LEAVE_DELAY = 220;

const VerticalVolumeSlider = GObject.registerClass(
class VerticalVolumeSlider extends Slider {
    _moveHandle(x, y) {
        if (SHELL_VERSION >= 50) {
            super._moveHandle(x, y);
            return;
        }

        // Older Shell sliders pass stage coordinates and assume a horizontal allocation.
        const [success, localX] = this.transform_stage_point(x, y);
        if (!success)
            return;

        const span = this._barLevelWidth - 2 * this._handleRadius;
        this.value = Math.min(1, Math.max(0, (localX - this._handleRadius) / span));
    }
});

const VerticalSliderBox = GObject.registerClass(
class VerticalSliderBox extends St.Widget {
    vfunc_allocate(box) {
        this.set_allocation(box);
        const content = this.get_theme_node().get_content_box(box);
        const [width, height] = content.get_size();
        const x = content.x1 + (width - height) / 2;
        const y = content.y1 + (height - width) / 2;
        this.get_first_child().allocate(new Clutter.ActorBox({
            x1: x,
            y1: y,
            x2: x + height,
            y2: y + width,
        }));
    }
});

export const PreviewVolumePopover = GObject.registerClass(
class PreviewVolumePopover extends BoxPointer {
    constructor(button, onClosed, getTrackSurface) {
        super(St.Side.BOTTOM);
        this.add_style_class_name('popup-menu');
        this.add_style_class_name('popup-menu-boxpointer');
        this.add_style_class_name('simple-taskbar-preview-media-volume-popover');
        this.reactive = true;
        this.track_hover = true;
        this.hide();

        this._button = button;
        this._onClosed = onClosed;
        this._getTrackSurface = getTrackSurface;
        this._closeId = 0;
        this._openedFromKeyboard = false;
        this._dragging = false;
        this.slider = new VerticalVolumeSlider(0);
        this.slider.add_style_class_name('simple-taskbar-preview-media-volume-slider');
        this.slider.accessible_name = _('Volume');
        this.slider.set_text_direction(Clutter.TextDirection.LTR);
        this.slider.set_pivot_point(0.5, 0.5);
        this.slider.rotation_angle_z = -90;

        this._track = new VerticalSliderBox({
            style_class: 'simple-taskbar-preview-media-volume-track',
        });
        this._track.add_child(this.slider);
        this.bin.set_child(this._track);

        button.connectObject('notify::hover', () => this._syncHover(), this);
        this.connect('notify::hover', () => this._syncHover());
        // Nothing under the bubble, such as a preview card, may receive its clicks.
        for (const signal of ['button-press-event', 'button-release-event', 'touch-event'])
            this.connect(signal, () => Clutter.EVENT_STOP);
        this.slider.connectObject(
            'drag-begin', () => (this._dragging = true),
            // A drag released outside leaves the bubble open for another try.
            'drag-end', () => (this._dragging = false),
            this
        );
        this.slider.connect('key-press-event', (_slider, event) => {
            const key = event.get_key_symbol();
            if (key !== Clutter.KEY_Up && key !== Clutter.KEY_Down)
                return Clutter.EVENT_PROPAGATE;

            this.slider.value = Math.min(1, Math.max(0,
                this.slider.value + (key === Clutter.KEY_Up ? 0.1 : -0.1)
            ));
            return Clutter.EVENT_STOP;
        });
        this.connect('destroy', () => {
            this._clearCloseTimeout();
            this.slider.disconnectObject(this);
            global.stage.disconnectObject(this);
            this._button.disconnectObject(this);
            this._button = null;
            this._track = null;
            this._onClosed = null;
            this._getTrackSurface = null;
        });
    }

    showAtButton(fromKeyboard) {
        if (!this.get_parent())
            Main.uiGroup.add_child(this);

        this.syncTheme();
        this.setPosition(this._button, 0.5);
        this.raise();
        super.open(PopupAnimation.NONE);
        this._button.add_style_pseudo_class('checked');
        global.stage.connectObject(
            'captured-event', (_stage, event) => this._capturedEvent(event),
            // A click on a window reaches only the window, which takes the focus.
            'notify::key-focus', () => {
                if (!global.stage.get_key_focus() && !this._shouldStayOpen())
                    this.dismiss();
            },
            this
        );
        this._openedFromKeyboard = fromKeyboard;
        this.slider.grab_key_focus();
    }

    // The bubble has the theme of its preview, and the background of the
    // preview box while a popup style draws that.
    syncTheme() {
        let preview = this._button.get_parent();
        while (preview && !preview.has_style_class_name?.('simple-taskbar-preview-menu'))
            preview = preview.get_parent();
        const light = preview?.has_style_class_name('simple-taskbar-preview-light');
        this.remove_style_class_name(light ? 'simple-taskbar-preview-dark' : 'simple-taskbar-preview-light');
        this.add_style_class_name(light ? 'simple-taskbar-preview-light' : 'simple-taskbar-preview-dark');
        const surface = this._getTrackSurface?.();
        if (!surface)
            syncSurfaceGradient(this._track, null);
        this._track.set_style(surface ? paintSurfaceCss(this._track, surface) : null);
    }

    dismiss(restoreFocus = false) {
        this._clearCloseTimeout();
        if (!this.visible)
            return;

        global.stage.disconnectObject(this);
        const focus = global.stage.get_key_focus();
        if (focus && this.contains(focus)) {
            if (restoreFocus && this._openedFromKeyboard)
                this._button.grab_key_focus();
            else
                global.stage.set_key_focus(null);
        }
        super.close(PopupAnimation.NONE);
        this._button.remove_style_pseudo_class('checked');
        this._onClosed();
    }

    raise() {
        this.get_parent()?.set_child_above_sibling(this, null);
    }

    _capturedEvent(event) {
        const type = event.type();
        if (type === Clutter.EventType.KEY_PRESS && event.get_key_symbol() === Clutter.KEY_Escape) {
            this.dismiss(true);
            return Clutter.EVENT_STOP;
        }
        if (type === Clutter.EventType.BUTTON_PRESS || type === Clutter.EventType.TOUCH_BEGIN) {
            const target = global.stage.get_event_actor(event);
            if (!target || (!this.contains(target) && !this._button.contains(target)))
                this.dismiss();
        }
        return Clutter.EVENT_PROPAGATE;
    }

    // A drag keeps its grab outside the bubble, where hover no longer counts.
    _shouldStayOpen() {
        if (this._dragging || this.hover || this._button.hover)
            return true;

        const [x, y] = global.get_pointer();
        return [this, this._button].some(actor => {
            const {x1, y1, x2, y2} = extentsRect(actor);
            return x >= x1 && x < x2 && y >= y1 && y < y2;
        });
    }

    _syncHover() {
        this._clearCloseTimeout();
        if (!this.visible || this._shouldStayOpen())
            return;

        this._closeId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, LEAVE_DELAY, () => {
            this._closeId = 0;
            if (this._shouldStayOpen())
                this._syncHover();
            else
                this.dismiss(true);
            return GLib.SOURCE_REMOVE;
        });
    }

    _clearCloseTimeout() {
        if (this._closeId)
            GLib.Source.remove(this._closeId);
        this._closeId = 0;
    }
});
