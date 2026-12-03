// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Graphene from 'gi://Graphene';
import Meta from 'gi://Meta';
import St from 'gi://St';

export const APP_FOLDER_ICON_SETTING_KEYS = [
    'app-folder-icon-style',
    'app-folder-icon-background-color',
    'app-folder-icon-background-opacity',
    'app-folder-icon-border-color',
    'app-folder-icon-border-opacity',
];

const RADIUS_RATIO = 0.22;
const BADGE_HEIGHT_RATIO = 0.4;
const BADGE_INSET_RATIO = 0.02;
const BADGE_FONT_RATIO = 0.26;
const BADGE_MINIMUM_FONT_SIZE = 6;
const PERSPECTIVE_DISTANCE = 1.6;
const TILT_ANGLE = 55;
const FIT_EXTENT = 0.92;
const FIT_PASSES = 4;

function slot(app, x, y, size, params = {}) {
    return {
        app,
        x,
        y,
        size,
        opacity: 1,
        rotationZ: 0,
        tilt: 0,
        tiltAxis: 'y',
        pivotX: 0.5,
        pivotY: 0.5,
        ...params,
    };
}

function fanPairSlots() {
    return [
        slot(1, 0.17, 0.4, 0.5, {rotationZ: -14, pivotY: 1, opacity: 0.85}),
        slot(0, 0.33, 0.4, 0.5, {rotationZ: 14, pivotY: 1}),
    ];
}

const GRID_POSITIONS = [[0.1, 0.1], [0.53, 0.1], [0.1, 0.53], [0.53, 0.53]];
const GRID_PAIR_POSITIONS = [[0.1, 0.315], [0.53, 0.315]];

// Slots are listed in paint order, so the front icon comes last. Positions
// and sizes are fractions of the tile, which keeps every style independent
// of the icon size and of the hover render scale.
const STYLE_LAYOUTS = {
    grid: {
        maxApps: 4,
        slots: count => (count === 2 ? GRID_PAIR_POSITIONS : GRID_POSITIONS)
            .slice(0, count)
            .map(([x, y], app) => slot(app, x, y, 0.37)),
    },
    stack: {
        maxApps: 4,
        slots: count => {
            const slots = [];
            for (let depth = count - 1; depth >= 0; depth--) {
                const fraction = count > 1 ? depth / (count - 1) : 0;
                const position = 0.36 - 0.3 * fraction;
                slots.push(slot(depth, position, position,
                    0.58 - 0.18 * fraction, {opacity: 1 - 0.45 * fraction}));
            }
            return slots;
        },
    },
    fan: {
        maxApps: 3,
        slots: count => count < 3
            ? fanPairSlots()
            : [
                slot(2, 0.33, 0.36, 0.5,
                    {rotationZ: 20, pivotY: 1, opacity: 0.9}),
                slot(1, 0.17, 0.36, 0.5,
                    {rotationZ: -20, pivotY: 1, opacity: 0.9}),
                slot(0, 0.25, 0.32, 0.52, {pivotY: 1}),
            ],
    },
    'fan-pair': {
        maxApps: 2,
        slots: () => fanPairSlots(),
    },
    row: {
        maxApps: 3,
        slots: count => count < 3
            ? [slot(1, 0.42, 0.28, 0.44), slot(0, 0.14, 0.28, 0.44)]
            : [
                slot(2, 0.52, 0.28, 0.44),
                slot(1, 0.28, 0.28, 0.44),
                slot(0, 0.04, 0.28, 0.44),
            ],
    },
    duo: {
        maxApps: 2,
        slots: () => [
            slot(1, 0.08, 0.08, 0.5, {opacity: 0.75}),
            slot(0, 0.32, 0.32, 0.6),
        ],
    },
    lead: {
        maxApps: 1,
        badge: true,
        slots: () => [slot(0, 0.08, 0.08, 0.72)],
    },
    coverflow: {
        maxApps: 5,
        slots: count => {
            const sides = [
                slot(4, 0.82, 0.28, 0.44,
                    {tilt: TILT_ANGLE, pivotX: 0, opacity: 0.7}),
                slot(3, -0.26, 0.28, 0.44,
                    {tilt: -TILT_ANGLE, pivotX: 1, opacity: 0.7}),
                slot(2, 0.62, 0.25, 0.5,
                    {tilt: TILT_ANGLE, pivotX: 0, opacity: 0.85}),
                slot(1, -0.12, 0.25, 0.5,
                    {tilt: -TILT_ANGLE, pivotX: 1, opacity: 0.85}),
            ].filter(iconSlot => iconSlot.app < count);
            return [...sides, slot(0, 0.22, 0.22, 0.56)];
        },
    },
    'coverflow-ltr': shelfLayout('y', 1),
    'coverflow-rtl': shelfLayout('y', -1),
    'coverflow-ttb': shelfLayout('x', 1),
    'coverflow-btt': shelfLayout('x', -1),
};

