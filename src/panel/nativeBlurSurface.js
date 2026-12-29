// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Shell from 'gi://Shell';
import St from 'gi://St';

import * as Background from 'resource:///org/gnome/shell/ui/background.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {BeforeRedraw} from './panelLayoutUpdater.js';
import {NativeBlurClipEffect} from './nativeBlurClipEffect.js';
import {NativeBlurMaskEffect} from './nativeBlurMaskEffect.js';
import {NativeBlurDamageEffect} from './nativeBlurDamageEffect.js';
import {NativeBlurFadeEffect} from './nativeBlurFadeEffect.js';

const MIRRORED_PROPERTIES = ['visible', 'opacity', 'translation-x', 'translation-y'];
const CORNERS = Object.freeze({
    topLeft: St.Corner.TOPLEFT,
    topRight: St.Corner.TOPRIGHT,
    bottomRight: St.Corner.BOTTOMRIGHT,
    bottomLeft: St.Corner.BOTTOMLEFT,
});
// A target that moves or resizes by less than this many logical pixels keeps
// the blur where it is until the changes have stopped for a moment.
const GEOMETRY_THRESHOLD = 2;
const GEOMETRY_SETTLE_TIME = 100;
const FADE_ACTOR_CLASS = 'simple-taskbar-blur-fade';

function createBlurEffect(mode) {
    return new Shell.BlurEffect({mode, brightness: 1});
}

// Shell draws a background blur at full strength whatever the opacity it is
// painted with, so it would stay behind while a popup fades out around it.
// The background blurs in and next to an actor marked here thin out with the
// opacity of that actor instead. The mark is a style class that no style
// rule uses, so the actor carries no field of ours.
export function fadeBlursWith(actor) {
    actor.add_style_class_name(FADE_ACTOR_CLASS);
}

function setBlurRadius(effect, radius) {
    if ('radius' in effect)
        effect.radius = radius;
    else
        effect.sigma = radius / 2;
}

export class NativeBlurSurface {
    constructor({target, getMonitorIndex}) {
        this._target = target;
        this._getMonitorIndex = getMonitorIndex;
        this._parent = null;
        this._bindings = null;
        this._mode = null;
        this._radius = 0;
        this._opacity = 1;
        this._syncBeforeRedraw = new BeforeRedraw(() => this._sync());
        this._contentMode = null;
        this._monitor = null;
        this._content = null;
        this._wallpaper = null;
        this._blurEffect = null;
        this._backdropFade = null;
        this._clipEffect = null;
        this._damageEffect = null;
        this._backgroundManager = null;
        this._cornerRadii = {topLeft: 0, topRight: 0, bottomRight: 0, bottomLeft: 0};
        this._appliedGeometry = null;
        this._settleId = 0;
        this._geometryBeforeRedraw = new BeforeRedraw(() => this._syncGeometry());
        this._fadeActor = null;
        this._parked = false;
        this._targetDestroyed = false;
        this.actor = null;
    }

    enable() {
        const {parent, sibling} = this._attachment();
        this._parent = parent;
        this.actor = new Clutter.Actor({width: 0, height: 0});
        this._parent.insert_child_below(this.actor, sibling);
        const mirrorSource = this._mirrorSource();
        this._bindings = this._mirroredProperties().map(property =>
            mirrorSource.bind_property(property, this.actor, property, GObject.BindingFlags.SYNC_CREATE));
        this._target.connectObject(
            'notify::allocation', () => this._queueGeometry(),
            'notify::mapped', () => this._queueSync(),
            'style-changed', () => this._syncCornerRadius(),
            'destroy', () => this._onTargetDestroyed(),
            this
        );
        this._parent.connectObject('notify::allocation', () => this._queueGeometry(), this);
        this.actor.connectObject('notify::allocation', () => this._queueGeometry(), this);
        Main.layoutManager.connectObject('monitors-changed', () => {
            this._destroyContent();
            this._queueSync();
        }, this);
        this._fadeActor = this._findFadeActor();
        this._fadeActor?.connectObject('notify::opacity', () => this._syncRadius(), this);
    }

