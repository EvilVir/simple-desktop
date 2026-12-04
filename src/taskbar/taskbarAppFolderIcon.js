// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Cairo from 'gi://cairo';
import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import Gdk from 'gi://Gdk';
import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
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
const FALLBACK_ICON_NAME = 'application-x-executable';
const MASK_ICON_SIZE = 128;
const OPAQUE_ALPHA = 128;
const FAN_VISIBLE_TARGET = 0.4;
const FAN_SPREAD_STEPS = 25;
const FAN_SPREAD_STEP = 0.05;
const FULL_MASK = {n: 1, cells: new Uint8Array([1]), points: null};

function slot(app, x, y, size, rotationZ = 0) {
    return {app, x, y, size, rotationZ};
}

// Rear icons of a fan are moved further from the front one until enough of
// their opaque pixels stay uncovered, so full-bleed round icons stay visible
// while icons with transparent margins keep the compact fan.
function fanSlots(count, masks) {
    if (count < 2)
        return [slot(0, 0, 0, 1)];

    const build = spread => count < 3
        ? [
            slot(1, 0, 0, 1, -10),
            slot(0, 0.2 * spread, 0.14 * spread, 1, 10),
        ]
        : [
            slot(2, 0.31 * spread, -0.23 * spread, 0.82, 10),
            slot(1, -0.13 * spread, -0.23 * spread, 0.82, -10),
            slot(0, 0, 0, 1),
        ];
    let best = null;
    let bestVisible = -1;
    for (let step = 0; step < FAN_SPREAD_STEPS; step++) {
        const slots = build(1 + step * FAN_SPREAD_STEP);
        let visible = 1;
        for (let index = 0; index < slots.length - 1; index++)
            visible = Math.min(visible, visibleFraction(slots, index, masks));
        if (visible > bestVisible) {
            best = slots;
            bestVisible = visible;
        }
        if (visible >= FAN_VISIBLE_TARGET)
            break;
    }
    return best;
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
                const position = 0.3 * (count - 1 - depth);
                slots.push(slot(depth, position, position, 1));
            }
            return slots;
        },
    },
    fan: {
        overlaps: true,
        maxApps: 3,
        slots: fanSlots,
    },
    'fan-pair': {
        overlaps: true,
        maxApps: 2,
        slots: (count, masks) => fanSlots(count, masks),
    },
    duo: {
        overlaps: true,
        maxApps: 2,
        slots: count => [
            slot(1, 0, 0, 1),
            slot(0, 0.5, 0.5, 1),
        ].slice(2 - count),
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

function pixbufMask(pixbuf) {
    const width = pixbuf.get_width();
    const height = pixbuf.get_height();
    const channels = pixbuf.get_n_channels();
    const stride = pixbuf.get_rowstride();
    const pixels = pixbuf.get_pixels();
    const hasAlpha = pixbuf.get_has_alpha();
    const n = Math.max(width, height);
    const offsetX = Math.floor((n - width) / 2);
    const offsetY = Math.floor((n - height) / 2);
    const cells = new Uint8Array(n * n);
    let opaque = 0;
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            if (hasAlpha && pixels[y * stride + x * channels + 3] < OPAQUE_ALPHA)
                continue;

            cells[(y + offsetY) * n + x + offsetX] = 1;
            opaque++;
        }
    }
    return opaque > 0 ? {n, cells, points: null} : FULL_MASK;
}

// The convex hull of the opaque cells follows from the outermost opaque cell
// of every row, so only those corners are needed to measure the silhouette.
function maskPoints(mask) {
    if (mask.points)
        return mask.points;

    const {n, cells} = mask;
    const points = [];
    for (let row = 0; row < n; row++) {
        let first = -1;
        let last = -1;
        for (let column = 0; column < n; column++) {
            if (!cells[row * n + column])
                continue;

            if (first < 0)
                first = column;
            last = column;
        }
        if (first < 0)
            continue;

        for (const y of [row, row + 1])
            points.push([first / n, y / n], [(last + 1) / n, y / n]);
    }
    mask.points = points;
    return points;
}

function rotatePoint(x, y, cos, sin) {
    return [x * cos - y * sin, x * sin + y * cos];
}

