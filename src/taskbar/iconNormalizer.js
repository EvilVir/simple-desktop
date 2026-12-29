// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// "Normalize icon sizes": an icon whose image has transparent margins is
// drawn larger, so the longer side of what it shows fills the icon size, on
// the middle of what it shows. Only the picture grows: the St.Icon keeps its
// size and place, its child (the image) is transformed inside it
// (Clutter child-transform), so clones of an ancestor draw it the same. The
// owner loads the image at the larger size (contentScale) so it stays sharp.
//
// Each image is measured once per size (alpha bounds, iconContentBounds.js),
// from a bounded cache; loading runs in GIO's threads. disable() releases
// the cache (releaseIconMeasures).

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Graphene from 'gi://Graphene';
import St from 'gi://St';

import {
    alphaBounds,
    contentFit,
    contentTransform,
    squareBounds,
    unionBounds,
} from '../shared/iconContentBounds.js';
import {loadIconPixbufAsync, pixbufAlpha} from '../shared/iconPixels.js';

const CACHE_LIMIT = 256;
const MIN_MEASURE_SIZE = 16;
const MAX_MEASURE_SIZE = 256;
// An icon that changes its image (a blinking or animated tray icon) draws
// the union of the images it showed within this time, so it keeps one size
// between frames; once it stops changing, it fits its last image again.
const FRAME_WINDOW_MS = 3000;

let measures = null;

function scaleFactor() {
    return St.ThemeContext.get_for_stage(global.stage).scale_factor;
}

// The measured images: bounds as fractions of their square
// (iconContentBounds.js:squareBounds), null for an image that shows nothing
// or cannot be read. Images with a name (themed, file and serializable icons)
// are kept by name and size, the most recent CACHE_LIMIT of them; images
// without one (pixmaps of tray icons) as long as their icon object lives.
class IconMeasures {
    constructor() {
        this._named = new Map();
        this._unnamed = new WeakMap();
        this._pending = new Map();
        this._theme = null;
        this._cancellable = new Gio.Cancellable();
        this._listeners = new Set();
        St.TextureCache.get_default().connectObject('icon-theme-changed', () => this._themeChanged(), this);
    }