    _findFadeActor() {
        for (let actor = this._mirrorSource(); actor; actor = actor.get_parent()) {
            if (actor.has_style_class_name?.(FADE_ACTOR_CLASS))
                return actor;
        }
        return null;
    }

    _attachment() {
        return {parent: this._target.get_parent(), sibling: this._target};
    }

    _mirroredProperties() {
        return MIRRORED_PROPERTIES;
    }

    _mirrorSource() {
        return this._target;
    }

    // A parked surface keeps its actor, content and connections for when it
    // shows again, but is out of the stage: it paints nothing, holds no
    // partial redraw repairs and follows no changes of its target.
    park() {
        if (this._parked)
            return;

        this._parked = true;
        this._clearSettle();
        this._removeLaters();
        this._removeClipEffect();
        this.actor.get_parent()?.remove_child(this.actor);
        this._parent.disconnectObject(this);
        this._parent = null;
    }

    // Puts a parked surface back where a new one would go; update() then
    // syncs it as it does a new one.
    unpark() {
        if (!this._parked)
            return;

        this._parked = false;
        const {parent, sibling} = this._attachment();
        this._parent = parent;
        parent.connectObject('notify::allocation', () => this._queueGeometry(), this);
        parent.insert_child_below(this.actor, sibling);
        this._appliedGeometry = null;
        this._blurEffect?.queue_repaint();
    }

    // opacity is how much the Transparency of the background leaves of the
    // blur, from 0 to 1.
    update({mode, radius, opacity = 1}) {
        this._mode = mode;
        this._radius = radius;
        this._opacity = opacity;
        this._sync();
        this._syncGeometry(true);
    }

    _removeLaters() {
        this._geometryBeforeRedraw.cancel();
        this._syncBeforeRedraw.cancel();
    }

    destroy({actorsDestroyed = false} = {}) {
        this._clearSettle();
        this._removeLaters();
        Main.layoutManager.disconnectObject(this);
        this._fadeActor?.disconnectObject(this);
        this._fadeActor = null;
        this._target.disconnectObject(this);
        this._parent?.disconnectObject(this);
        this.actor.disconnectObject(this);
        for (const binding of this._bindings)
            binding.unbind();
        this._bindings = null;
        // A parked actor is out of the stage, so nothing destroys it along.
        if (!actorsDestroyed || this._parked) {
            this._destroyContent();
            this.actor.destroy();
        }
        this.actor = null;
        this._parent = null;
        this._target = null;
        this._getMonitorIndex = null;
    }

    // Shell shutdown destroys the target from C while the extension stays
    // enabled, and its last main loop still runs the queued laters, which
    // then reached the disposed target. The surface stops following it.
    _onTargetDestroyed() {
        this._targetDestroyed = true;
        this._clearSettle();
        this._removeLaters();
    }

    _queueSync() {
        if (this._parked || this._targetDestroyed)
            return;

        this._syncBeforeRedraw.queue();
    }

    _sync() {
        const monitor = Main.layoutManager.monitors[this._getMonitorIndex()];
        const mode = this._target.mapped && monitor ? this._mode : null;
        if (mode !== this._contentMode || monitor !== this._monitor) {
            this._destroyContent();
            this._monitor = monitor;
            this._contentMode = mode;
            if (mode === 'dynamic')
                this._createBackdrop();
            else if (mode)
                this._createWallpaper();
        }
        if (!this._content)
            return;

        this._syncRadius();
        this._syncOpacity();
        this._syncCornerRadius();
    }

    _syncRadius() {
        if (!this._blurEffect)
            return;

        const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        // A blur hides the detail behind it until its radius is small, so the
        // radius follows the square of the opacity to fade with the rest.
        const fade = this._fadeActor && this._contentMode === 'dynamic'
            ? (this._fadeActor.opacity / 255) ** 2
            : 1;
        setBlurRadius(this._blurEffect, Math.round(this._radius * scale * fade));
    }

