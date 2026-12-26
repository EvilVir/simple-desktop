// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Graphene from 'gi://Graphene';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {holdShapeRedraws, holdShapeRedrawsForDamage} from '../panel/nativeBlurClipEffect.js';
import {NativeBlurDamageEffect} from '../panel/nativeBlurDamageEffect.js';
import {
    registerHighlightClone,
    unregisterHighlightClone,
} from '../panel/highlightCloneRegistry.js';
import {
    APP_ICON_HOVER_ANIMATION,
} from '../shared/applicationAnimations.js';
import {followIconClickTarget} from './taskbarClickAnimation.js';
import {TaskbarCloneHighlight} from './taskbarCloneHighlight.js';
import {
    applySmoothedProperties,
    isHoverEasing,
    MAGNIFY_EPSILON,
} from './taskbarHoverAnimationUtils.js';

// Where the clones of a host and what they hold are drawn, and how opaque.
function cloneGeometry(host) {
    const values = [];
    const add = actor => {
        values.push(...actor.get_transformed_position(), ...actor.get_transformed_size(),
            actor.get_paint_opacity());
    };
    for (const child of host.get_children()) {
        add(child);
        child.get_children().forEach(add);
    }
    return values.join();
}

const HoverAnimationCloneHost = GObject.registerClass(
class HoverAnimationCloneHost extends Clutter.Actor {
    vfunc_pick(pickContext) {
        for (const child of this.get_children())
            child.pick(pickContext);
    }
});

export class TaskbarHoverAnimationCloneController {
    constructor({
        geometry,
        dragController,
        stackAbovePositionActor,
        getAnimationType,
        getMonitor,
        getVertical,
        isDragging,
        raiseOverlays,
        onCloneButtonPress,
        onCloneActivate,
        onCloneScroll,
        smoothing,
    }) {
        this._geometry = geometry;
        this._dragController = dragController;
        this._stackAbovePositionActor = stackAbovePositionActor;
        this._smoothing = smoothing;
        this._getAnimationType = getAnimationType;
        this._getMonitor = getMonitor;
        this._getVertical = getVertical;
        this._isDragging = isDragging;
        this._raiseOverlays = raiseOverlays;
        this._onCloneButtonPress = onCloneButtonPress;
        this._onCloneActivate = onCloneActivate;
        this._onCloneScroll = onCloneScroll;
        this._clones = new Map();
        // The item each reactive clone stands for, for the code that finds
        // the item under the pointer.
        this._cloneItems = new WeakMap();
        this._attention = new Set();
        this._attentionClones = new Map();
        this._hiddenSources = new Map();
        this._pendingCloneContainers = new Map();
        this._dragEndListener = () => this._releasePendingClones();
        this._dragController.addListener(this._dragEndListener);
        this._stretchActors = new Map();
        this._hoveredCloneItem = null;
        this._host = this._createHost();
        this._hostGeometry = null;
        this._popup = null;
        this._popupItem = null;
        this._lowHost = null;
        this._updateHostClip();
    }

    _createHost() {
        const host = new HoverAnimationCloneHost({
            name: 'simple-taskbar-hover-animation-clones',
            layout_manager: new Clutter.FixedLayout(),
            reactive: false,
        });
        // The clones change over the blur shapes without being a part of them,
        // so their damage is a reason to redraw the shapes in full. The host
        // also holds what a repair of the shapes redraws (the blur of a
        // clone's highlight, the surface effect copies), so in a frame of a
        // repair only a clone that moved, changed size or faded counts.
        let geometry = '';
        host.add_effect(new NativeBlurDamageEffect(() => {
            const next = cloneGeometry(host);
            const moved = next !== geometry;
            geometry = next;
            holdShapeRedrawsForDamage(moved);
        }));
        Main.uiGroup.add_child(host);
        this._clipHost(host);
        return host;
    }

    get host() {
        return this._host;
    }

    // A folder popup is drawn above every clone but the hover clone of its own
    // folder, which keeps the popup above its highlight. A clone drawn below
    // the popup lives in a second host under it. The attention clone of the
    // folder jumps over the popup, which would smear it through the blur.
    setPopup(popup, item) {
        this._clearPopup();
        this._popup = popup;
        this._popupItem = item;
        this._popup.connectObject('destroy', () => this._clearPopup(), this);
        this._lowHost = this._createHost();
        const entry = this._clones.get(item);
        if (entry) {
            for (const mirror of entry.mirrors)
                this._lowHost.add_child(this._detach(mirror.host));
            this._lowHost.add_child(this._detach(entry.cloneContainer));
        }
        this._stackPopup();
    }

