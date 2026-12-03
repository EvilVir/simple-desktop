// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import St from 'gi://St';

export const APP_FOLDER_ICON_SETTING_KEYS = [
    'app-folder-icon-style',
    'app-folder-icon-padding',
    'app-folder-icon-cutout',
    'app-folder-icon-cutout-width',
    'app-folder-icon-background-color',
    'app-folder-icon-background-transparency',
    'app-folder-icon-border-color',
    'app-folder-icon-border-transparency',
];

const RADIUS_RATIO = 0.22;
const BADGE_HEIGHT_RATIO = 0.4;
const BADGE_INSET_RATIO = 0.02;
const BADGE_FONT_RATIO = 0.26;
const BADGE_MINIMUM_FONT_SIZE = 6;

function slot(app, x, y, size, rotationZ = 0) {
    return {app, x, y, size, rotationZ};
}

function fanPairSlots() {
    return [
        slot(1, 0, 0, 1, -10),
        slot(0, 0.2, 0.14, 1, 10),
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
        overlaps: true,
        maxApps: 4,
        slots: count => {
            const slots = [];
            for (let depth = count - 1; depth >= 0; depth--) {
                const fraction = count > 1 ? depth / (count - 1) : 0;
                const position = 0.36 - 0.3 * fraction;
                slots.push(slot(depth, position, position, 0.58 - 0.18 * fraction));
            }
            return slots;
        },
    },
    fan: {
        overlaps: true,
        maxApps: 3,
        slots: count => count < 3
            ? fanPairSlots()
            : [
                slot(2, 0.31, -0.23, 0.82, 10),
                slot(1, -0.13, -0.23, 0.82, -10),
                slot(0, 0, 0, 1),
            ],
    },
    'fan-pair': {
        overlaps: true,
        maxApps: 2,
        slots: () => fanPairSlots(),
    },
    row: {
        overlaps: true,
        maxApps: 3,
        slots: count => count < 3
            ? [slot(1, 0.55, 0, 1), slot(0, 0, 0, 1)]
            : [
                slot(2, 1.44, 0, 1),
                slot(1, 0.72, 0, 1),
                slot(0, 0, 0, 1),
            ],
    },
    duo: {
        overlaps: true,
        maxApps: 2,
        slots: () => [
            slot(1, 0.08, 0.08, 0.5),
            slot(0, 0.32, 0.32, 0.6),
        ],
    },
    center: {
        overlaps: true,
        maxApps: 5,
        slots: count => [
            slot(4, 0.25, 0.56, 0.5),
            slot(3, 0.25, -0.06, 0.5),
            slot(2, 0.62, 0.42, 0.5),
            slot(1, -0.12, 0.08, 0.5),
            slot(0, 0.15, 0.15, 0.7),
        ].slice(5 - count),
    },
    lead: {
        maxApps: 1,
        badge: true,
        slots: () => [slot(0, 0, 0, 1)],
    },
    first: {
        maxApps: 1,
        slots: () => [slot(0, 0, 0, 1)],
    },
};

function slotCorners(iconSlot) {
    const {x, y, size} = iconSlot;
    const corners = [[x, y], [x + size, y], [x, y + size], [x + size, y + size]];
    if (!iconSlot.rotationZ)
        return corners;

    const angle = iconSlot.rotationZ * Math.PI / 180;
    const pivotX = x + size / 2;
    const pivotY = y + size / 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    return corners.map(([px, py]) => [
        pivotX + (px - pivotX) * cos - (py - pivotY) * sin,
        pivotY + (px - pivotX) * sin + (py - pivotY) * cos,
    ]);
}

// Moves and scales the slots so the union of the drawn icons, rotated, is
// centred in the tile and fills the given extent.
function fitSlots(slots, extent) {
    const points = slots.flatMap(slotCorners);
    const xs = points.map(([x]) => x);
    const ys = points.map(([, y]) => y);
    const [left, right] = [Math.min(...xs), Math.max(...xs)];
    const [top, bottom] = [Math.min(...ys), Math.max(...ys)];
    const scale = extent / Math.max(right - left, bottom - top);
    const centerX = (left + right) / 2;
    const centerY = (top + bottom) / 2;
    return slots.map(iconSlot => ({
        ...iconSlot,
        x: 0.5 + (iconSlot.x - centerX) * scale,
        y: 0.5 + (iconSlot.y - centerY) * scale,
        size: iconSlot.size * scale,
    }));
}