function slotAngle(iconSlot) {
    const angle = iconSlot.rotationZ * Math.PI / 180;
    return [Math.cos(angle), Math.sin(angle)];
}

// Share of the icon's opaque cells that no later slot, which is painted in
// front of it, covers.
function visibleFraction(slots, index, masks) {
    const rear = slots[index];
    const {n, cells} = masks[rear.app];
    const [cos, sin] = slotAngle(rear);
    const covers = slots.slice(index + 1).map(cover => {
        const [coverCos, coverSin] = slotAngle(cover);
        return {cover, cos: coverCos, sin: -coverSin, mask: masks[cover.app]};
    });
    const step = Math.max(1, n >> 5);
    let opaque = 0;
    let visible = 0;
    for (let row = 0; row < n; row += step) {
        for (let column = 0; column < n; column += step) {
            if (!cells[row * n + column])
                continue;

            opaque++;
            const [dx, dy] = rotatePoint(
                ((column + 0.5) / n - 0.5) * rear.size,
                ((row + 0.5) / n - 0.5) * rear.size,
                cos, sin
            );
            const worldX = rear.x + rear.size / 2 + dx;
            const worldY = rear.y + rear.size / 2 + dy;
            const covered = covers.some(front => {
                const [fx, fy] = rotatePoint(
                    worldX - front.cover.x - front.cover.size / 2,
                    worldY - front.cover.y - front.cover.size / 2,
                    front.cos, front.sin
                );
                const u = fx / front.cover.size + 0.5;
                const v = fy / front.cover.size + 0.5;
                if (u < 0 || v < 0 || u >= 1 || v >= 1)
                    return false;

                const frontCells = front.mask;
                return frontCells.cells[Math.floor(v * frontCells.n) * frontCells.n +
                    Math.floor(u * frontCells.n)] === 1;
            });
            if (!covered)
                visible++;
        }
    }
    return opaque > 0 ? visible / opaque : 1;
}

function slotPoints(iconSlot, mask) {
    const [cos, sin] = slotAngle(iconSlot);
    const pivotX = iconSlot.x + iconSlot.size / 2;
    const pivotY = iconSlot.y + iconSlot.size / 2;
    return maskPoints(mask).map(([u, v]) => {
        const [dx, dy] = rotatePoint(
            (u - 0.5) * iconSlot.size, (v - 0.5) * iconSlot.size, cos, sin
        );
        return [pivotX + dx, pivotY + dy];
    });
}