    clearPopup() {
        this._clearPopup();
    }

    _clearPopup() {
        this._popup?.disconnectObject(this);
        this._popup = null;
        this._popupItem = null;
        const lowHost = this._lowHost;
        if (!lowHost)
            return;

        this._lowHost = null;
        // The hosts are gone already when the shell tears uiGroup down.
        if (this._host.get_parent()) {
            for (const container of lowHost.get_children())
                this._host.add_child(this._detach(container));
        }
        lowHost.destroy();
    }

    _detach(container) {
        container.get_parent()?.remove_child(container);
        return container;
    }

    _stackPopup() {
        if (this._popup?.get_parent() !== Main.uiGroup)
            return;

        Main.uiGroup.set_child_below_sibling(this._popup, this._host);
        Main.uiGroup.set_child_below_sibling(this._lowHost, this._popup);
    }

    hasClones() {
        return this._clones.size > 0;
    }

    hasAttentionClones() {
        return this._attentionClones.size > 0;
    }

    hasUnsettledStretches() {
        for (const entry of this._stretchActors.values()) {
            if (entry.actor[entry.property] !== entry.base)
                return true;
        }
        return false;
    }

    // Whether a copy or a stretched item still eases to its target.
    isEasing() {
        for (const entry of this._clones.values()) {
            if (isHoverEasing(entry.clone))
                return true;
        }
        for (const entry of this._stretchActors.values()) {
            if (isHoverEasing(entry.actor))
                return true;
        }
        return false;
    }

    isStretchSettled(item) {
        const entry = this._stretchActors.get(item);
        return !entry || entry.actor[entry.property] === entry.base;
    }

    get(item) {
        return this._clones.get(item);
    }

    getIconRect(item, includeHighlight = false) {
        const entry = this._clones.get(item);
        if (!entry || !this._hasTransforms(entry))
            return null;

        const icon = this._cloneActorRect(entry, item._taskbarIconContainer ?? entry.source);
        const highlights = includeHighlight ? [item._taskbarHighlight] : [];
        for (const highlight of highlights) {
            if (!highlight?.mapped)
                continue;

            const rect = this._cloneActorRect(entry, highlight);
            icon.x1 = Math.min(icon.x1, rect.x1);
            icon.y1 = Math.min(icon.y1, rect.y1);
            icon.x2 = Math.max(icon.x2, rect.x2);
            icon.y2 = Math.max(icon.y2, rect.y2);
        }
        return icon;
    }

    // A layout change takes the taskbar off the stage and puts it into
    // another box of the panel, while the clones of its items stay. Off the
    // stage mutter has no transform between two actors, and Shell crashes when
    // one is read. The layout of the taskbar in its new box syncs the clones.
    _hasTransforms(entry) {
        return Boolean(entry.source.get_stage());
    }

    // A clone paints its source scaled to its own size, the transformed size
    // of the source, which is smaller while the item animates in or out. Its
    // transform does not include that scale.
    _cloneActorRect(entry, actor) {
        const [width, height] = actor.get_size();
        const [sourceWidth, sourceHeight] = entry.source.get_size();
        const [cloneWidth, cloneHeight] = entry.clone.get_size();
        const scaleX = sourceWidth > 0 ? cloneWidth / sourceWidth : 1;
        const scaleY = sourceHeight > 0 ? cloneHeight / sourceHeight : 1;
        const corners = [[0, 0], [width, height]].map(([x, y]) => {
            let point = new Graphene.Point3D({x, y, z: 0});
            if (actor !== entry.source)
                point = actor.apply_relative_transform_to_point(entry.source, point);
            return entry.clone.apply_transform_to_point(new Graphene.Point3D({
                x: point.x * scaleX,
                y: point.y * scaleY,
                z: 0,
            }));
        });
        return {
            x1: Math.min(corners[0].x, corners[1].x),
            y1: Math.min(corners[0].y, corners[1].y),
            x2: Math.max(corners[0].x, corners[1].x),
            y2: Math.max(corners[0].y, corners[1].y),
        };
    }

