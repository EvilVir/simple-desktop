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

import {folderIconContentExtent} from '../shared/folderIconStyles.js';
import {readGradient} from '../shared/gradientAngle.js';
import {syncLayerShadow} from '../shared/styleEffectPaint.js';
import {syncSurfaceGradient} from '../shared/gradientPaint.js';
import {parseColor} from '../shared/surfaceStyle.js';
import {gradientBackgroundStyle} from '../shared/gradientStyle.js';
import {themedKey, withThemedSiblings} from '../shared/themedKeys.js';
import {EXTRA_FOLDER_LAYOUTS} from '../shared/taskbarAppFolderLayouts.js';

export const APP_FOLDER_ICON_SETTING_KEYS = withThemedSiblings([
    'app-folder-icon-style',
    'app-folder-icon-custom-icon',
    'app-folder-icon-hover-motion',
    'app-folder-icon-padding',
    'app-folder-icon-cutout',
    'app-folder-icon-cutout-width',
    'app-folder-icon-inactive-style',
    'app-folder-icon-inactive-opacity',
    'app-folder-icon-reorder',
    'app-folder-icon-background-color',
    'app-folder-icon-background-transparency',
    'app-folder-icon-gradient-enabled',
    'app-folder-icon-gradient-color',
    'app-folder-icon-gradient-direction',
    'app-folder-icon-gradient-angle',
    'app-folder-icon-gradient-midpoint',
    'app-folder-icon-border-color',
    'app-folder-icon-border-transparency',
    'app-folder-icon-border-width',
]);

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
const INACTIVE_EFFECT = 'simple-taskbar-inactive-desaturate';
const FULL_MASK = {n: 1, cells: new Uint8Array([1]), points: null, distance: null};
const GAP_SPREAD_STEPS = 80;
const GAP_SPREAD_STEP = 0.05;
const GAP_VISIBLE_TOLERANCE = 0.01;
const GAP_MINIMUM_SCALE = 0.5;
const HOVER_DURATION = 200;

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
    custom: {
        maxApps: 1,
        slots: () => [slot(0, 0, 0, 1)],
    },
    ...EXTRA_FOLDER_LAYOUTS,
};

// A folder's own icon is an icon name of the theme or the path of an image.
function customIconGicon(icon) {
    if (!icon)
        return null;

    return icon.startsWith('/')
        ? new Gio.FileIcon({file: Gio.File.new_for_path(icon)})
        : new Gio.ThemedIcon({name: icon});
}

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
    return opaque > 0 ? {n, cells, points: null, distance: null} : FULL_MASK;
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

// Distance of every cell to the nearest opaque cell, in cells.
function maskDistance(mask) {
    if (mask.distance)
        return mask.distance;

    const {n, cells} = mask;
    const distance = new Float32Array(n * n);
    for (let index = 0; index < n * n; index++)
        distance[index] = cells[index] ? 0 : n;

    const relax = (row, column, nextRow, nextColumn, cost) => {
        if (nextRow < 0 || nextColumn < 0 || nextRow >= n || nextColumn >= n)
            return;

        const candidate = distance[nextRow * n + nextColumn] + cost;
        if (candidate < distance[row * n + column])
            distance[row * n + column] = candidate;
    };
    for (let row = 0; row < n; row++) {
        for (let column = 0; column < n; column++) {
            relax(row, column, row, column - 1, 1);
            relax(row, column, row - 1, column, 1);
            relax(row, column, row - 1, column - 1, Math.SQRT2);
            relax(row, column, row - 1, column + 1, Math.SQRT2);
        }
    }
    for (let row = n - 1; row >= 0; row--) {
        for (let column = n - 1; column >= 0; column--) {
            relax(row, column, row, column + 1, 1);
            relax(row, column, row + 1, column, 1);
            relax(row, column, row + 1, column + 1, Math.SQRT2);
            relax(row, column, row + 1, column - 1, Math.SQRT2);
        }
    }
    mask.distance = distance;
    return distance;
}

function rotatePoint(x, y, cos, sin) {
    return [x * cos - y * sin, x * sin + y * cos];
}

function slotAngle(iconSlot) {
    const angle = iconSlot.rotationZ * Math.PI / 180;
    return [Math.cos(angle), Math.sin(angle)];
}