// Moves and scales the slots so the union of the opaque pixels of the drawn
// icons, rotated, is centred in the tile and fills the given extent.
function fitSlots(slots, masks, extent) {
    const points = slots.flatMap(iconSlot => slotPoints(iconSlot, masks[iconSlot.app]));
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

// The outline is composed on the CPU with Cairo so that the transparent gap
// does not depend on how a GPU driver handles offscreen alpha.
function loadIconPixbuf(theme, gicon, size, colors) {
    const flags = St.IconLookupFlags.FORCE_SIZE;
    const lookups = [];
    if (gicon && !(gicon instanceof Gio.BytesIcon))
        lookups.push(() => theme.lookup_by_gicon_for_scale(gicon, size, 1, flags));
    lookups.push(() => theme.lookup_icon_for_scale(FALLBACK_ICON_NAME, size, 1, flags));
    for (const lookup of lookups) {
        try {
            const info = lookup();
            // load_icon() leaves symbolic icons black; St.Icon recolours them. Without
            // colours the pixbuf is only used for its alpha.
            const pixbuf = colors && info?.is_symbolic()
                ? info.load_symbolic(colors)[0]
                : info?.load_icon();
            if (pixbuf)
                return pixbuf;
        } catch {
            // Try the next source.
        }
    }
    return null;
}

function loadBytesPixbuf(gicon, size) {
    try {
        const [stream] = gicon.load(size, null);
        return GdkPixbuf.Pixbuf.new_from_stream_at_scale(stream, size, size, true, null);
    } catch {
        return null;
    }
}

// Cairo cannot threshold, so the near-binary alpha mask is built from the
// pixels: soft shadows below half alpha are ignored and the silhouette
// saturates, which keeps overlapping offset samples from compounding.
function maskSurface(pixbuf) {
    const width = pixbuf.get_width();
    const height = pixbuf.get_height();
    const channels = pixbuf.get_n_channels();
    const stride = pixbuf.get_rowstride();
    const pixels = pixbuf.get_pixels();
    const hasAlpha = pixbuf.get_has_alpha();
    const mask = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const alpha = hasAlpha ? pixels[y * stride + x * channels + 3] / 255 : 1;
            mask[(y * width + x) * 4 + 3] = Math.max(0, Math.min(1, (alpha - 0.5) * 4)) * 255;
        }
    }
    const maskPixbuf = GdkPixbuf.Pixbuf.new_from_bytes(
        GLib.Bytes.new(mask), GdkPixbuf.Colorspace.RGB, true, 8, width, height, width * 4
    );
    const surface = new Cairo.ImageSurface(Cairo.Format.ARGB32, width, height);
    const context = new Cairo.Context(surface);
    Gdk.cairo_set_source_pixbuf(context, maskPixbuf, 0, 0);
    context.paint();
    context.$dispose();
    return surface;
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
        this._cutoutZoom = 1;
        this._cutoutOrigin = null;
        this._cutoutSurface = null;
        this._cutoutSources = [];
        this._iconTheme = null;
        this._masks = new Map();
        this._cutoutIdleId = 0;
        this._styleSize = 0;
        this._styleLaterId = 0;
        this.connectObject('resource-scale-changed', () => this._queueCutout(), this);
        this.connect('destroy', () => {
            St.TextureCache.get_default().disconnectObject(this);
            this._dropCutoutSurface();
            this._cutoutSources = [];
            this._iconTheme = null;
            this._masks.clear();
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
        const pixelScale = this.get_resource_scale();
        for (let index = 0; index < this._icons.length; index++) {
            const iconSlot = this._slots[index];
            const icon = this._icons[index];
            const x = offsetX + iconSlot.x * size;
            const y = offsetY + iconSlot.y * size;
            const extent = Math.max(1, iconSlot.size * size);
            // Rounding a tilted icon's allocation can push its corners past the tile.
            const snap = iconSlot.rotationZ
                ? value => value
                : value => Math.round(value * pixelScale) / pixelScale;
            icon.allocate(new Clutter.ActorBox({
                x1: snap(x),
                y1: snap(y),
                x2: snap(x + extent),
                y2: snap(y + extent),
            }));
        }

        if (this._cutoutLayer && size > 0) {
            // The hover render scale enlarges icon-size beyond the tile. The layer is
            // allocated at that resolution and scaled back down so the zoomed icons stay sharp.
            const themeScale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
            const zoom = Math.max(1, this._iconSize * themeScale / size);
            this._cutoutLayer.set_pivot_point(0, 0);
            this._cutoutLayer.set_scale(1 / zoom, 1 / zoom);
            this._cutoutLayer.allocate(new Clutter.ActorBox({
                x1: offsetX,
                y1: offsetY,
                x2: offsetX + size * zoom,
                y2: offsetY + size * zoom,
            }));
            this._cutoutOrigin = {x1: offsetX, y1: offsetY};
            if (size !== this._cutoutSize || zoom !== this._cutoutZoom) {
                this._cutoutSize = size;
                this._cutoutZoom = zoom;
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
        this._cutoutZoom = 1;
        this._dropCutoutSurface();
        this._cutoutSources = [];
        St.TextureCache.get_default().disconnectObject(this);
        const layout = this._layout();
        const count = Math.min(this._apps.length, layout.maxApps);
        const masks = this._apps.slice(0, count).map(app => this._appMask(app));
        this._slots = count > 0
            ? fitSlots(layout.slots(count, masks), masks, 1 - 2 * this._appearance.padding)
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

        St.TextureCache.get_default().connectObject('icon-theme-changed', () => {
            this._iconTheme = null;
            this._masks.clear();
            this._rebuild();
        }, this);

        if (this._appearance.cutout && layout.overlaps && count > 1) {
            this._cutoutLayer = new St.DrawingArea();
            this._cutoutLayer.connect('repaint', area => this._paintCutout(area));
            this.add_child(this._cutoutLayer);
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

    _appMask(app) {
        let mask = this._masks.get(app);
        if (mask)
            return mask;

        this._iconTheme ??= new St.IconTheme();
        const gicon = app.get_icon();
        let pixbuf = gicon instanceof Gio.BytesIcon
            ? loadBytesPixbuf(gicon, MASK_ICON_SIZE)
            : null;
        pixbuf ??= loadIconPixbuf(this._iconTheme, gicon, MASK_ICON_SIZE, null);
        mask = pixbuf ? pixbufMask(pixbuf) : FULL_MASK;
        this._masks.set(app, mask);
        return mask;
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

    _dropCutoutSurface() {
        this._cutoutSurface?.finish();
        this._cutoutSurface = null;
    }

    _paintCutout(area) {
        const surface = this._cutoutSurface;
        const context = area.get_context();
        if (surface) {
            const [width] = area.get_surface_size();
            const ratio = width / surface.getWidth();
            context.scale(ratio, ratio);
            context.setSourceSurface(surface, 0, 0);
            context.paint();
        }
        context.$dispose();
    }

    _cutoutSource(index, extent) {
        const size = Math.max(1, Math.round(extent));
        const cached = this._cutoutSources[index];
        if (cached?.size === size)
            return cached;

        this._iconTheme ??= new St.IconTheme();
        const gicon = this._apps[this._slots[index].app].get_icon();
        let pixbuf = gicon instanceof Gio.BytesIcon
            ? loadBytesPixbuf(gicon, size)
            : null;
        pixbuf ??= loadIconPixbuf(
            this._iconTheme, gicon, size, this.get_theme_node().get_icon_colors()
        );
        const source = pixbuf
            ? {size, pixbuf, mask: maskSurface(pixbuf)}
            : null;
        this._cutoutSources[index] = source;
        return source;
    }

    _renderCutout() {
        const themeScale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        const scale = this.get_resource_scale() * this._cutoutZoom;
        const pixels = Math.ceil(this._cutoutSize * scale);
        const offsets = outlineOffsets(this._appearance.cutoutWidth * themeScale, scale);
        const surface = new Cairo.ImageSurface(Cairo.Format.ARGB32, pixels, pixels);
        const context = new Cairo.Context(surface);
        const [tileX, tileY] = [this._cutoutOrigin.x1, this._cutoutOrigin.y1];

        for (let index = 0; index < this._icons.length; index++) {
            const box = this._icons[index].get_allocation_box();
            const extent = Math.min(box.get_width(), box.get_height()) * scale;
            const source = this._cutoutSource(index, extent);
            if (!source) {
                context.$dispose();
                surface.finish();
                return;
            }

            const {pixbuf, mask} = source;
            const width = pixbuf.get_width();
            const height = pixbuf.get_height();
            const ratio = extent / Math.max(width, height);
            const centerX = ((box.x1 + box.x2) / 2 - tileX) * scale;
            const centerY = ((box.y1 + box.y2) / 2 - tileY) * scale;
            const angle = this._slots[index].rotationZ * Math.PI / 180;

            if (index > 0) {
                // Erase the dilated alpha only from the layers behind this icon.
                context.setOperator(Cairo.Operator.DEST_OUT);
                for (let offset = 0; offset < offsets.length; offset += 2) {
                    context.save();
                    context.translate(
                        centerX + offsets[offset] * scale,
                        centerY + offsets[offset + 1] * scale
                    );
                    context.rotate(angle);
                    context.scale(ratio, ratio);
                    context.setSourceSurface(mask, -width / 2, -height / 2);
                    context.paint();
                    context.restore();
                }
                context.setOperator(Cairo.Operator.OVER);
            }

            context.save();
            context.translate(centerX, centerY);
            context.rotate(angle);
            context.scale(ratio, ratio);
            Gdk.cairo_set_source_pixbuf(context, pixbuf, -width / 2, -height / 2);
            context.paint();
            context.restore();
        }
        context.$dispose();

        this._dropCutoutSurface();
        this._cutoutSurface = surface;
        this._cutoutLayer.queue_repaint();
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
