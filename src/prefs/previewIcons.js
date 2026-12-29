// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Gdk from 'gi://Gdk';
import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';

import Cairo from 'cairo';

import {iconDominantColor} from '../shared/iconColor.js';
import {iconOutline} from '../shared/iconOutline.js';
import {RESOURCE_PATH, bundledStartIcon, startButtonGIcon} from '../shared/startIcons.js';
import {WINDOWS_XP_DEFAULT_COLOR_SCHEME} from '../shared/windowsXpTheme.js';

const WINDOWS_XP_BLUE_IMAGES = {
    'start-button-normal': 'icons/start/xp/start-button-normal.png',
    'button-normal': 'icons/taskbar/xp/taskband_button_body.png',
    tray: 'icons/taskbar/xp/notification-area/taskband_tray_horz.png',
    'user-pane': 'icons/start/xp/menu/start_userpane_body.png',
    'log-off-pane': 'icons/start/xp/menu/start_logoffpane_body.png',
};

export const PREVIEW_APP_ICONS = {
    editor: ['org.gnome.TextEditor', ['accessories-text-editor']],
    files: ['org.gnome.Nautilus', ['system-file-manager', 'folder']],
    mail: ['org.gnome.Evolution', ['evolution', 'internet-mail', 'mail-unread']],
    settings: ['org.gnome.Settings', ['preferences-system']],
    calculator: ['org.gnome.Calculator', ['accessories-calculator']],
    browser: ['firefox', ['org.gnome.Epiphany', 'web-browser']],
    software: ['org.gnome.Software', ['software-center', 'system-software-install']],
};

export const EXTRA_APP_ICONS = {
    calendar: ['org.gnome.Calendar', ['x-office-calendar']],
    music: ['org.gnome.Music', ['multimedia-audio-player']],
    viewer: ['org.gnome.Loupe', ['image-viewer']],
    weather: ['org.gnome.Weather', []],
    console: ['org.gnome.Console', ['org.gnome.Terminal', 'utilities-terminal']],
    maps: ['org.gnome.Maps', []],
    papers: ['org.gnome.Papers', ['org.gnome.Evince']],
    clocks: ['org.gnome.clocks', []],
    videos: ['org.gnome.Showtime', ['org.gnome.Totem', 'multimedia-video-player']],
    contacts: ['org.gnome.Contacts', []],
    monitor: ['org.gnome.SystemMonitor', []],
    camera: ['org.gnome.Snapshot', []],
    characters: ['org.gnome.Characters', []],
    disks: ['org.gnome.baobab', []],
};

export function createPreviewIconLookup(area, connectSettings, onThemeChanged = () => {}) {
    const theme = Gtk.IconTheme.get_for_display(area.get_display());
    const images = new Map();
    let substitutes = null;
    connectSettings(theme, 'changed', () => {
        images.clear();
        substitutes = null;
        onThemeChanged();
        area.queue_draw();
    });

    const installed = ([name, fallbacks]) => [name, ...fallbacks].some(icon => theme.has_icon(icon));
    const resolve = app => {
        if (!substitutes) {
            const missing = Object.values(PREVIEW_APP_ICONS).filter(sample => !installed(sample));
            const available = Object.values(EXTRA_APP_ICONS).filter(installed);
            substitutes = new Map(missing.map((sample, index) => [sample, available[index] ?? sample]));
        }
        return substitutes.get(app) ?? app;
    };

    return (app, displayedSize) => {
        const size = Math.round(displayedSize);
        const scale = area.scale_factor;
        const direction = area.get_direction();
        const cached = images.get(app);
        if (cached && cached.size === size && cached.scale === scale && cached.direction === direction)
            return cached;

        const [name, fallbacks] = resolve(app);
        const icon = name.startsWith('/')
            ? theme.lookup_by_gicon(Gio.Icon.new_for_string(name), size, scale, direction, Gtk.IconLookupFlags.FORCE_REGULAR)
            : theme.lookup_icon(name, fallbacks, size, scale, direction, Gtk.IconLookupFlags.FORCE_REGULAR);
        const snapshot = new Gtk.Snapshot();
        icon.snapshot(snapshot, size, size);
        const image = {node: snapshot.to_node(), size, scale, direction};
        images.set(app, image);
        return image;
    };
}

// Gives the sample of a custom icon, the name of a theme icon or the path of
// an image. The lookup keeps its images by sample, so an icon keeps the same
// one until another is chosen.
export function createCustomIconSample() {
    let sample = [];
    return icon => {
        if (sample[0] !== icon)
            sample = [icon, ['image-x-generic']];
        return sample;
    };
}