// Share of the icon's opaque cells that no later slot, which is painted in
// front of it, covers. With a gap the cells within that distance of an
// opaque cell of a later slot count as covered too.
function visibleFraction(slots, index, masks, gap = 0) {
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
                const frontCells = front.mask;
                if (gap > 0) {
                    const reach = gap / front.cover.size;
                    const clampedU = Math.min(Math.max(u, 0), 1 - 1 / frontCells.n);
                    const clampedV = Math.min(Math.max(v, 0), 1 - 1 / frontCells.n);
                    const inside = maskDistance(frontCells)[Math.floor(clampedV * frontCells.n) *
                        frontCells.n + Math.floor(clampedU * frontCells.n)] / frontCells.n;
                    return inside + Math.hypot(u - clampedU, v - clampedV) <= reach;
                }

                if (u < 0 || v < 0 || u >= 1 || v >= 1)
                    return false;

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

// The outline gap is added to the spacing instead of being cut out of icons
// that are already mostly covered: the rear icons move away from the front
// one until, after the gap is cut, each shows at least as much of itself as
// it does without an outline. The icons never shrink below a fixed share of
// their size without an outline; a gap too wide for that is narrowed instead.
function fitSlotsWithGap(slots, masks, extent, gap) {
    const target = slots.slice(0, -1).map((_, index) => visibleFraction(slots, index, masks));
    const front = slots[slots.length - 1];
    const frontX = front.x + front.size / 2;
    const frontY = front.y + front.size / 2;
    const margin = (candidate, width) => {
        let score = Infinity;
        for (let index = 0; index < candidate.length - 1; index++) {
            score = Math.min(score,
                visibleFraction(candidate, index, masks, width) - target[index]);
        }
        return score;
    };
    let fitted = null;
    let baseScale = 0;
    for (let step = 0; step <= GAP_SPREAD_STEPS; step++) {
        const spread = 1 + step * GAP_SPREAD_STEP;
        const candidate = fitSlots(slots.map((iconSlot, index) => index === slots.length - 1
            ? iconSlot
            : {
                ...iconSlot,
                x: frontX + (iconSlot.x + iconSlot.size / 2 - frontX) * spread - iconSlot.size / 2,
                y: frontY + (iconSlot.y + iconSlot.size / 2 - frontY) * spread - iconSlot.size / 2,
            }), masks, extent);
        const scale = candidate[0].size / slots[0].size;
        baseScale ||= scale;
        if (fitted && scale < baseScale * GAP_MINIMUM_SCALE)
            break;

        fitted = candidate;
        if (margin(candidate, gap) >= -GAP_VISIBLE_TOLERANCE)
            return {slots: candidate, gap};
    }

    let low = 0;
    let high = gap;
    for (let round = 0; round < 7; round++) {
        const middle = (low + high) / 2;
        if (margin(fitted, middle) >= -GAP_VISIBLE_TOLERANCE)
            low = middle;
        else
            high = middle;
    }
    return {slots: fitted, gap: low};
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

function pixbufAlpha(pixbuf) {
    const width = pixbuf.get_width();
    const height = pixbuf.get_height();
    const channels = pixbuf.get_n_channels();
    const stride = pixbuf.get_rowstride();
    const pixels = pixbuf.get_pixels();
    const alpha = new Uint8Array(width * height);
    if (!pixbuf.get_has_alpha()) {
        alpha.fill(255);
        return alpha;
    }

    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++)
            alpha[y * width + x] = pixels[y * stride + x * channels + 3];
    }
    return alpha;
}

function sampleAlpha(alpha, width, height, x, y) {
    const left = Math.floor(x);
    const top = Math.floor(y);
    const fx = x - left;
    const fy = y - top;
    const at = (column, row) => column < 0 || row < 0 || column >= width || row >= height
        ? 0
        : alpha[row * width + column];
    return (at(left, top) * (1 - fx) + at(left + 1, top) * fx) * (1 - fy) +
        (at(left, top + 1) * (1 - fx) + at(left + 1, top + 1) * fx) * fy;
}