    getVisualRect(item, includeHighlight) {
        const entry = this._clones.get(item);
        const icon = this.getIconRect(item, includeHighlight);
        if (!icon)
            return null;

        const [x, y] = item.get_transformed_position();
        const [width, height] = item.get_transformed_size();
        const clone = entry.clone.get_transformed_extents();
        if (this._getVertical()) {
            const shift = clone.get_y() + clone.get_height() / 2 - (y + height / 2);
            return {
                x1: Math.min(x, icon.x1),
                y1: y + shift,
                x2: Math.max(x + width, icon.x2),
                y2: y + height + shift,
            };
        }

        const shift = clone.get_x() + clone.get_width() / 2 - (x + width / 2);
        return {
            x1: x + shift,
            y1: Math.min(y, icon.y1),
            x2: x + width + shift,
            y2: Math.max(y + height, icon.y2),
        };
    }

    containsPoint(x, y, padding, isHighlighted) {
        const vertical = this._getVertical();
        const [along, across] = vertical ? [y, x] : [x, y];
        const spans = [];
        for (const [item, entry] of this._clones) {
            const icon = this.getIconRect(item, isHighlighted(item));
            if (!icon)
                continue;

            const slot = entry.clone.get_transformed_extents();
            spans.push(vertical
                ? {start: slot.get_y(), end: slot.get_y() + slot.get_height(), low: icon.x1, high: icon.x2}
                : {start: slot.get_x(), end: slot.get_x() + slot.get_width(), low: icon.y1, high: icon.y2});
        }
        spans.sort((left, right) => left.start - right.start);

        const inside = (start, end, low, high) =>
            along >= start - padding && along < end + padding &&
            across >= low - padding && across < high + padding;
        for (let index = 0; index < spans.length; index++) {
            const span = spans[index];
            if (inside(span.start, span.end, span.low, span.high))
                return true;

            const next = spans[index + 1];
            if (!next ||
                next.start - span.end > Math.min(span.end - span.start, next.end - next.start))
                continue;

            if (inside(span.end, next.start, Math.max(span.low, next.low), Math.min(span.high, next.high)))
                return true;
        }
        return false;
    }

    getItems() {
        return this._clones.keys();
    }

    getStretchEntry(item) {
        const entry = this._stretchActors.get(item);
        if (entry && entry.lastMagnifyTranslation !== null &&
            entry.actor[entry.property] !== entry.lastMagnifyTranslation) {
            entry.base = entry.actor[entry.property];
            entry.lastMagnifyTranslation = entry.base;
        }
        return entry;
    }

    getStretchItems() {
        return this._stretchActors.keys();
    }

    create(item) {
        const source = this._geometry.getCloneSource(item);
        const geometry = this._geometry.getActorGeometry(source);
        if (!geometry)
            return null;

        const startButton = this._geometry.isStartButton(item);
        const interactive =
            this._getAnimationType() === APP_ICON_HOVER_ANIMATION.MAGNIFY &&
            (Boolean(item._taskbarApp) || startButton);
        const host = this._hostFor(item);
        const entry = this._buildClone(item, source, geometry, {
            reactive: interactive,
            pivot: this._geometry.getClonePivot(),
            host,
        });
        const {clone, cloneContainer} = entry;
        entry.inputSignalIds = [];
        if (interactive) {
            entry.inputSignalIds = startButton
                ? this._connectForwardedInput(item, clone)
                : this._connectInput(item, clone);
        }
        entry.highlight = this._createHighlight(item, clone, cloneContainer, source);
        this._clones.set(item, entry);
        if (source === item._taskbarSlot)
            followIconClickTarget(item, clone);
        this._attachMirrors(item, entry, host);
        registerHighlightClone(source, {clone, cloneContainer});
        holdShapeRedraws();
        entry.sourceDestroyId = source.connect('destroy', () => {
            entry.sourceDestroyId = 0;
            this._removeClone(item, false);
        });
        this._syncAttention(item);
        return entry;
    }