    // The static blur is painted with the opacity of its content, the dynamic
    // one needs an effect around it.
    _syncOpacity() {
        if (this._contentMode !== 'dynamic') {
            this._content.opacity = Math.round(this._opacity * 255);
            return;
        }
        if (this._opacity >= 1) {
            if (this._backdropFade)
                this._content.remove_effect(this._backdropFade);
            this._backdropFade = null;
            return;
        }
        if (!this._backdropFade) {
            this._backdropFade = new NativeBlurFadeEffect();
            // Clutter paints the effects from the first one inwards.
            this._content.remove_effect(this._blurEffect);
            this._content.add_effect(this._backdropFade);
            this._content.add_effect(this._blurEffect);
        }
        this._backdropFade.setOpacity(this._opacity);
    }

    // The static blur is masked offscreen, where the mask is cached with the
    // blur. The dynamic blur has to stay on the stage, so its corners are cut
    // with clips and its effect also watches for partial redraws.
    _syncCornerRadius() {
        if (!this._content || this._parked)
            return;

        const dynamic = this._contentMode === 'dynamic';
        const node = this._target.get_theme_node();
        for (const [name, corner] of Object.entries(CORNERS))
            this._cornerRadii[name] = node.get_border_radius(corner);
        if (!dynamic && Object.values(this._cornerRadii).every(radius => !radius)) {
            this._removeClipEffect();
        } else if (!this._clipEffect) {
            this._clipEffect = dynamic
                ? new NativeBlurClipEffect(() => this._monitor)
                : new NativeBlurMaskEffect();
            this.actor.add_effect(this._clipEffect);
            if (dynamic) {
                this._damageEffect = new NativeBlurDamageEffect(
                    () => this._clipEffect.redrawForSurfaceDamage());
                this._target.add_effect(this._damageEffect);
            }
        }
        this._syncGeometry(true);
    }

    _removeClipEffect() {
        if (!this._clipEffect)
            return;

        if (this._damageEffect) {
            if (!this._targetDestroyed)
                this._target.remove_effect(this._damageEffect);
            this._damageEffect = null;
        }
        this.actor.remove_effect(this._clipEffect);
        this._clipEffect = null;
    }

    _createBackdrop() {
        this._content = new Clutter.Actor();
        this._blurEffect = createBlurEffect(Shell.BlurMode.BACKGROUND);
        this._content.add_effect(this._blurEffect);
        this.actor.add_child(this._content);
    }

    // The effect keeps the blurred part of the wallpaper below the surface
    // and blurs it again only when the wallpaper or that part changes.
    _createWallpaper() {
        this._content = new Clutter.Actor();
        this._wallpaper = new Clutter.Actor({
            width: this._monitor.width,
            height: this._monitor.height,
        });
        this._wallpaper.connectObject('child-added', (actor, child) => {
            actor.set_child_below_sibling(child, null);
        }, this);
        this._content.add_child(this._wallpaper);
        this._blurEffect = createBlurEffect(Shell.BlurMode.ACTOR);
        this._content.add_effect(this._blurEffect);
        this._backgroundManager = new Background.BackgroundManager({
            container: this._wallpaper,
            monitorIndex: this._monitor.index,
            controlPosition: false,
        });
        this.actor.add_child(this._content);
    }

    _destroyContent() {
        if (this._backgroundManager) {
            this._backgroundManager.destroy();
            this._backgroundManager = null;
        }
        this._removeClipEffect();
        this._clearSettle();
        this._appliedGeometry = null;
        if (this._content) {
            this._content.destroy();
            this._content = null;
        }
        this._wallpaper = null;
        this._blurEffect = null;
        this._backdropFade = null;
        this._contentMode = null;
        this._monitor = null;
    }

    _targetRect() {
        const box = this._target.get_allocation_box();
        return {x: box.x1, y: box.y1, width: box.get_width(), height: box.get_height(), scale: 1};
    }

    _watchGeometry(actor, includeAllocation = false) {
        const queue = () => this._queueGeometry();
        if (includeAllocation)
            actor.connectObject('notify::allocation', queue, this);
        actor.connectObject(
            'notify::scale-x', queue,
            'notify::scale-y', queue,
            'notify::translation-x', queue,
            'notify::translation-y', queue,
            'notify::pivot-point', queue,
            'notify::position', queue,
            this
        );
    }