// Felzenszwalb and Huttenlocher's exact squared Euclidean distance transform,
// run in place over one row or column of `values`.
function distanceLine(values, start, step, count, hull, bounds, scratch) {
    const parabola = index => values[start + index * step] + index * index;
    let last = 0;
    hull[0] = 0;
    bounds[0] = -Infinity;
    bounds[1] = Infinity;
    for (let q = 1; q < count; q++) {
        let cross = (parabola(q) - parabola(hull[last])) / (2 * q - 2 * hull[last]);
        while (cross <= bounds[last]) {
            last--;
            cross = (parabola(q) - parabola(hull[last])) / (2 * q - 2 * hull[last]);
        }
        last++;
        hull[last] = q;
        bounds[last] = cross;
        bounds[last + 1] = Infinity;
    }
    let slot = 0;
    for (let q = 0; q < count; q++) {
        while (bounds[slot + 1] < q)
            slot++;
        const p = hull[slot];
        scratch[q] = (q - p) * (q - p) + values[start + p * step];
    }
    for (let q = 0; q < count; q++)
        values[start + q * step] = scratch[q];
}

// Returns the opaque silhouette of a placed icon grown by `radius` device
// pixels as a true round dilation, with a one pixel anti-aliased edge.
function dilatedSilhouette(source, placement, radius, limit) {
    const {alpha, width, height} = source;
    const {centerX, centerY, ratio, angle} = placement;
    const reach = Math.hypot(width, height) * ratio / 2 + radius + 2;
    const x0 = Math.max(0, Math.floor(centerX - reach));
    const y0 = Math.max(0, Math.floor(centerY - reach));
    const columns = Math.min(limit, Math.ceil(centerX + reach)) - x0;
    const rows = Math.min(limit, Math.ceil(centerY + reach)) - y0;
    if (columns <= 0 || rows <= 0)
        return null;

    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const squared = new Float64Array(columns * rows);
    for (let row = 0; row < rows; row++) {
        for (let column = 0; column < columns; column++) {
            const dx = x0 + column + 0.5 - centerX;
            const dy = y0 + row + 0.5 - centerY;
            const u = (dx * cos + dy * sin) / ratio + width / 2 - 0.5;
            const v = (dy * cos - dx * sin) / ratio + height / 2 - 0.5;
            squared[row * columns + column] =
                sampleAlpha(alpha, width, height, u, v) >= OPAQUE_ALPHA ? 0 : 1e20;
        }
    }

    const longest = Math.max(columns, rows);
    const hull = new Int32Array(longest);
    const bounds = new Float64Array(longest + 1);
    const scratch = new Float64Array(longest);
    for (let row = 0; row < rows; row++)
        distanceLine(squared, row * columns, 1, columns, hull, bounds, scratch);
    for (let column = 0; column < columns; column++)
        distanceLine(squared, column, columns, rows, hull, bounds, scratch);

    const bytes = new Uint8Array(columns * rows * 4);
    for (let index = 0; index < squared.length; index++) {
        const coverage = Math.min(1, Math.max(0, radius + 1 - Math.sqrt(squared[index])));
        bytes[index * 4 + 3] = Math.round(coverage * 255);
    }
    const pixbuf = GdkPixbuf.Pixbuf.new_from_bytes(
        GLib.Bytes.new(bytes), GdkPixbuf.Colorspace.RGB, true, 8, columns, rows, columns * 4
    );
    return {pixbuf, x: x0, y: y0};
}

// Same luminance weights as Clutter.DesaturateEffect, so both render paths agree.
function grayPixbuf(pixbuf) {
    const width = pixbuf.get_width();
    const height = pixbuf.get_height();
    const channels = pixbuf.get_n_channels();
    const stride = pixbuf.get_rowstride();
    const pixels = pixbuf.get_pixels();
    const hasAlpha = pixbuf.get_has_alpha();
    const bytes = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const at = y * stride + x * channels;
            const out = (y * width + x) * 4;
            const value = Math.round(
                0.299 * pixels[at] + 0.587 * pixels[at + 1] + 0.114 * pixels[at + 2]
            );
            bytes[out] = bytes[out + 1] = bytes[out + 2] = value;
            bytes[out + 3] = hasAlpha ? pixels[at + 3] : 255;
        }
    }
    return GdkPixbuf.Pixbuf.new_from_bytes(
        GLib.Bytes.new(bytes), GdkPixbuf.Colorspace.RGB, true, 8, width, height, width * 4
    );
}

function rgba(value, transparency) {
    const [parsed, color] = Cogl.Color.from_string(value);
    if (!parsed)
        return 'transparent';

    const alpha = color.alpha / 255 * (100 - transparency) / 100;
    return `rgba(${color.red}, ${color.green}, ${color.blue}, ${alpha.toFixed(3)})`;
}