    // A clone of source in a container at the rest rectangle of the source,
    // following the stretch of the item along the bar, in host; the source
    // hides meanwhile. The container also holds the highlight drawn below
    // the clone. overPopup: the clone reaches over an open folder popup, so
    // it is drawn above it, and the blur shapes it moves over are redrawn in
    // full.
    _buildClone(item, source, geometry, {reactive, pivot, host, overPopup = false}) {
        const stretchProperty = this._getVertical()
            ? 'translation_y'
            : 'translation_x';
        const stretchActor = this._getStretchActor(item);
        const stretchOffset = stretchActor[stretchProperty];
        const clone = new Clutter.Clone({
            source,
            width: geometry.width,
            height: geometry.height,
            reactive,
            pivot_point: pivot,
        });
        const cloneContainer = new St.Widget({
            layout_manager: new Clutter.FixedLayout(),
            width: geometry.width,
            height: geometry.height,
            clip_to_allocation: false,
            reactive: false,
        });
        cloneContainer.add_child(clone);
        stretchActor.bind_property(
            stretchProperty,
            cloneContainer,
            stretchProperty,
            GObject.BindingFlags.SYNC_CREATE
        );
        this._hideSource(source);
        this._updateHostClip();
        if (this._stackAbovePositionActor)
            Main.uiGroup.set_child_above_sibling(this._host, this._geometry.getPositionActor());
        if (overPopup || this._stackAbovePositionActor)
            this._stackPopup();
        if (overPopup)
            holdShapeRedraws();
        host.add_child(cloneContainer);
        this._geometry.positionCloneContainer(
            cloneContainer,
            geometry,
            stretchProperty,
            stretchOffset
        );
        this._raiseOverlays();
        return {
            clone,
            cloneContainer,
            source,
            sourceDestroyId: 0,
            stretchActor,
            stretchProperty,
            mirrors: [],
            highlight: null,
        };
    }

    _hostFor(item) {
        return item === this._popupItem ? this._lowHost : this._host;
    }

    // A scaled clone would scale the borders of its highlight and notification
    // badge, so they are drawn beside the clone at the animated size.
    _createHighlight(item, clone, container, source, includeLayers = true) {
        const layers = includeLayers &&
            this._getAnimationType() === APP_ICON_HOVER_ANIMATION.MAGNIFY
            ? item._taskbarHighlightLayers ?? []
            : [];
        const badge = item._taskbarNotificationBadge ?? null;
        if (!layers.length && (!badge || !source.contains(badge)))
            return null;

        return new TaskbarCloneHighlight({
            clone,
            container,
            source,
            layers,
            badge,
        });
    }

    // An original that is replaced by a clone is hidden for as long as any
    // clone of it exists.
    _hideSource(actor) {
        const hidden = this._hiddenSources.get(actor);
        if (hidden) {
            hidden.count++;
            return;
        }

        this._hiddenSources.set(actor, {opacity: actor.opacity, count: 1});
        actor.opacity = 0;
    }

    _showSource(actor, restore) {
        const hidden = this._hiddenSources.get(actor);
        if (!hidden || --hidden.count > 0)
            return;

        this._hiddenSources.delete(actor);
        if (restore)
            actor.opacity = hidden.opacity;
    }

    // The icon of an item whose attention animation plays is shown through a
    // clone above the panel, which does not clip it, unless a hover animation
    // shows a clone of the item already. That clone takes over, and gives
    // back when it goes while the animation still plays.
    setAttention(item, playing) {
        if (playing)
            this._attention.add(item);
        else
            this._attention.delete(item);
        this._syncAttention(item);
        for (const entry of [this._clones.get(item), this._attentionClones.get(item)]) {
            if (entry)
                this._syncIndicatorMirror(item, entry);
        }
    }

    // The taskbar is being taken down, so no clone is wanted any longer.
    clearAttention() {
        this._attention.clear();
        for (const item of [...this._attentionClones.keys()])
            this._removeAttentionClone(item, true);
    }

    _syncAttention(item) {
        const wanted = this._attention.has(item) && !this._clones.has(item);
        const shown = this._attentionClones.has(item);
        if (wanted && !shown)
            this._createAttentionClone(item);
        else if (!wanted && shown)
            this._removeAttentionClone(item, true);
    }

    _createAttentionClone(item) {
        const source = item._taskbarIconContainer;
        const geometry = this._geometry.getActorGeometry(source);
        if (!geometry)
            return;

        // The jump reaches over an open folder popup.
        const entry = this._buildClone(item, source, geometry, {
            reactive: false,
            pivot: new Graphene.Point({x: 0.5, y: 0.5}),
            host: this._host,
            overPopup: true,
        });
        entry.highlight = this._createHighlight(item, entry.clone, entry.cloneContainer, source, false);
        this._attentionClones.set(item, entry);
        this._attachMirrors(item, entry, this._host);
        entry.sourceDestroyId = source.connect('destroy', () => {
            entry.sourceDestroyId = 0;
            this._removeAttentionClone(item, false);
        });
    }