    // Resizing the content while Clutter allocates leaves the actors around it
    // waiting for an allocation, which they are then asked to update their
    // stage views in, so the change is applied just before the next redraw.
    _queueGeometry() {
        if (this._parked || this._targetDestroyed)
            return;

        this._geometryBeforeRedraw.queue();
    }

    _clearSettle() {
        if (!this._settleId)
            return;

        GLib.source_remove(this._settleId);
        this._settleId = 0;
    }

    // A change below the threshold is only applied by the update that follows
    // it, so a target that jitters never leaves the blur more than the
    // threshold away and one that stops is matched exactly.
    _syncGeometry(exact = false) {
        if (!this._content || this._parked)
            return;

        const rect = this._targetRect();
        const origin = this.actor.get_allocation_box();
        const x = rect.x - origin.x1;
        const y = rect.y - origin.y1;
        const {width, height} = rect;
        let stageX = 0;
        let stageY = 0;
        if (this._wallpaper) {
            const [originX, originY] = this.actor.get_transformed_position();
            stageX = Math.round(originX + x);
            stageY = Math.round(originY + y);
        }
        const applied = this._appliedGeometry;
        if (!exact && applied &&
            [x - applied.x, y - applied.y, width - applied.width, height - applied.height,
                stageX - applied.stageX, stageY - applied.stageY]
                .every(delta => Math.abs(delta) < GEOMETRY_THRESHOLD)) {
            if (!this._settleId) {
                this._settleId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, GEOMETRY_SETTLE_TIME, () => {
                    this._settleId = 0;
                    this._syncGeometry(true);
                    return GLib.SOURCE_REMOVE;
                });
            }
            return;
        }

        this._clearSettle();
        this._appliedGeometry = {x, y, width, height, stageX, stageY};
        this.actor.set_clip(x, y, width, height);
        if (this._clipEffect) {
            const radii = this._cornerRadii;
            this._clipEffect.setShape({
                x, y, width, height,
                topLeft: radii.topLeft * rect.scale,
                topRight: radii.topRight * rect.scale,
                bottomRight: radii.bottomRight * rect.scale,
                bottomLeft: radii.bottomLeft * rect.scale,
            });
        }
        // The background blur reaches past the shape so its edges are blurred
        // as evenly as its middle; the clip keeps the painting on the shape.
        const margin = this._wallpaper ? 0 : Math.ceil(this._radius * St.ThemeContext.get_for_stage(global.stage).scale_factor * 1.5);
        const content = this._onMonitor({
            x: x - margin,
            y: y - margin,
            width: width + 2 * margin,
            height: height + 2 * margin,
        });
        this._content.set_position(content.x, content.y);
        this._content.set_size(content.width, content.height);
        if (!this._wallpaper || !Number.isFinite(stageX) || !Number.isFinite(stageY))
            return;

        this._wallpaper.set_position(
            this._monitor.x - stageX + this._offMonitorOffset(stageX, width, 'x', 'width'),
            this._monitor.y - stageY + this._offMonitorOffset(stageY, height, 'y', 'height')
        );
    }

    // A background blur copies the screen below its content, and a copy that
    // reaches past the monitor, like the margin of a panel at a screen edge,
    // is undefined and leaves part of the surface unblurred. The content stays
    // on the monitor.
    _onMonitor(rect) {
        if (this._wallpaper || !this._monitor)
            return rect;

        const [originX, originY] = this.actor.get_transformed_position();
        if (!Number.isFinite(originX) || !Number.isFinite(originY))
            return rect;

        const monitor = this._monitor;
        const left = Math.max(rect.x, monitor.x - originX);
        const top = Math.max(rect.y, monitor.y - originY);
        const right = Math.min(rect.x + rect.width, monitor.x + monitor.width - originX);
        const bottom = Math.min(rect.y + rect.height, monitor.y + monitor.height - originY);
        if (right <= left || bottom <= top)
            return rect;

        return {x: left, y: top, width: right - left, height: bottom - top};
    }

    // A surface sliding off its monitor keeps the wallpaper it shows on the
    // monitor instead of running out of it.
    _offMonitorOffset(position, size, origin, extent) {
        const start = this._monitor[origin];
        const end = Math.max(start, start + this._monitor[extent] - size);
        return position - Math.max(start, Math.min(position, end));
    }
}