    // Calls back with the bounds of the image of gicon at size logical pixels
    // on a screen of that scale: at
    // once when it was measured, else once it is.
    measure(gicon, logicalSize, scale, callback) {
        const name = gicon.to_string();
        const size = `${logicalSize}@${scale}`;
        const known = this._lookup(gicon, name, size);
        if (known !== undefined) {
            callback(known);
            return;
        }

        const key = name !== null ? `${size} ${name}` : null;
        const pending = key !== null ? this._pending.get(key) : null;
        if (pending) {
            pending.push(callback);
            return;
        }

        const callbacks = [callback];
        if (key !== null)
            this._pending.set(key, callbacks);
        this._theme ??= new St.IconTheme();
        const cancellable = this._cancellable;
        loadIconPixbufAsync(this._theme, gicon, logicalSize, scale, cancellable).then(pixbuf => pixbuf
            ? squareBounds(alphaBounds(pixbufAlpha(pixbuf), pixbuf.get_width(), pixbuf.get_height()),
                pixbuf.get_width(), pixbuf.get_height())
            : null
        ).catch(error => {
            if (!error.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                console.warn(`Simple Taskbar: cannot measure icon ${name ?? gicon}: ${error.message}`);
            return null;
        }).then(bounds => {
            if (cancellable.is_cancelled())
                return;
            if (key !== null)
                this._pending.delete(key);
            this._store(gicon, name, size, bounds);
            for (const pendingCallback of callbacks)
                pendingCallback(bounds);
        });
    }

    // Icons that measure again after an icon theme change.
    addListener(listener) {
        this._listeners.add(listener);
    }

    removeListener(listener) {
        this._listeners.delete(listener);
    }

    get size() {
        return this._named.size;
    }

    destroy() {
        St.TextureCache.get_default().disconnectObject(this);
        this._cancellable.cancel();
        this._named.clear();
        this._pending.clear();
        this._listeners.clear();
        this._unnamed = null;
        this._theme = null;
    }

    _lookup(gicon, name, size) {
        if (name === null)
            return this._unnamed.get(gicon)?.get(size);

        const key = `${size} ${name}`;
        if (!this._named.has(key))
            return undefined;

        // Most recently used last.
        const bounds = this._named.get(key);
        this._named.delete(key);
        this._named.set(key, bounds);
        return bounds;
    }

    _store(gicon, name, size, bounds) {
        if (name === null) {
            let sizes = this._unnamed.get(gicon);
            if (!sizes)
                this._unnamed.set(gicon, sizes = new Map());
            sizes.set(size, bounds);
            return;
        }

        this._named.set(`${size} ${name}`, bounds);
        if (this._named.size > CACHE_LIMIT)
            this._named.delete(this._named.keys().next().value);
    }

    _themeChanged() {
        this._cancellable.cancel();
        this._cancellable = new Gio.Cancellable();
        this._named.clear();
        this._pending.clear();
        this._unnamed = new WeakMap();
        this._theme = null;
        for (const listener of [...this._listeners])
            listener();
    }
}

function iconMeasures() {
    measures ??= new IconMeasures();
    return measures;
}

// How many named images are measured (for the tests).
export function measuredIconCount() {
    return measures?.size ?? 0;
}

// Drops every measured image and stops the loads under way (disable()).
export function releaseIconMeasures() {
    measures?.destroy();
    measures = null;
}

// The normalization of one St.Icon. The owner sets the size the icon is
// drawn at (scaleFor) and loads the image `scale` times as large; when the
// scale changes, onScaleChanged asks it to load it again.
export class NormalizedIcon {
    constructor(icon, onScaleChanged) {
        this._icon = icon;
        this._onScaleChanged = onScaleChanged;
        this._enabled = false;
        this._size = 0;
        this._generation = 0;
        // The images seen lately: key -> {bounds, time}.
        this._seen = new Map();
        this._fit = null;
        this._transformed = false;
        this._quiet = false;
        this._pruneId = 0;
        this._themeListener = () => this._reset();
        icon.connectObject('destroy', () => this.destroy(), this);
    }

    get scale() {
        return this._fit?.scale ?? 1;
    }

    // The factor the image of the icon drawn at size grows by; measures the
    // icon at that size when it was not.
    scaleFor(size) {
        if (size !== this._size) {
            this._size = size;
            this._quiet = true;
            try {
                this._reset();
            } finally {
                this._quiet = false;
            }
        }
        return this.scale;
    }

    // notify: call onScaleChanged when the scale changes at once (a known
    // image); off where the caller reads the scale right after.
    setEnabled(enabled, notify = true) {
        if (!this._icon || enabled === this._enabled)
            return;

        this._enabled = enabled;
        if (enabled) {
            this._icon.connectObject(
                'notify::gicon', () => this._measure(),
                'notify::allocation', () => this._applyTransform(),
                this
            );
            iconMeasures().addListener(this._themeListener);
        } else {
            this._icon.disconnectObject(this);
            this._icon.connectObject('destroy', () => this.destroy(), this);
            measures?.removeListener(this._themeListener);
        }
        this._quiet = !notify;
        try {
            this._reset();
        } finally {
            this._quiet = false;
        }
    }

    destroy() {
        if (!this._icon)
            return;

        this._clearPrune();
        measures?.removeListener(this._themeListener);
        this._icon.disconnectObject(this);
        if (this._transformed)
            this._icon.set_child_transform(null);
        this._icon = null;
        this._onScaleChanged = null;
        this._seen.clear();
        this._fit = null;
    }

    _reset() {
        this._generation++;
        this._seen.clear();
        this._clearPrune();
        if (this._enabled)
            this._measure();
        else
            this._setFit(null);
    }