    _removeAttentionClone(item, restoreSource) {
        const entry = this._attentionClones.get(item);
        if (!entry)
            return;

        this._attentionClones.delete(item);
        holdShapeRedraws();
        if (entry.sourceDestroyId)
            entry.source.disconnect(entry.sourceDestroyId);
        entry.highlight?.destroy();
        entry.highlight = null;
        this._detachMirrors(entry, restoreSource);
        this._showSource(entry.source, restoreSource);
        entry.cloneContainer.destroy();
    }

    updateGeometry(item = null) {
        this._updateHostClip();
        if (item) {
            this._updateGeometryForItem(item);
            return;
        }

        for (const trackedItem of [...this._clones.keys(), ...this._attentionClones.keys()])
            this._updateGeometryForItem(trackedItem);
    }

    stretch(item, translation, duration) {
        const magnify = this._getAnimationType() === APP_ICON_HOVER_ANIMATION.MAGNIFY;
        const property = this._getVertical()
            ? 'translation_y'
            : 'translation_x';
        let entry = this.getStretchEntry(item);
        if (!entry) {
            const actor = this._getStretchActor(item);
            entry = {
                actor,
                base: actor[property],
                lastMagnifyTranslation: magnify ? actor[property] : null,
                property,
                destroyId: 0,
            };
            entry.destroyId = actor.connect('destroy', () => {
                entry.destroyId = 0;
                this._stretchActors.delete(item);
            });
            this._stretchActors.set(item, entry);
        }

        const target = entry.base + translation;
        if (entry.actor[property] === target)
            return true;

        // The item moves over the blur shapes of the bar.
        holdShapeRedraws();

        if (magnify) {
            const settled = applySmoothedProperties(
                entry.actor,
                {[property]: target},
                this._smoothing.getFactor(),
                MAGNIFY_EPSILON
            );
            entry.lastMagnifyTranslation = entry.actor[property];
            return settled;
        }

        entry.actor.remove_transition(property);
        entry.actor.ease({
            [property]: target,
            duration,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
        });
        return true;
    }

    _getStretchActor(item) {
        return this._getAnimationType() === APP_ICON_HOVER_ANIMATION.MAGNIFY
            ? item._taskbarSlot || item
            : item._taskbarVisual || item;
    }

    resetStretch(item) {
        const entry = this.getStretchEntry(item);
        if (!entry)
            return;

        if (entry.destroyId)
            entry.actor.disconnect(entry.destroyId);

        entry.actor.remove_transition(entry.property);
        entry.actor[entry.property] = entry.base;
        this._stretchActors.delete(item);
    }

    resetStretches() {
        for (const item of [...this._stretchActors.keys()])
            this.resetStretch(item);
    }

    remove(item) {
        this._removeClone(item, true);
    }

    _removeClone(item, restoreSource) {
        const entry = this._clones.get(item);
        if (!entry)
            return;

        this._clones.delete(item);
        unregisterHighlightClone(entry.source);
        holdShapeRedraws();
        if (entry.sourceDestroyId)
            entry.source.disconnect(entry.sourceDestroyId);
        for (const id of entry.inputSignalIds)
            entry.clone.disconnect(id);
        item._taskbarIconClickTarget?.disconnectObject(entry.clone);
        if (this._hoveredCloneItem === item) {
            this._hoveredCloneItem = null;
            if (restoreSource)
                item.hover = false;
        }

        entry.clone.remove_all_transitions();
        entry.highlight?.destroy();
        entry.highlight = null;
        this._detachMirrors(entry, restoreSource);
        this._showSource(entry.source, restoreSource);
        entry.cloneContainer.hide();
        this._pendingCloneContainers.set(entry.clone, entry.cloneContainer);
        this._releasePendingClones();
        if (restoreSource)
            this._syncAttention(item);
    }