// Cards tilted the same way and receding in one direction, the first app at
// the front. A positive direction recedes towards the right or the bottom.
function shelfLayout(axis, direction) {
    return {
        maxApps: 5,
        slots: count => {
            const slots = [];
            for (let depth = count - 1; depth >= 0; depth--) {
                const size = 0.72 - 0.06 * depth;
                const along = direction > 0
                    ? 0.1 + 0.17 * depth
                    : 0.9 - 0.17 * depth - size;
                const across = 0.5 - size / 2;
                const pivot = direction > 0 ? 0 : 1;
                slots.push(axis === 'y'
                    ? slot(depth, along, across, size, {pivotX: pivot})
                    : slot(depth, across, along, size, {pivotY: pivot}));
                Object.assign(slots.at(-1), {
                    tilt: direction * TILT_ANGLE,
                    tiltAxis: axis,
                    opacity: 1 - 0.12 * depth,
                });
            }
            return slots;
        },
    };
}

// A tilted icon turns around its pivot edge and is projected towards one
// centre of perspective in the middle of the tile, so every icon of the
// composition shares the same vanishing point and keeps its proportions.
// The 'y' axis turns the icon left or right, the 'x' axis up or down; the
// vertical case is the horizontal one with the coordinates swapped.
function tiltPoint([x, y], iconSlot, edge, center, distance) {
    const swap = iconSlot.tiltAxis === 'x';
    const [along, across] = swap ? [y, x] : [x, y];
    const [centerAlong, centerAcross] = swap
        ? [center[1], center[0]]
        : center;
    const angle = iconSlot.tilt * Math.PI / 180;
    const offset = along - edge;
    const w = 1 + offset * Math.sin(angle) / distance;
    const projected = [
        centerAlong + (edge + offset * Math.cos(angle) - centerAlong) / w,
        centerAcross + (across - centerAcross) / w,
    ];
    return swap ? projected.reverse() : projected;
}

function slotCorners(iconSlot) {
    const {x, y, size} = iconSlot;
    const corners = [[x, y], [x + size, y], [x, y + size], [x + size, y + size]];
    if (iconSlot.tilt) {
        const edge = iconSlot.tiltAxis === 'x'
            ? y + iconSlot.pivotY * size
            : x + iconSlot.pivotX * size;
        return corners.map(point => tiltPoint(point, iconSlot, edge,
            [0.5, 0.5], PERSPECTIVE_DISTANCE));
    }
    if (!iconSlot.rotationZ)
        return corners;

    const angle = iconSlot.rotationZ * Math.PI / 180;
    const pivotX = x + iconSlot.pivotX * size;
    const pivotY = y + iconSlot.pivotY * size;
    return corners.map(([px, py]) => [
        pivotX + (px - pivotX) * Math.cos(angle) - (py - pivotY) * Math.sin(angle),
        pivotY + (px - pivotX) * Math.sin(angle) + (py - pivotY) * Math.cos(angle),
    ]);
}

// Moves the slots so the union of the drawn icons, rotated and projected, is
// centred in the tile, and shrinks them when that union would not fit.
// Projection depends on where an icon sits, so this is refined a few times.
function fitSlots(slots) {
    let fitted = slots;
    for (let pass = 0; pass < FIT_PASSES; pass++) {
        const points = fitted.flatMap(slotCorners);
        const xs = points.map(([x]) => x);
        const ys = points.map(([, y]) => y);
        const [left, right] = [Math.min(...xs), Math.max(...xs)];
        const [top, bottom] = [Math.min(...ys), Math.max(...ys)];
        const scale = Math.min(1, FIT_EXTENT / Math.max(right - left, bottom - top));
        const centerX = (left + right) / 2;
        const centerY = (top + bottom) / 2;
        fitted = fitted.map(iconSlot => ({
            ...iconSlot,
            x: 0.5 + (iconSlot.x - centerX) * scale,
            y: 0.5 + (iconSlot.y - centerY) * scale,
            size: iconSlot.size * scale,
        }));
    }
    return fitted;
}

