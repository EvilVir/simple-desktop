// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {setStylePseudoClass} from '../shared/styleUtils.js';

const SLIDE_ANIMATION_TIME = 250;
const COLLAPSE_DELAY_SECONDS = 5;
const ARROW_OFFSET_X = -24;

const TraySlider = GObject.registerClass({
    Properties: {
        'reveal': GObject.ParamSpec.double(
            'reveal', null, null,
            GObject.ParamFlags.READWRITE,
            0, 1, 0
        ),
    },
}, class TraySlider extends St.Widget {
    constructor(row) {
        super({
            style_class: 'simple-taskbar-xp-tray-drawer',
            clip_to_allocation: true,
            reactive: true,
            track_hover: true,
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._reveal = 0;
        this._row = row;
        this.add_child(row);
    }

    get reveal() {
        return this._reveal;
    }

    set reveal(reveal) {
        if (this._reveal === reveal)
            return;

        this._reveal = reveal;
        this.notify('reveal');
        this.queue_relayout();
    }

    vfunc_get_preferred_width(forHeight) {
        const [, rowWidth] = this._row.get_preferred_width(forHeight);
        const width = Math.round(rowWidth * this._reveal);
        return [width, width];
    }
});

export class WindowsXpTrayDrawer {
    constructor({button, isBusy}) {
        this._button = button;
        this._isBusy = isBusy;
        this._expanded = false;
        this._collapseId = 0;
        this.arrowSlot = new St.Widget({width: 0});
        this._arrow = new St.Widget({
            style_class: 'simple-taskbar-xp-tray-arrow',
            reactive: true,
            x: ARROW_OFFSET_X,
        });
        this._arrow.add_constraint(new Clutter.AlignConstraint({
            source: this.arrowSlot,
            align_axis: Clutter.AlignAxis.Y_AXIS,
            factor: 0.5,
        }));
        this.arrowSlot.add_child(this._arrow);
        this.row = new St.BoxLayout({
            style_class: 'simple-taskbar-xp-tray-row',
            visible: false,
        });
        this.actor = new TraySlider(this.row);
        for (const actor of [this._button, this.actor])
            actor.connectObject('notify::hover', () => this.restartCollapseTimeout(), this);
    }

    destroy() {
        if (this._collapseId) {
            GLib.Source.remove(this._collapseId);
            this._collapseId = 0;
        }
        this._button.disconnectObject(this);
        this.actor.disconnectObject(this);
        this.actor.remove_all_transitions();
        this.actor.destroy();
        this.actor = null;
        this.arrowSlot.destroy();
        this.arrowSlot = null;
        this._arrow = null;
        this.row = null;
        this._button = null;
        this._isBusy = null;
    }

    toggle() {
        this._setExpanded(!this._expanded);
    }

    collapse() {
        if (this._expanded)
            this._setExpanded(false);
    }

    _setExpanded(expanded) {
        this._expanded = expanded;
        setStylePseudoClass(this._arrow, 'checked', expanded);
        this.row.show();
        this.actor.ease_property('reveal', expanded ? 1 : 0, {
            duration: SLIDE_ANIMATION_TIME,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            onStopped: () => {
                if (this._expanded !== expanded)
                    return;

                this.actor.reveal = expanded ? 1 : 0;
                this.row.visible = expanded;
            },
        });
        this.restartCollapseTimeout();
    }

    restartCollapseTimeout() {
        if (this._collapseId) {
            GLib.Source.remove(this._collapseId);
            this._collapseId = 0;
        }
        if (!this._expanded || this._button.hover || this.actor.hover)
            return;

        this._collapseId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, COLLAPSE_DELAY_SECONDS, () => {
            if (this._isBusy())
                return GLib.SOURCE_CONTINUE;

            this._collapseId = 0;
            this.collapse();
            return GLib.SOURCE_REMOVE;
        });
    }
}