    // A clone of the icon container paints only the icon, so the attention
    // mark, which sits in the highlight host, is drawn by a second clone below it
    // that repeats the transform of the first. The running indicators are
    // drawn the same way while the attention animation plays, so that they
    // move with the icon, but they stay where the hover animation leaves
    // them. The original is hidden through its holder, which only this
    // controller touches. A clone of the whole slot paints both itself.
    _attachMirrors(item, entry, host) {
        this._attachMirror(entry, host, item._taskbarAttentionHost);
        this._syncIndicatorMirror(item, entry, host);
    }

    _syncIndicatorMirror(item, entry, host = null) {
        const holder = item._taskbarIndicatorHost;
        const mirror = entry.mirrors.find(other => other.holder === holder);
        if (this._attention.has(item) && !mirror) {
            this._attachMirror(entry, host ?? entry.cloneContainer.get_parent(), holder, false);
        } else if (!this._attention.has(item) && mirror) {
            entry.mirrors.splice(entry.mirrors.indexOf(mirror), 1);
            this._destroyMirror(mirror, true);
        }
    }

    _attachMirror(entry, host, holder, followClone = true) {
        if (!holder || entry.source.contains(holder))
            return;

        const [width, height] = entry.cloneContainer.get_size();
        const pivot = this._geometry.getClonePivot();
        const markClone = new Clutter.Clone({source: holder, reactive: false});
        const inner = new Clutter.Actor({
            layout_manager: new Clutter.FixedLayout(),
            width,
            height,
            pivot_point: pivot,
            reactive: false,
        });
        inner.add_child(markClone);
        const mirrorHost = new Clutter.Actor({
            layout_manager: new Clutter.FixedLayout(),
            width,
            height,
            reactive: false,
        });
        mirrorHost.add_child(inner);
        const bindings = followClone ? [
            'scale_x',
            'scale_y',
            'translation_x',
            'translation_y',
            'rotation_angle_z',
        ].map(property => entry.clone.bind_property(
            property, inner, property, GObject.BindingFlags.SYNC_CREATE
        )) : [];
        bindings.push(entry.stretchActor.bind_property(
            entry.stretchProperty,
            mirrorHost,
            entry.stretchProperty,
            GObject.BindingFlags.SYNC_CREATE
        ));
        const mirror = {
            host: mirrorHost,
            inner,
            markClone,
            holder,
            bindings,
        };
        entry.mirrors.push(mirror);
        this._hideSource(holder);
        host.insert_child_below(mirrorHost, entry.cloneContainer);
        this._syncMirror(entry, mirror);
    }

    _syncMirrors(entry) {
        for (const mirror of entry.mirrors)
            this._syncMirror(entry, mirror);
    }

    _syncMirror(entry, mirror) {
        if (!this._hasTransforms(entry))
            return;

        const {cloneContainer, source, stretchActor, stretchProperty} = entry;
        const [width, height] = cloneContainer.get_size();
        mirror.host.set_position(cloneContainer.x, cloneContainer.y);
        mirror.host.set_size(width, height);
        mirror.inner.set_size(width, height);
        // The stretch moves the holder and the container alike, so it is not
        // part of the offset inside the container.
        const origin = mirror.holder.apply_relative_transform_to_point(
            source, new Graphene.Point3D({x: 0, y: 0, z: 0}));
        const stretch = stretchActor[stretchProperty];
        mirror.markClone.set_position(
            origin.x - (stretchProperty === 'translation_x' ? stretch : 0),
            origin.y - (stretchProperty === 'translation_y' ? stretch : 0)
        );
        mirror.markClone.set_size(...mirror.holder.get_size());
    }

    _detachMirrors(entry, restoreSource) {
        const mirrors = entry.mirrors;
        entry.mirrors = [];
        for (const mirror of mirrors)
            this._destroyMirror(mirror, restoreSource);
    }

    _destroyMirror(mirror, restoreSource) {
        for (const binding of mirror.bindings)
            binding.unbind();
        mirror.host.destroy();
        this._showSource(mirror.holder, restoreSource);
    }

    _releasePendingClones(releaseActive = false) {
        for (const [clone, container] of this._pendingCloneContainers) {
            if (!this._dragController.releaseCloneDraggable(clone, releaseActive))
                continue;

            this._pendingCloneContainers.delete(clone);
            container.destroy();
        }
    }

    reset() {
        for (const item of [...this._clones.keys()])
            this.remove(item);
        this.resetStretches();
    }