// The colors are the values of the theme of the panel.
export function appFolderIconAppearance(settings, light) {
    const key = name => themedKey(name, light);
    const transparency = settings.get_int(key('app-folder-icon-background-transparency'));
    const start = rgba(
        settings.get_string(key('app-folder-icon-background-color')),
        transparency
    );
    const gradientColor = settings.get_string(key('app-folder-icon-gradient-color'));
    const [gradientParsed] = Cogl.Color.from_string(gradientColor);
    const gradientEnabled = settings.get_boolean(key('app-folder-icon-gradient-enabled')) && gradientParsed;
    const directionKey = key('app-folder-icon-gradient-direction');
    const end = gradientEnabled ? rgba(gradientColor, transparency) : null;
    return {
        gradient: gradientEnabled ? {
            start: parseColor(start), end: parseColor(end), gradient: readGradient(settings, directionKey),
        } : null,
        style: settings.get_string('app-folder-icon-style'),
        customIcon: settings.get_string('app-folder-icon-custom-icon'),
        hoverMotion: settings.get_string('app-folder-icon-hover-motion'),
        padding: settings.get_int('app-folder-icon-padding'),
        cutout: settings.get_boolean('app-folder-icon-cutout'),
        cutoutWidth: settings.get_double('app-folder-icon-cutout-width'),
        inactiveStyle: settings.get_string('app-folder-icon-inactive-style'),
        inactiveOpacity: settings.get_int('app-folder-icon-inactive-opacity') / 100,
        reorder: settings.get_boolean('app-folder-icon-reorder'),
        backgroundStyle: gradientEnabled
            ? gradientBackgroundStyle(settings.get_string(directionKey), start, end).trimEnd()
            : `background-color: ${start};`,
        border: rgba(
            settings.get_string(key('app-folder-icon-border-color')),
            settings.get_int(key('app-folder-icon-border-transparency'))
        ),
        borderWidth: settings.get_int('app-folder-icon-border-width'),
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
        this._inactive = new Set();
        this._slots = [];
        this._icons = [];
        this._badge = null;
        this._hoverButton = null;
        this._showMotionIcons = false;
        this._motionSlots = null;
        this._cutoutLayer = null;
        this._cutoutSize = 0;
        this._cutoutZoom = 1;
        this._cutoutOrigin = null;
        this._cutoutSurface = null;
        this._cutoutSources = [];
        this._iconTheme = null;
        this._masks = new Map();
        this._slotMasks = [];
        this._tileSize = 0;
        this._layoutSize = 0;
        this._gapFraction = 0;
        this._cutoutIdleId = 0;
        this._styleSize = 0;
        this._styleLaterId = 0;
        this._iconShadow = null;
        this._iconShadowKey = '';
        this.connectObject(
            'resource-scale-changed', () => this._queueCutout(),
            'notify::mapped', () => this._syncHoverButton(),
            this
        );
        this.connect('destroy', () => {
            this._hoverButton?.disconnectObject(this);
            this._hoverButton = null;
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
        const styleChanged = appearance.style !== this._appearance.style;
        const motionChanged = appearance.hoverMotion !== this._appearance.hoverMotion;
        const layoutChanged = styleChanged || motionChanged ||
            appearance.customIcon !== this._appearance.customIcon ||
            appearance.padding !== this._appearance.padding ||
            appearance.cutout !== this._appearance.cutout ||
            (appearance.cutout && appearance.cutoutWidth !== this._appearance.cutoutWidth);
        const outlineChanged = appearance.cutoutWidth !== this._appearance.cutoutWidth;
        const marksChanged = appearance.inactiveStyle !== this._appearance.inactiveStyle ||
            appearance.inactiveOpacity !== this._appearance.inactiveOpacity;
        this._appearance = appearance;
        this._syncStyle();
        if (layoutChanged)
            this._rebuild();
        else if (marksChanged)
            this._applyMarks();
        else if (outlineChanged)
            this._queueCutout();
        if (motionChanged)
            this._syncHoverButton();
    }

    // The icon shadow of the button's state (styleEffects.js:readEffect),
    // or null. The member icons take it from the style class the button
    // gives the folder icon; the outline layer, which draws them as one
    // picture while they are hidden, takes it around that picture.
    setIconShadow(shadow) {
        const key = shadow ? JSON.stringify(shadow) : '';
        if (key === this._iconShadowKey)
            return;

        this._iconShadowKey = key;
        this._iconShadow = shadow;
        this._syncLayerShadow();
    }

    _syncLayerShadow() {
        if (this._cutoutLayer)
            syncLayerShadow(this._cutoutLayer, this._iconShadow, this._cutoutZoom);
    }

    setInactiveApps(apps) {
        if (apps.size === this._inactive.size &&
            [...apps].every(app => this._inactive.has(app)))
            return;

        this._inactive = new Set(apps);
        this._applyMarks();
    }

    // The mode of an inactive slot, or null for a slot that keeps its normal look.
    _slotMark(index) {
        const style = this._appearance.inactiveStyle;
        if (style === 'none' || this._slots.length < 2 ||
            !this._inactive.has(this._apps[this._slots[index].app]))
            return null;

        return style;
    }

    _markOpacity(mark) {
        if (mark === 'hide')
            return 0;

        return mark === 'transparency' ? this._appearance.inactiveOpacity : 1;
    }

    // With the outline layer the real icons stay hidden and the layer draws
    // the marks itself.
    _applyMarks() {
        if (this._cutoutLayer) {
            this._queueCutout();
            if (this._cutoutSurface && !this._showMotionIcons)
                return;
        }

        this._applyActorMarks();
    }

    _applyActorMarks() {
        for (let index = 0; index < this._icons.length; index++) {
            const icon = this._icons[index];
            const mark = this._slotMark(index);
            icon.opacity = Math.round(255 * this._markOpacity(mark));
            if (mark === 'grayscale') {
                if (!icon.get_effect(INACTIVE_EFFECT))
                    icon.add_effect_with_name(INACTIVE_EFFECT, new Clutter.DesaturateEffect({factor: 1}));
            } else {
                icon.remove_effect_by_name(INACTIVE_EFFECT);
            }
        }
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
        this._syncLayoutSize(Math.round(size));
        const pixelScale = this.get_resource_scale();
        for (let index = 0; index < this._icons.length; index++) {
            const iconSlot = this._slots[index];
            const icon = this._icons[index];
            const x = offsetX + iconSlot.x * size;
            const y = offsetY + iconSlot.y * size;
            const extent = Math.max(1, iconSlot.size * size);
            // Rounding a rotated icon's allocation can push its corners past the tile.
            const snap = iconSlot.rotationZ
                ? value => value
                : value => Math.round(value * pixelScale) / pixelScale;
            icon.allocate(new Clutter.ActorBox({
                x1: snap(x),
                y1: snap(y),
                x2: snap(x + extent),
                y2: snap(y + extent),
            }));
            const clip = this._motionSlots ? this._motionSlots[index].clip : iconSlot.clip;
            this._clipSlot(icon, clip, snap(x + extent) - snap(x), snap(y + extent) - snap(y));
        }

        if (this._cutoutLayer && size > 0) {
            // The hover render scale enlarges icon-size beyond the tile. The layer is
            // allocated at that resolution and scaled back down so the zoomed icons stay sharp.
            const themeScale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
            const zoom = Math.max(1, this._iconSize * themeScale / size);
            this._cutoutLayer.set_scale(1 / zoom, 1 / zoom);
            this._cutoutLayer.allocate(new Clutter.ActorBox({
                x1: offsetX,
                y1: offsetY,
                x2: offsetX + size * zoom,
                y2: offsetY + size * zoom,
            }));
            this._cutoutOrigin = {x1: offsetX, y1: offsetY};
            if (size !== this._cutoutSize || zoom !== this._cutoutZoom) {
                if (zoom !== this._cutoutZoom) {
                    this._cutoutZoom = zoom;
                    this._syncLayerShadow();
                }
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

    // The tile size is only known once the icon is allocated.
    _syncLayoutSize(size) {
        this._tileSize = size;
        const layout = this._layout();
        if (!this._appearance.cutout || !layout.overlaps || this._slots.length < 2 ||
            size < 1 || size === this._layoutSize)
            return;

        this._layoutSize = size;
        this._slots = this._computeSlots(layout, this._slots.length, this._slotMasks);
        for (let index = 0; index < this._icons.length; index++)
            this._icons[index].icon_size = this._slotIconSize(this._slots[index]);
        this._queueCutout();
    }

    // The custom style without an icon of its own shows the grid.
    _customGicon() {
        return this._appearance.style === 'custom'
            ? customIconGicon(this._appearance.customIcon)
            : null;
    }

    _layout() {
        if (this._appearance.style === 'custom' && !this._customGicon())
            return STYLE_LAYOUTS.grid;
        return STYLE_LAYOUTS[this._appearance.style] ?? STYLE_LAYOUTS.grid;
    }

    _rebuild() {
        this._motionSlots = null;
        this._showMotionIcons = false;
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
        const customGicon = this._customGicon();
        const count = customGicon ? 1 : Math.min(this._apps.length, layout.maxApps);
        const masks = customGicon || this._appearance.style === 'split'
            ? Array(count).fill(FULL_MASK)
            : this._apps.slice(0, count).map(app => this._appMask(app));
        this._slotMasks = masks;
        this._layoutSize = this._tileSize || this._iconSize;
        this._slots = this._computeSlots(layout, count, masks);
        for (const iconSlot of this._slots) {
            const icon = customGicon
                ? new St.Icon({gicon: customGicon, icon_size: this._slotIconSize(iconSlot)})
                : this._apps[iconSlot.app].create_icon_texture(
                    this._slotIconSize(iconSlot)
                );
            if (iconSlot.rotationZ) {
                icon.set_pivot_point(0.5, 0.5);
                icon.rotation_angle_z = iconSlot.rotationZ;
            }
            if (iconSlot.brightness < 1) {
                const effect = new Clutter.BrightnessContrastEffect();
                effect.set_brightness(iconSlot.brightness - 1);
                icon.add_effect(effect);
                icon.connect('destroy', () => icon.remove_effect(effect));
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
            this._syncLayerShadow();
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
        this._applyMarks();
        if (['spread', 'spin', 'lift', 'fan-out'].includes(this._appearance.hoverMotion))
            this._folderHoverChanged();
        this.queue_relayout();
    }

    // The outline gap is a length, so how much room it needs in a layout that
    // is measured in tile fractions depends on the tile size.
    _computeSlots(layout, count, masks) {
        if (count < 1)
            return [];

        const base = layout.slots(count, masks);
        const extent = folderIconContentExtent(this._appearance.padding);
        this._gapFraction = 0;
        if (!this._appearance.cutout || !layout.overlaps || count < 2)
            return fitSlots(base, masks, extent);

        const themeScale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        const gap = this._appearance.cutoutWidth * themeScale / Math.max(1, this._layoutSize);
        const fitted = fitSlotsWithGap(base, masks, extent, gap);
        this._gapFraction = fitted.gap;
        return fitted.slots;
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

    _syncHoverButton() {
        let button = null;
        if (this.mapped && this._appearance.hoverMotion !== 'none') {
            button = this.get_parent();
            while (button && !(button instanceof St.Button))
                button = button.get_parent();
        }
        if (button === this._hoverButton)
            return;

        this._hoverButton?.disconnectObject(this);
        this._hoverButton = button;
        button?.connectObject('notify::hover', () => this._folderHoverChanged(), this);
        this._folderHoverChanged();
    }

    _folderHoverChanged() {
        const hovered = this._hoverButton?.hover ?? false;
        const {hoverMotion} = this._appearance;
        if (!hovered || !St.Settings.get().enable_animations) {
            if (this._showMotionIcons)
                this._returnSlots();
            return;
        }

        const count = this._slots.length;
        if (!count || hoverMotion === 'none' || (count < 2 && !['lift', 'pulse'].includes(hoverMotion)))
            return;

        this._showMovingSlots();
        switch (hoverMotion) {
        case 'spread':
            this._moveSlots(this._spreadSlots());
            break;
        case 'spin':
        case 'shuffle':
            this._cycleSlots(hoverMotion === 'spin');
            break;
        case 'lift':
            this._moveSlots(this._slots.map(item => item.app === 0
                ? {...this._growSlot(item, 1.12), y: item.y - 0.09} : item));
            break;
        case 'fan-out':
            this._moveSlots(this._fanSlots());
            break;
        case 'pulse':
            this._moveSlots(this._slots.map(item => this._growSlot(item, 1.16)),
                () => this._returnSlots(HOVER_DURATION / 2), HOVER_DURATION / 2);
            break;
        }
    }

    _growSlot(item, scale) {
        const size = item.size * scale;
        const inset = (item.size - size) / 2;
        return {...item, size, x: item.x + inset, y: item.y + inset};
    }

    _showMovingSlots() {
        this._showMotionIcons = true;
        this._cutoutLayer?.hide();
        this._applyActorMarks();
    }

    _restoreCutout() {
        this._showMotionIcons = false;
        this._cutoutLayer?.show();
        if (this._cutoutSurface) {
            for (const icon of this._icons)
                icon.opacity = 0;
        }
    }

    _returnSlots(duration = HOVER_DURATION) {
        this._moveSlots(this._slots, () => {
            this._motionSlots = null;
            this._orderSlots(this._slots);
            this._restoreCutout();
        }, duration);
    }

    _spreadSlots() {
        const count = this._slots.length;
        if (!this._layout().overlaps && !this._slots.some(item => item.clip)) {
            return this._slots.map(item => ({
                ...item,
                x: item.x + (item.x + item.size / 2 - 0.5) * 0.22,
                y: item.y + (item.y + item.size / 2 - 0.5) * 0.22,
            }));
        }

        const columns = count === 5 ? 3 : 2;
        const step = 0.88 / columns;
        const extent = step * 0.90;
        return this._slots.map((item, index) => {
            const row = Math.floor(index / columns);
            const inRow = Math.min(columns, count - row * columns);
            const x = 0.5 + (index % columns - (inRow - 1) / 2) * step - extent / 2;
            const y = 0.5 + (row - (Math.ceil(count / columns) - 1) / 2) * step - extent / 2;
            return {...item, x, y, size: extent, rotationZ: 0, clip: null};
        });
    }

    _cycleSlots(spin) {
        const count = this._slots.length;
        const targets = this._slots.map(item => this._slots.find(next =>
            next.app === (item.app + 1) % count));
        const finish = () => this._orderSlots(targets);
        if (!spin && !targets.some(item => item.clip)) {
            this._moveSlots(targets, finish);
            return;
        }

        const halfway = this._slots.map((from, index) => {
            const to = targets[index];
            // Split has two complementary clips on the same actor box.
            const direction = (to.x + to.size / 2) - (from.x + from.size / 2) ||
                (to.clip?.start ?? to.app) - (from.clip?.start ?? from.app);
            return {
                x: (from.x + to.x) / 2 + (from.clip ? Math.sign(direction) * 0.12 : 0),
                y: (from.y + to.y) / 2 - Math.sign(direction) * 0.09,
                size: (from.size + to.size) / 2,
                rotationZ: (from.rotationZ + to.rotationZ) / 2,
                clip: from.clip,
            };
        });
        this._moveSlots(halfway, () => this._moveSlots(targets, finish, HOVER_DURATION / 2), HOVER_DURATION / 2);
    }

    _orderSlots(targets) {
        for (const [index, slot] of this._slots.entries()) {
            const source = targets.findIndex(target => target.app === slot.app);
            this.set_child_at_index(this._icons[source], index);
        }
    }

    _fanSlots() {
        const centreX = item => item.x + item.size / 2;
        const order = [...this._slots].sort((a, b) => centreX(a) - centreX(b));
        return this._slots.map(item => {
            const degrees = 16 * (2 * order.indexOf(item) / (order.length - 1) - 1);
            const angle = degrees * Math.PI / 180;
            const x = centreX(item) - 0.5;
            const y = item.y + item.size / 2 - 1;
            return {
                ...item,
                x: 0.5 + x * Math.cos(angle) - y * Math.sin(angle) - item.size / 2,
                y: 1 + x * Math.sin(angle) + y * Math.cos(angle) - item.size / 2,
                rotationZ: item.rotationZ + degrees,
            };
        });
    }

    _clipSlot(icon, clip, width, height) {
        if (clip)
            icon.set_clip(width * clip.start, 0, width * clip.width, height);
        else if (icon.has_clip)
            icon.remove_clip();
    }

    _moveSlots(targets, onComplete, duration = HOVER_DURATION) {
        this._motionSlots = targets;
        const size = this._tileSize;
        const moves = this._icons.map((icon, index) => {
            const from = this._slots[index];
            const to = targets[index];
            const scale = to.size / from.size;
            const x = (to.x - from.x + (to.size - from.size) / 2) * size;
            const y = (to.y - from.y + (to.size - from.size) / 2) * size;
            return {icon, to, scale, x, y};
        });
        // Attach the callback to an icon that actually moves, after the
        // other icons have started. An unchanged icon can complete immediately.
        const completing = moves.findIndex(({icon, to, scale, x, y}) =>
            icon.translation_x !== x || icon.translation_y !== y ||
            icon.scale_x !== scale || icon.rotation_angle_z !== to.rotationZ);
        if (completing >= 0)
            moves.push(...moves.splice(completing, 1));
        for (const [index, {icon, to, scale, x, y}] of moves.entries()) {
            icon.remove_all_transitions();
            icon.set_pivot_point(0.5, 0.5);
            this._clipSlot(icon, to.clip, icon.width, icon.height);
            icon.ease({
                translation_x: x,
                translation_y: y,
                scale_x: scale,
                scale_y: scale,
                rotation_angle_z: to.rotationZ,
                duration,
                mode: Clutter.AnimationMode.EASE_OUT_CUBIC,
                onComplete: index === moves.length - 1 ? onComplete ?? undefined : undefined,
            });
        }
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
            ? {
                size,
                pixbuf,
                alpha: pixbufAlpha(pixbuf),
                width: pixbuf.get_width(),
                height: pixbuf.get_height(),
                gray: null,
            }
            : null;
        this._cutoutSources[index] = source;
        return source;
    }

    _renderCutout() {
        const scale = this.get_resource_scale() * this._cutoutZoom;
        const pixels = Math.ceil(this._cutoutSize * scale);
        const radius = this._gapFraction * this._cutoutSize * scale;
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

            const mark = this._slotMark(index);
            // A hidden icon neither paints nor cuts an outline into the icons behind it.
            if (mark === 'hide')
                continue;

            source.gray ??= mark === 'grayscale' ? grayPixbuf(source.pixbuf) : null;
            const {width, height} = source;
            const pixbuf = mark === 'grayscale' ? source.gray : source.pixbuf;
            const ratio = extent / Math.max(width, height);
            const centerX = ((box.x1 + box.x2) / 2 - tileX) * scale;
            const centerY = ((box.y1 + box.y2) / 2 - tileY) * scale;
            const iconSlot = this._slots[index];
            const angle = iconSlot.rotationZ * Math.PI / 180;

            if (index > 0) {
                // The surface holds every icon behind this one, so the gap is cut into all of them.
                const gap = dilatedSilhouette(source, {centerX, centerY, ratio, angle}, radius, pixels);
                if (gap) {
                    context.setOperator(Cairo.Operator.DEST_OUT);
                    Gdk.cairo_set_source_pixbuf(context, gap.pixbuf, gap.x, gap.y);
                    context.paint();
                    context.setOperator(Cairo.Operator.OVER);
                }
            }

            const paint = opacity => {
                context.save();
                context.translate(centerX, centerY);
                context.rotate(angle);
                context.scale(ratio, ratio);
                Gdk.cairo_set_source_pixbuf(context, pixbuf, -width / 2, -height / 2);
                if (opacity < 1)
                    context.paintWithAlpha(opacity);
                else
                    context.paint();
                context.restore();
            };
            const opacity = this._markOpacity(mark);
            if (iconSlot.brightness < 1) {
                context.pushGroup();
                paint(1);
                context.setOperator(Cairo.Operator.ATOP);
                context.setSourceRGBA(0, 0, 0, 1 - iconSlot.brightness);
                context.paint();
                context.setOperator(Cairo.Operator.OVER);
                context.popGroupToSource();
                context.paintWithAlpha(opacity);
            } else {
                paint(opacity);
            }
        }
        context.$dispose();

        this._dropCutoutSurface();
        this._cutoutSurface = surface;
        this._cutoutLayer.queue_repaint();
        if (!this._showMotionIcons) {
            for (const icon of this._icons)
                icon.opacity = 0;
        }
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
        const {backgroundStyle, border, borderWidth, gradient} = this._appearance;
        const fill = syncSurfaceGradient(this, gradient)
            ? 'background-color: transparent; background-gradient-direction: none;' : backgroundStyle;
        const size = this._styleSize || this._iconSize;
        this.set_style(
            `border-radius: ${Math.round(size * RADIUS_RATIO)}px;` +
            ` ${fill}` +
            ` border: ${borderWidth}px solid ${border};`
        );
    }
});
