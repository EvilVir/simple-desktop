// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {
    APP_ICON_HOVER_ANIMATION,
    TRAY_HOVER_ANIMATION_SETTINGS,
    TRAY_HOVER_ANIMATION_TYPE_KEY,
    hoverAnimationProfile,
} from '../shared/applicationAnimations.js';
import {folderHoverTargets} from '../shared/folderHoverAnimation.js';
import {panelPosition} from '../shared/panelPositionUtils.js';
import {
    MAGNIFY_EPSILON,
    TaskbarHoverAnimationSmoothing,
    applySmoothedProperties,
} from '../taskbar/taskbarHoverAnimationUtils.js';

const FRAMES_DURATION = 1000;

// A box that can draw and pick its children in an order of its own, so an
// enlarged icon lies above the items beside it without moving in the layout.
export const TrayIconBox = GObject.registerClass(
class TrayIconBox extends St.BoxLayout {
    _init(params) {
        super._init(params);
        this._order = null;
    }

    // Children from the lowest to the topmost; null for the layout's order.
    setOrder(order) {
        if (order === this._order || order?.every((child, index) => child === this._order?.[index]))
            return;

        this._order = order;
        this.queue_redraw();
    }

    // Children that came after the order was set lie below the others.
    _stacked() {
        return this.get_children().sort((a, b) => this._order.indexOf(a) - this._order.indexOf(b));
    }

    vfunc_paint(paintContext) {
        if (!this._order) {
            super.vfunc_paint(paintContext);
            return;
        }
        for (const child of this._stacked())
            child.paint(paintContext);
    }

    vfunc_pick(pickContext) {
        if (!this._order) {
            super.vfunc_pick(pickContext);
            return;
        }
        for (const child of this._stacked())
            child.pick(pickContext);
    }
});

// The hover animation of the icons in the tray menu, with the looks of the
// folder popup's. The icons belong to other extensions: only the transform
// of an indicator's container changes, the layout never does, and the
// container gets its own transform back once it rests or leaves the menu.
// Clicks and hover reach an enlarged icon by themselves, also past the edge
// of the menu.
export class TrayIconHoverAnimation {
    // getEntries: the items of the tray menu ({cell, indicator}); isBusy:
    // whether an icon is dragged, which keeps all of them at rest.
    constructor({settings, menu, grid, getEntries, isBusy}) {
        this._settings = settings;
        this._menu = menu;
        this._grid = grid;
        this._getEntries = getEntries;
        this._isBusy = isBusy;
        // The enlarged or moved containers and the transform each had.
        this._raised = new Map();
        this._smoothing = new TaskbarHoverAnimationSmoothing();
        this._pending = false;
        this._syncSettings();
        for (const key of [TRAY_HOVER_ANIMATION_TYPE_KEY, ...Object.values(TRAY_HOVER_ANIMATION_SETTINGS)])
            settings.connectObject(`changed::${key}`, () => this._syncSettings(), this);
        this._frames = new Clutter.Timeline({
            actor: grid,
            duration: FRAMES_DURATION,
            repeat_count: -1,
        });
        this._frames.connect('new-frame', () => this._onFrame());
        grid.connectObject(
            'notify::allocation', () => this.sync(),
            'destroy', () => {
                this._stopFrames();
                this._grid = null;
            },
            this
        );
    }

    destroy() {
        this.reset();
        this._frames.run_dispose();
        this._frames = null;
        this._grid?.disconnectObject(this);
        this._grid = null;
        this._settings.disconnectObject(this);
        this._settings = null;
        this._menu = null;
        this._getEntries = null;
        this._isBusy = null;
    }

    // Follows the pointer, until every icon is where it belongs.
    sync() {
        // The items still report their hover while the extension lets them go.
        if (!this._frames)
            return;
        if (!this._isActive()) {
            this.reset();
            return;
        }

        this._pending = true;
        if (this._frames.is_playing())
            return;

        // The first frame moves by the time since now, not by nothing.
        this._smoothing.beginPass(this._profile.duration);
        this._frames.start();
    }

    // Puts every icon back to rest at once.
    reset() {
        this._stopFrames();
        for (const container of [...this._raised.keys()])
            this._lower(container);
        this._stack(null);
    }

    _syncSettings() {
        this._type = this._settings.get_string(TRAY_HOVER_ANIMATION_TYPE_KEY);
        this._profile = hoverAnimationProfile(this._settings, TRAY_HOVER_ANIMATION_SETTINGS, this._type);
        if (this._frames)
            this.sync();
    }

    _isActive() {
        return this._type !== APP_ICON_HOVER_ANIMATION.NONE && Boolean(this._grid?.mapped) &&
            St.Settings.get().enable_animations;
    }

    _stopFrames() {
        if (!this._frames.is_playing())
            return;

        this._frames.stop();
        this._smoothing.reset();
    }