    destroy() {
        this.clearAttention();
        this._clearPopup();
        this._dragController.removeListener(this._dragEndListener);
        this._dragEndListener = null;
        this.reset();
        this._releasePendingClones(true);
        this._pendingCloneContainers = null;
        this._dragController = null;
        this._host.destroy();
        this._host = null;
        this._hostGeometry = null;
        this._getMonitor = null;
        this._clones = null;
        this._attention = null;
        this._attentionClones = null;
        this._hiddenSources = null;
        this._stretchActors = null;
        this._hoveredCloneItem = null;
        this._onCloneButtonPress = null;
        this._onCloneActivate = null;
        this._onCloneScroll = null;
        this._raiseOverlays = null;
        this._isDragging = null;
        this._getVertical = null;
        this._getAnimationType = null;
        this._smoothing = null;
        this._geometry = null;
    }

    _updateHostClip() {
        const monitor = this._getMonitor();
        if (!monitor)
            return;

        const geometry = {
            stageWidth: global.stage.width,
            stageHeight: global.stage.height,
            x: monitor.x,
            y: monitor.y,
            width: monitor.width,
            height: monitor.height,
        };
        if (this._hostGeometry &&
            Object.keys(geometry).every(key =>
                geometry[key] === this._hostGeometry[key])) {
            return;
        }

        this._hostGeometry = geometry;
        this._clipHost(this._host);
        if (this._lowHost)
            this._clipHost(this._lowHost);
    }

    _clipHost(host) {
        const geometry = this._hostGeometry;
        if (!geometry)
            return;

        host.set_size(geometry.stageWidth, geometry.stageHeight);
        host.set_clip(geometry.x, geometry.y, geometry.width, geometry.height);
    }

    cloneItem(actor) {
        return this._cloneItems.get(actor) ?? null;
    }

    _connectInput(item, clone) {
        this._cloneItems.set(clone, item);
        // A primary press that a click action used does not activate the
        // item on release.
        let primaryPressConsumed = false;
        const signalIds = [];
        signalIds.push(clone.connect('button-press-event', (_actor, event) => {
            const result = this._onCloneButtonPress(item, event);
            if (event.get_button() === Clutter.BUTTON_PRIMARY)
                primaryPressConsumed = result === Clutter.EVENT_STOP;
            return result;
        }));
        signalIds.push(clone.connect('button-release-event', (_actor, event) => {
            if (event.get_button() !== 1 || this._isDragging())
                return Clutter.EVENT_PROPAGATE;

            if (primaryPressConsumed) {
                primaryPressConsumed = false;
                return Clutter.EVENT_STOP;
            }
            this._onCloneActivate(item);
            return Clutter.EVENT_STOP;
        }));
        signalIds.push(clone.connect('enter-event', () => {
            this._setCloneHover(item, true);
            return Clutter.EVENT_PROPAGATE;
        }));
        signalIds.push(clone.connect('leave-event', () => {
            this._setCloneHover(item, false);
            return Clutter.EVENT_PROPAGATE;
        }));
        signalIds.push(clone.connect(
            'scroll-event',
            (_actor, event) => this._onCloneScroll(item, event)
        ));
        this._dragController.makeCloneDraggable(item, clone);
        return signalIds;
    }

    _connectForwardedInput(item, clone) {
        const forward = (_actor, event) => {
            item.event(event, true);
            item.event(event, false);
            return Clutter.EVENT_STOP;
        };
        return [
            clone.connect('button-press-event', forward),
            clone.connect('touch-event', forward),
            clone.connect('enter-event', () => {
                this._setCloneHover(item, true);
                return Clutter.EVENT_PROPAGATE;
            }),
            clone.connect('leave-event', () => {
                this._setCloneHover(item, false);
                return Clutter.EVENT_PROPAGATE;
            }),
        ];
    }

    _setCloneHover(item, hovering) {
        if (hovering)
            this._hoveredCloneItem = item;
        else if (this._hoveredCloneItem === item)
            this._hoveredCloneItem = null;

        item.hover = hovering;
    }

    _updateGeometryForItem(item) {
        for (const entry of [this._clones.get(item), this._attentionClones.get(item)]) {
            if (!entry)
                continue;

            this._geometry.updateCloneGeometry(entry);
            this._syncMirrors(entry);
        }
    }

}