// The same projection as tiltPoint for an icon allocated at its own origin,
// in Graphene's row-vector convention, with the tile centre given in the
// icon's coordinates.
function tiltMatrix(iconSlot, extent, centerX, centerY, distance) {
    const angle = iconSlot.tilt * Math.PI / 180;
    const k = Math.sin(angle) / distance;
    const cos = Math.cos(angle);
    if (iconSlot.tiltAxis === 'x') {
        const edge = iconSlot.pivotY * extent;
        return new Graphene.Matrix().init_from_float([
            1, 0, 0, 0,
            centerX * k, cos + centerY * k, 0, k,
            0, 0, 1, 0,
            -centerX * edge * k, edge * (1 - cos) - centerY * edge * k, 0, 1 - edge * k,
        ]);
    }
    const edge = iconSlot.pivotX * extent;
    return new Graphene.Matrix().init_from_float([
        cos + centerX * k, centerY * k, 0, k,
        0, 1, 0, 0,
        0, 0, 1, 0,
        edge * (1 - cos) - centerX * edge * k, -centerY * edge * k, 0, 1 - edge * k,
    ]);
}

function rgba(value, opacity) {
    const [parsed, color] = Cogl.Color.from_string(value);
    if (!parsed)
        return 'transparent';

    const alpha = color.alpha / 255 * opacity / 100;
    return `rgba(${color.red}, ${color.green}, ${color.blue}, ${alpha.toFixed(3)})`;
}

export function appFolderIconAppearance(settings) {
    return {
        style: settings.get_string('app-folder-icon-style'),
        background: rgba(
            settings.get_string('app-folder-icon-background-color'),
            settings.get_int('app-folder-icon-background-opacity')
        ),
        border: rgba(
            settings.get_string('app-folder-icon-border-color'),
            settings.get_int('app-folder-icon-border-opacity')
        ),
    };
}