    _onFrame() {
        if (!this._isActive()) {
            this.reset();
            return;
        }

        this._pending = false;
        this._smoothing.beginPass(this._profile.duration);
        const members = this._members();
        const {pointer, hovered} = this._pointer(members);
        const targets = folderHoverTargets(this._type, this._profile, members, {
            pointer,
            hovered: hovered?.item ?? null,
            position: panelPosition(this._settings),
        });
        let settled = true;
        for (const [container, target] of targets) {
            if (!this._step(container, target, this._smoothing.getFactor()))
                settled = false;
        }

        if (!this._raised.size)
            this._stack(null);
        else if (pointer ?? hovered)
            this._stack(members, pointer ?? hovered, hovered);
        if (settled && !this._pending)
            this._stopFrames();
    }

    // The icons of the menu with their centres at rest, in the coordinates of
    // the grid, which the opening animation of the menu leaves alone.
    _members() {
        const members = [];
        for (const {cell, indicator} of this._getEntries()) {
            const {container} = indicator;
            const row = cell.get_parent();
            if (!container.mapped || row?.get_parent() !== this._grid)
                continue;

            const box = container.allocation;
            const [width, height] = box.get_size();
            if (!(width > 0 && height > 0))
                continue;
            members.push({
                item: container,
                cell,
                row,
                indicator,
                x: row.allocation.x1 + cell.allocation.x1 + box.x1 + width / 2,
                y: row.allocation.y1 + cell.allocation.y1 + box.y1 + height / 2,
                size: Math.min(width, height),
            });
        }
        return members;
    }

    // The pointer while it is on the menu or on an icon that reaches past it,
    // and the icon under it. The icon whose own menu is open stays as if the
    // pointer were on it.
    _pointer(members) {
        if (!this._menu.isOpen || this._isBusy())
            return {pointer: null, hovered: null};

        const open = members.find(({indicator}) => indicator.menu.isOpen);
        if (open)
            return {pointer: null, hovered: open};

        const hovered = members.find(({cell}) => cell.hover) ?? null;
        const [stageX, stageY] = global.get_pointer();
        const [inMenu, menuX, menuY] = this._menu.box.transform_stage_point(stageX, stageY);
        const [inGrid, x, y] = this._grid.transform_stage_point(stageX, stageY);
        const {width, height} = this._menu.box;
        const inside = inMenu && menuX >= 0 && menuX < width && menuY >= 0 && menuY < height;
        return {pointer: inGrid && (inside || hovered) ? {x, y} : null, hovered};
    }

    // Moves an icon part of the way to its target; true once it is there.
    _step(container, target, factor) {
        const moved = Boolean(target.level > 0 || target.translationX || target.translationY);
        if (!moved && !this._raised.has(container))
            return true;

        this._raise(container);
        const settled = applySmoothedProperties(container, {
            scale_x: target.scale,
            scale_y: target.scale,
            translation_x: target.translationX,
            translation_y: target.translationY,
            rotation_angle_z: target.rotation,
        }, factor, MAGNIFY_EPSILON);
        if (settled && !moved)
            this._lower(container);
        return settled;
    }

    _raise(container) {
        if (this._raised.has(container))
            return;

        const {scale_x, scale_y, translation_x, translation_y, rotation_angle_z} = container;
        this._raised.set(container, {
            look: {scale_x, scale_y, translation_x, translation_y, rotation_angle_z},
            pivot: container.get_pivot_point(),
        });
        container.set_pivot_point(0.5, 0.5);
        container.connectObject(
            // The menu closed, or the icon left it, whoever took it.
            'notify::mapped', () => this._lower(container),
            'destroy', () => this._raised.delete(container),
            this
        );
    }

    _lower(container) {
        const original = this._raised.get(container);
        if (!original)
            return;

        this._raised.delete(container);
        container.disconnectObject(this);
        container.set(original.look);
        container.set_pivot_point(...original.pivot);
    }

    // Draws the items from the farthest to the nearest to a point, with the
    // hovered one on top: magnify pushes icons away from the pointer, over
    // the items farther out.
    _stack(members, at = null, hovered = null) {
        if (!this._grid)
            return;

        const rows = this._grid.get_children();
        if (!members) {
            for (const box of [this._grid, ...rows])
                box.setOrder(null);
            return;
        }

        const distance = member => member === hovered ? -1 : Math.hypot(member.x - at.x, member.y - at.y);
        const ordered = [...members].sort((a, b) => distance(b) - distance(a));
        for (const row of rows)
            row.setOrder(ordered.filter(member => member.row === row).map(({cell}) => cell));
        // A row lies as high as its topmost item.
        this._grid.setOrder([...new Set(ordered.map(({row}) => row).reverse())].reverse());
    }
}