function outlineOffsets(radius, devicePixels) {
    const offsets = [0, 0];
    const outer = Math.min(32, Math.max(8, Math.ceil(2 * Math.PI * radius * devicePixels)));
    for (const [distance, samples] of [[radius / 2, outer / 2], [radius, outer]]) {
        for (let sample = 0; sample < samples; sample++) {
            const angle = 2 * Math.PI * sample / samples;
            offsets.push(Math.cos(angle) * distance, Math.sin(angle) * distance);
        }
    }
    return offsets;
}

function rgba(value, transparency) {
    const [parsed, color] = Cogl.Color.from_string(value);
    if (!parsed)
        return 'transparent';

    const alpha = color.alpha / 255 * (100 - transparency) / 100;
    return `rgba(${color.red}, ${color.green}, ${color.blue}, ${alpha.toFixed(3)})`;
}

export function appFolderIconAppearance(settings) {
    return {
        style: settings.get_string('app-folder-icon-style'),
        padding: settings.get_int('app-folder-icon-padding') / 100,
        cutout: settings.get_boolean('app-folder-icon-cutout'),
        cutoutWidth: settings.get_double('app-folder-icon-cutout-width'),
        background: rgba(
            settings.get_string('app-folder-icon-background-color'),
            settings.get_int('app-folder-icon-background-transparency')
        ),
        border: rgba(
            settings.get_string('app-folder-icon-border-color'),
            settings.get_int('app-folder-icon-border-transparency')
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
        this._cutoutLayer = null;
        this._cutoutSize = 0;
        this._cutoutIdleId = 0;
        this._styleSize = 0;
        this._styleLaterId = 0;
        this.connectObject('resource-scale-changed', () => this._queueCutout(), this);
        this.connect('destroy', () => {
            if (this._cutoutIdleId)
                GLib.source_remove(this._cutoutIdleId);
            this._cutoutIdleId = 0;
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
        this._queueCutout();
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
        const layoutChanged = appearance.style !== this._appearance.style ||
            appearance.padding !== this._appearance.padding ||
            appearance.cutout !== this._appearance.cutout;
        const outlineChanged = appearance.cutoutWidth !== this._appearance.cutoutWidth;
        this._appearance = appearance;
        this._syncStyle();
        if (layoutChanged)
            this._rebuild();
        else if (outlineChanged)
            this._queueCutout();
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
            let x = offsetX + iconSlot.x * size;
            let y = offsetY + iconSlot.y * size;
            let extent = iconSlot.size * size;
            // Rounding a tilted icon's allocation can push its corners past the tile.
            if (!iconSlot.rotationZ) {
                x = Math.round(x);
                y = Math.round(y);
                extent = Math.round(extent);
            }
            extent = Math.max(1, extent);
            icon.allocate(new Clutter.ActorBox({
                x1: x,
                y1: y,
                x2: x + extent,
                y2: y + extent,
            }));
        }

        if (this._cutoutLayer && size > 0) {
            this._cutoutLayer.allocate(new Clutter.ActorBox({
                x1: offsetX,
                y1: offsetY,
                x2: offsetX + size,
                y2: offsetY + size,
            }));
            if (size !== this._cutoutSize) {
                this._cutoutSize = size;
                this._queueCutout();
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
        this._cutoutLayer = null;
        this._cutoutSize = 0;
        const layout = this._layout();
        const count = Math.min(this._apps.length, layout.maxApps);
        this._slots = count > 0
            ? fitSlots(layout.slots(count), 1 - 2 * this._appearance.padding)
            : [];
        for (const iconSlot of this._slots) {
            const icon = this._apps[iconSlot.app].create_icon_texture(
                this._slotIconSize(iconSlot)
            );
            if (iconSlot.rotationZ) {
                icon.set_pivot_point(0.5, 0.5);
                icon.rotation_angle_z = iconSlot.rotationZ;
            }
            this.add_child(icon);
            this._icons.push(icon);
        }

        if (this._appearance.cutout && layout.overlaps && count > 1) {
            this._cutoutLayer = new Clutter.Actor();
            this.add_child(this._cutoutLayer);
            for (const icon of this._icons) {
                const watchTexture = child => {
                    child.connectObject('notify::content', () => this._queueCutout(), this);
                };
                icon.connectObject(
                    'notify::content', () => this._queueCutout(),
                    'child-added', (_, child) => {
                        watchTexture(child);
                        this._queueCutout();
                    },
                    this
                );
                const child = icon.get_first_child();
                if (child)
                    watchTexture(child);
            }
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

    _queueCutout() {
        if (!this._cutoutLayer || !this._cutoutSize || this._cutoutIdleId)
            return;

        this._cutoutIdleId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._cutoutIdleId = 0;
            if (this._cutoutLayer && this._cutoutSize)
                this._renderCutout();
            return GLib.SOURCE_REMOVE;
        });
    }

    _renderCutout() {
        // St resolves the live icon textures, including symbolic colors and fallbacks.
        const sources = this._icons.map(icon => {
            const content = icon.get_content() ?? icon.get_first_child()?.get_content();
            return content?.get_texture?.();
        });
        if (sources.some(texture => !texture))
            return;

        const stage = global.stage;
        const context = stage.get_context().get_backend().get_cogl_context();
        const scale = this.get_resource_scale();
        const themeScale = St.ThemeContext.get_for_stage(stage).scale_factor;
        const size = this._cutoutSize;
        const resolution = Math.ceil(Math.max(size, this._iconSize * themeScale) * scale);
        const width = this._appearance.cutoutWidth;
        const offsets = outlineOffsets(width * themeScale, scale);
        const texture = Cogl.Texture2D.new_with_size(context, resolution, resolution);
        const frame = Cogl.Offscreen.new_with_texture(texture);
        frame.allocate();
        frame.orthographic(0, 0, size, size, -1, 1);
        frame.clear4f(Cogl.BufferBit.COLOR, 0, 0, 0, 0);
        const paint = Cogl.Pipeline.new(context);
        const erase = Cogl.Pipeline.new(context);
        erase.set_blend('RGBA = ADD (SRC_COLOR * 0, DST_COLOR * (1-SRC_COLOR[A]))');
        // Turn the icon alpha into a near-binary mask (soft shadows below ~0.5 are ignored and
        // the visible silhouette saturates) so that overlapping offset samples do not compound.
        erase.set_layer_combine(0, 'RGBA = ADD_SIGNED (TEXTURE, CONSTANT)');
        erase.set_layer_combine_constant(0, Cogl.Color.from_string('rgba(0,0,0,0)')[1]);
        erase.set_layer_combine(1, 'RGBA = ADD (PREVIOUS, PREVIOUS)');
        erase.set_layer_combine(2, 'RGBA = ADD (PREVIOUS, PREVIOUS)');

        const tile = this._cutoutLayer.get_allocation_box();
        for (const [index, source] of sources.entries()) {
            const box = this._icons[index].get_allocation_box();
            const rotation = this._slots[index].rotationZ;
            const extent = Math.min(box.get_width(), box.get_height());
            const ratio = extent / Math.max(source.get_width(), source.get_height());
            const halfWidth = source.get_width() * ratio / 2;
            const halfHeight = source.get_height() * ratio / 2;
            const centerX = (box.x1 + box.x2) / 2 - tile.x1;
            const centerY = (box.y1 + box.y2) / 2 - tile.y1;

            frame.push_matrix();
            frame.translate(centerX, centerY, 0);
            frame.rotate(rotation, 0, 0, 1);
            if (index > 0) {
                // Erase the dilated alpha only from the offscreen layers behind this icon.
                erase.set_layer_texture(0, source);
                const rectangles = [];
                for (let offset = 0; offset < offsets.length; offset += 2) {
                    const x = offsets[offset];
                    const y = offsets[offset + 1];
                    rectangles.push(x - halfWidth, y - halfHeight, x + halfWidth, y + halfHeight);
                }
                frame.draw_rectangles(erase, rectangles, rectangles.length / 4);
            }

            paint.set_layer_texture(0, source);
            frame.draw_rectangle(paint, -halfWidth, -halfHeight, halfWidth, halfHeight);
            frame.pop_matrix();
        }

        this._cutoutLayer.set_content(Clutter.TextureContent.new_from_texture(texture, null));
        for (const icon of this._icons)
            icon.opacity = 0;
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