    _measureSize() {
        const size = this._size || this._icon.icon_size;
        return Math.max(MIN_MEASURE_SIZE, Math.min(MAX_MEASURE_SIZE, Math.round(size)));
    }

    _measure() {
        const gicon = this._icon?.gicon;
        if (!gicon) {
            this._seen.clear();
            this._setFit(null);
            return;
        }

        const generation = this._generation;
        const size = this._measureSize();
        iconMeasures().measure(gicon, size, scaleFactor(), bounds => {
            if (this._icon && generation === this._generation && this._enabled)
                this._addImage(gicon, bounds, size);
        });
    }

    // A blank frame (no bounds) keeps the size of the frames around it.
    _addImage(gicon, bounds, size) {
        if (!bounds) {
            if (!this._seen.size)
                this._setFit(null);
            return;
        }

        const now = GLib.get_monotonic_time() / 1000;
        this._seen.set(gicon.to_string() ?? gicon, {bounds, time: now});
        this._prune(now);
        this._fitSeen(size);
    }

    _prune(now) {
        let latest = null;
        for (const [key, image] of this._seen) {
            if (!latest || image.time >= this._seen.get(latest).time)
                latest = key;
        }
        for (const [key, image] of this._seen) {
            if (key !== latest && now - image.time > FRAME_WINDOW_MS)
                this._seen.delete(key);
        }
        this._clearPrune();
        if (this._seen.size > 1) {
            this._pruneId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, FRAME_WINDOW_MS, () => {
                this._pruneId = 0;
                this._prune(GLib.get_monotonic_time() / 1000);
                this._fitSeen(this._measureSize());
                return GLib.SOURCE_REMOVE;
            });
        }
    }

    _clearPrune() {
        if (this._pruneId)
            GLib.Source.remove(this._pruneId);
        this._pruneId = 0;
    }

    // The scale makes the image a whole number of pixels (of the measuring
    // size, the size it is drawn at), so the larger raster maps onto the
    // screen pixel for pixel; rounding down keeps the content in the slot.
    _fitSeen(size) {
        const pixels = size * scaleFactor();
        let bounds = null;
        for (const image of this._seen.values())
            bounds = unionBounds(bounds, image.bounds);
        const fit = contentFit(bounds, pixels);
        this._setFit(fit && {...fit, scale: Math.floor(fit.scale * pixels) / pixels});
    }

    _setFit(fit) {
        const before = this.scale;
        this._fit = fit;
        this._applyTransform();
        if (this.scale !== before && !this._quiet)
            this._onScaleChanged?.();
    }

    // The image fills the content box of the icon as St draws it: a square
    // of the shorter side in its middle.
    _applyTransform() {
        const icon = this._icon;
        if (!icon)
            return;

        if (!this._fit) {
            if (this._transformed)
                icon.set_child_transform(null);
            this._transformed = false;
            return;
        }
        // The box of the last layout, also while the next one is queued: that
        // one signals notify::allocation only when it changes the box. An
        // icon never laid out has none yet and gets the signal.
        const [width, height] = icon.allocation.get_size();
        if (!(width > 0 && height > 0))
            return;

        let box = new Clutter.ActorBox({x1: 0, y1: 0, x2: width, y2: height});
        box = icon.peek_theme_node()?.get_content_box(box) ?? box;
        const side = Math.min(box.get_width(), box.get_height());
        const transform = contentTransform(this._fit, {
            x: box.x1 + (box.get_width() - side) / 2,
            y: box.y1 + (box.get_height() - side) / 2,
            side,
        });
        const matrix = new Graphene.Matrix().init_scale(transform.scale, transform.scale, 1);
        matrix.translate(new Graphene.Point3D({x: transform.x, y: transform.y, z: 0}));
        icon.set_child_transform(matrix);
        this._transformed = true;
    }
}