function symbolicIconNode(theme, gicon, size, scale, direction, [red, green, blue]) {
    const icon = theme.lookup_by_gicon(gicon, size, scale, direction, 0);
    const snapshot = new Gtk.Snapshot();
    icon.snapshot_symbolic(snapshot, size, size, [new Gdk.RGBA({red, green, blue, alpha: 1})]);
    return snapshot.to_node();
}

export function createStartIconLookup(area, connectSettings, settings) {
    const theme = Gtk.IconTheme.get_for_display(area.get_display());
    let image = null;
    const reset = () => {
        image = null;
        area.queue_draw();
    };
    connectSettings(theme, 'changed', reset);
    for (const key of ['start-button-custom-icon', 'windows-start-menu-enabled'])
        connectSettings(settings, `changed::${key}`, reset);

    return (displayedSize, rgb) => {
        const size = Math.round(displayedSize);
        const scale = area.scale_factor;
        const color = rgb.join(',');
        if (image && image.size === size && image.scale === scale && image.color === color)
            return image;

        const node = symbolicIconNode(theme, startButtonGIcon(settings), size, scale, area.get_direction(), rgb);
        image = {node, size, scale, color};
        return image;
    };
}

export function createStartImagePainter(area) {
    const theme = Gtk.IconTheme.get_for_display(area.get_display());
    const symbolicImages = new Map();
    const windowsXpImages = new Map();
    return {
        symbolic: (cr, location, {x, y, size}) => {
            const pixels = Math.round(Math.abs(cr.userToDeviceDistance(size, 0)[0]));
            let image = symbolicImages.get(location);
            if (image?.size !== pixels) {
                image = {node: symbolicIconNode(theme, bundledStartIcon(location), pixels, 1, area.get_direction(), [1, 1, 1]), size: pixels};
                symbolicImages.set(location, image);
            }
            paintPreviewIcon(cr, image, {x, y, size});
        },
        windowsXp: (cr, colorScheme, name, {x, y, width, height}) => {
            const path = colorScheme === WINDOWS_XP_DEFAULT_COLOR_SCHEME
                ? WINDOWS_XP_BLUE_IMAGES[name]
                : `themes/windows-xp/${colorScheme}/${name}.png`;
            if (!windowsXpImages.has(path))
                windowsXpImages.set(path, GdkPixbuf.Pixbuf.new_from_resource(`${RESOURCE_PATH}/${path}`));
            const image = windowsXpImages.get(path);
            cr.save();
            cr.translate(x, y);
            cr.scale(width / image.width, height / image.height);
            Gdk.cairo_set_source_pixbuf(cr, image, 0, 0);
            cr.paint();
            cr.restore();
        },
    };
}

export function snapToPixel(cr, x, y) {
    const [deviceX, deviceY] = cr.userToDevice(x, y);
    return cr.deviceToUser(Math.round(deviceX), Math.round(deviceY));
}

export function paintPreviewIcon(cr, image, {x, y, size}) {
    cr.save();
    if (Math.abs(size - image.size) <= 0.5) {
        const offset = (size - image.size) / 2;
        cr.translate(...snapToPixel(cr, x + offset, y + offset));
    } else {
        cr.translate(x, y);
        cr.scale(size / image.size, size / image.size);
    }
    image.node.draw(cr);
    cr.restore();
}

// Lookup returns a new image when the icon theme, scale or size changes.
const iconColors = new WeakMap();

const iconOutlines = new WeakMap();

function imagePixbuf({node, size}) {
    const surface = new Cairo.ImageSurface(Cairo.Format.ARGB32, size, size);
    const cr = new Cairo.Context(surface);
    node.draw(cr);
    cr.$dispose();
    return Gdk.pixbuf_get_from_surface(surface, 0, 0, size, size);
}

export function sampleIconColor(image) {
    if (iconColors.has(image))
        return iconColors.get(image);

    const color = iconDominantColor(imagePixbuf(image));
    iconColors.set(image, color);
    return color;
}

// The outline of the picture (iconOutline.js), or null without one.
export function sampleIconOutline(image) {
    if (iconOutlines.has(image))
        return iconOutlines.get(image);

    const pixbuf = imagePixbuf(image);
    const channels = pixbuf.get_n_channels();
    const stride = pixbuf.get_rowstride();
    const pixels = pixbuf.get_pixels();
    const {size} = image;
    const alpha = Uint8Array.from({length: size * size},
        (_value, index) => pixels[Math.floor(index / size) * stride + index % size * channels + 3]);
    const outline = iconOutline(alpha, size, size);
    iconOutlines.set(image, outline);
    return outline;
}
