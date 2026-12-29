// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import St from 'gi://St';

import {iconDominantColor} from '../shared/iconColor.js';
import {iconOutline} from '../shared/iconOutline.js';
import {pixbufAlpha} from '../shared/iconPixels.js';
import {parseColor} from '../shared/surfaceStyle.js';

const ICON_SIZE = 48;

function iconPixbuf(icon, iconTheme) {
    let gicon = icon;
    if (gicon instanceof Gio.EmblemedIcon)
        gicon = gicon.get_icon();

    if (gicon instanceof Gio.FileIcon) {
        // A stream, as the bundled icons have no path.
        return GdkPixbuf.Pixbuf.new_from_stream_at_scale(
            gicon.get_file().read(null),
            ICON_SIZE,
            ICON_SIZE,
            true,
            null
        );
    }

    if (gicon instanceof Gio.ThemedIcon) {
        const iconInfo = iconTheme.lookup_by_gicon(
            gicon,
            ICON_SIZE,
            St.IconLookupFlags.FORCE_SIZE
        );
        return iconInfo ? iconInfo.load_icon() : null;
    }

    if (gicon instanceof Gio.LoadableIcon) {
        const [stream] = gicon.load(ICON_SIZE, null);
        return GdkPixbuf.Pixbuf.new_from_stream(stream, null);
    }

    return null;
}

export class IconDominantColorCache {
    constructor() {
        this._colors = new Map();
        // The colours of icons without a name (bytes, pixbufs: application
        // indicators often draw such icons), by the icon object, so that a
        // sync on hover or press does not decode the icon again.
        this._unnamed = new WeakMap();
        // The outlines of icons, by name or icon object like the colours.
        this._outlines = new Map();
        this._unnamedOutlines = new WeakMap();
        this._iconTheme = new St.IconTheme();
        St.TextureCache.get_default().connectObject(
            'icon-theme-changed', () => {
                this._colors.clear();
                this._unnamed = new WeakMap();
                this._outlines.clear();
                this._unnamedOutlines = new WeakMap();
            },
            this
        );
    }

    destroy() {
        St.TextureCache.get_default().disconnectObject(this);
        this._colors.clear();
        this._colors = null;
        this._unnamed = null;
        this._outlines = null;
        this._unnamedOutlines = null;
        this._iconTheme = null;
    }

    getColor(app) {
        const appId = app.get_id();
        if (this._colors.has(appId))
            return this._colors.get(appId);

        const color = this._extractColor(app.icon, appId);
        this._colors.set(appId, color);
        return color;
    }

    // The colour of an application's icon as [red, green, blue, alpha], as
    // the element styles take it (elementStyle.js:elementSurface), or null.
    getAppColor(app) {
        const color = app ? this.getColor(app) : null;
        return color ? parseColor(color) : null;
    }

    // The dominant colour of any icon, such as that of the Start button or
    // of a tray item, as [red, green, blue, alpha], or null without one.
    getIconColor(gicon) {
        if (!gicon)
            return null;
        const key = gicon.to_string();
        if (key && this._colors.has(`icon:${key}`))
            return this._colors.get(`icon:${key}`);
        if (!key && this._unnamed.has(gicon))
            return this._unnamed.get(gicon);

        const text = this._extractColor(gicon, key ?? 'an icon');
        const color = text ? parseColor(text) : null;
        if (key)
            this._colors.set(`icon:${key}`, color);
        else
            this._unnamed.set(gicon, color);
        return color;
    }

    // The outline of an icon (iconOutline.js), traced once, or null for an
    // icon without an edge of its own.
    getOutline(gicon) {
        if (!gicon)
            return null;
        const name = gicon.to_string();
        const [outlines, key] = name ? [this._outlines, name] : [this._unnamedOutlines, gicon];
        if (outlines.has(key))
            return outlines.get(key);

        const pixbuf = this._loadPixbuf(gicon, name ?? 'an icon', 'outline');
        const outline = pixbuf
            ? iconOutline(pixbufAlpha(pixbuf), pixbuf.get_width(), pixbuf.get_height()) : null;
        outlines.set(key, outline);
        return outline;
    }

    // The colour of the first icon an actor shows, such as a panel button
    // or a tray item, or null where it shows none.
    getActorIconColor(actor) {
        let gicon = null;
        const walk = child => {
            if (gicon || !child.visible)
                return;
            if (child instanceof St.Icon && child.gicon)
                gicon = child.gicon;
            else
                child.get_children().forEach(walk);
        };
        walk(actor);
        return this.getIconColor(gicon);
    }

    _extractColor(icon, name) {
        const pixbuf = this._loadPixbuf(icon, name, 'color');
        return pixbuf ? iconDominantColor(pixbuf) : null;
    }

    _loadPixbuf(icon, name, what) {
        // GdkPixbuf loaders and St.IconInfo.load_icon() report failure through
        // a GError, which GJS raises: a .desktop file naming an icon that is
        // not installed would otherwise abort the indicator sync.
        try {
            return iconPixbuf(icon, this._iconTheme);
        } catch (error) {
            console.warn(
                `Simple Taskbar: no icon ${what} for ${name}: ` +
                `${error.message}`
            );
            return null;
        }
    }
}