export const TaskbarAppFolderIcon = GObject.registerClass({
    Properties: {
        'icon-size': GObject.ParamSpec.int(
            'icon-size', 'Icon size', 'Icon size',
            GObject.ParamFlags.READWRITE,
            0, GLib.MAXINT32, 0
        ),
    },
}, class TaskbarAppFolderIcon extends St.Widget {
    constructor(iconSize, appearance) {
        super({
            style_class: 'simple-taskbar-app-folder-icon',
            clip_to_allocation: false,
        });
        this._iconSize = iconSize;
        this._appearance = appearance;
        this._apps = [];
        this._slots = [];
        this._icons = [];
        this._badge = null;
        this._styleSize = 0;
        this._styleLaterId = 0;
        this.connect('destroy', () => {
            if (this._styleLaterId)
                global.compositor.get_laters().remove(this._styleLaterId);
            this._styleLaterId = 0;
        });
        this._syncStyle();
    }

    get icon_size() {
        return this._iconSize;
    }

    set icon_size(iconSize) {
        if (this._iconSize === iconSize)
            return;

        this._iconSize = iconSize;
        for (let index = 0; index < this._icons.length; index++) {
            this._icons[index].icon_size =
                this._slotIconSize(this._slots[index]);
        }
        this._syncBadgeFont();
        this.notify('icon-size');
        this.queue_relayout();
    }

    setApps(apps) {
        if (apps.length === this._apps.length &&
            apps.every((app, index) => app === this._apps[index]))
            return;

        this._apps = [...apps];
        this._rebuild();
    }

    setAppearance(appearance) {
        const styleChanged = appearance.style !== this._appearance.style;
        this._appearance = appearance;
        this._syncStyle();
        if (styleChanged)
            this._rebuild();
    }

    vfunc_get_preferred_width(_forHeight) {
        return [this._iconSize, this._iconSize];
    }

    vfunc_get_preferred_height(_forWidth) {
        return [this._iconSize, this._iconSize];
    }

    vfunc_allocate(box) {
        this.set_allocation(box);
        const width = box.x2 - box.x1;
        const height = box.y2 - box.y1;
        const size = Math.min(width, height);
        const offsetX = (width - size) / 2;
        const offsetY = (height - size) / 2;
        this._queueStyleSize(Math.round(size));
        for (let index = 0; index < this._icons.length; index++) {
            const iconSlot = this._slots[index];
            const icon = this._icons[index];
            const x = Math.round(offsetX + iconSlot.x * size);
            const y = Math.round(offsetY + iconSlot.y * size);
            const extent = Math.max(1, Math.round(iconSlot.size * size));
            icon.allocate(new Clutter.ActorBox({
                x1: x,
                y1: y,
                x2: x + extent,
                y2: y + extent,
            }));
            if (iconSlot.tilt) {
                icon.set_transform(tiltMatrix(
                    iconSlot,
                    extent,
                    offsetX + size / 2 - x,
                    offsetY + size / 2 - y,
                    PERSPECTIVE_DISTANCE * size
                ));
            }
        }

        if (!this._badge)
            return;

        const [, badgeWidth] = this._badge.get_preferred_width(-1);
        const [, badgeHeight] = this._badge.get_preferred_height(badgeWidth);
        const badgeExtent = Math.max(badgeWidth, badgeHeight);
        const inset = Math.round(size * BADGE_INSET_RATIO);
        const x2 = offsetX + size - inset;
        const y2 = offsetY + size - inset;
        this._badge.allocate(new Clutter.ActorBox({
            x1: x2 - badgeExtent,
            y1: y2 - badgeHeight,
            x2,
            y2,
        }));
        const scale = size * BADGE_HEIGHT_RATIO / Math.max(1, badgeHeight);
        this._badge.set_pivot_point(1, 1);
        this._badge.set_scale(scale, scale);
    }

    _layout() {
        return STYLE_LAYOUTS[this._appearance.style] ?? STYLE_LAYOUTS.grid;
    }

    _rebuild() {
        this.destroy_all_children();
        this._icons = [];
        this._badge = null;
        const layout = this._layout();
        const count = Math.min(this._apps.length, layout.maxApps);
        this._slots = count > 0 ? fitSlots(layout.slots(count)) : [];
        for (const iconSlot of this._slots) {
            const icon = this._apps[iconSlot.app].create_icon_texture(
                this._slotIconSize(iconSlot)
            );
            icon.opacity = Math.round(iconSlot.opacity * 255);
            if (!iconSlot.tilt) {
                icon.set_pivot_point(iconSlot.pivotX, iconSlot.pivotY);
                icon.rotation_angle_z = iconSlot.rotationZ;
            }
            this.add_child(icon);
            this._icons.push(icon);
        }

        if (layout.badge && this._apps.length > 1) {
            this._badge = new St.Label({
                style_class: 'simple-taskbar-app-folder-icon-badge',
                text: `${this._apps.length}`,
                y_align: Clutter.ActorAlign.CENTER,
            });
            this._badge.clutter_text.x_align = Clutter.ActorAlign.CENTER;
            this._syncBadgeFont();
            this.add_child(this._badge);
        }
        this.queue_relayout();
    }

    // The label is rendered near its final size and only scaled down, so the
    // count stays sharp at large Dock sizes.
    _syncBadgeFont() {
        this._badge?.set_style(`font-size: ${Math.max(
            BADGE_MINIMUM_FONT_SIZE,
            Math.round(this._iconSize * BADGE_FONT_RATIO)
        )}px;`);
    }

    _slotIconSize(iconSlot) {
        return Math.max(1, Math.round(this._iconSize * iconSlot.size));
    }

    // The radius follows the allocated tile size rather than icon-size,
    // because the hover render scale enlarges icon-size beyond the tile.
    _queueStyleSize(size) {
        if (size === this._styleSize || this._styleLaterId)
            return;

        this._styleLaterId = global.compositor.get_laters().add(
            Meta.LaterType.BEFORE_REDRAW,
            () => {
                this._styleLaterId = 0;
                this._styleSize = Math.round(Math.min(this.width, this.height));
                this._syncStyle();
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    _syncStyle() {
        const {background, border} = this._appearance;
        const size = this._styleSize || this._iconSize;
        this.set_style(
            `border-radius: ${Math.round(size * RADIUS_RATIO)}px;` +
            ` background-color: ${background};` +
            ` border: 1px solid ${border};`
        );
    }
});
