// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import St from 'gi://St';

import {NormalizedIcon} from '../taskbar/iconNormalizer.js';

function scaleFactor() {
    return St.ThemeContext.get_for_stage(global.stage).scale_factor;
}

export function iconsOf(actor) {
    const icons = [];
    const walk = child => {
        if (child instanceof St.Icon)
            icons.push(child);
        else
            child.get_children().forEach(walk);
    };
    walk(actor);
    return icons;
}

// An icon of AppIndicator: it loads its image at its own size and sets that
// size again when it reloads the image.
export function isAppIndicatorIcon(icon) {
    return typeof icon._iconSize === 'number' && typeof icon._invalidateIcon === 'function';
}

// The legacy tray icon of AppIndicator, an embedded window sized by the
// indicator.
export function isLegacyTrayIcon(indicator) {
    return indicator.constructor.name === 'IndicatorTrayIcon' &&
        indicator._icon && typeof indicator._updateIconSize === 'function';
}

// The width or height an icon has fixed, -1 for none.
function fixedSize(icon, dimension) {
    return icon[`natural_${dimension}_set`] ? icon[`natural_${dimension}`] : -1;
}

// Gives the icons of an indicator a size while it is in the tray menu, and
// with "Normalize icon sizes" (setNormalized) a larger image drawn in that
// size (taskbar/iconNormalizer.js). Each kind of indicator sizes its icons
// itself and does so again when its image or its settings change, so the
// size is applied again after it does. Legacy tray icons are windows, not
// images: they keep their look.
export class TrayIconSizer {
    constructor(indicator) {
        this._indicator = indicator;
        this._size = 0;
        this._normalize = false;
        this._renderScale = 1;
        this._icons = new Map();
    }

    setNormalized(normalize) {
        this._normalize = normalize;
        for (const {normalized} of this._icons.values())
            normalized.setEnabled(normalize);
    }

    // How much larger than drawn the images load, to stay sharp while a hover
    // animation enlarges them; setSize applies it.
    setRenderScale(renderScale) {
        this._renderScale = renderScale;
    }

    setSize(size) {
        this._size = size;
        if (isLegacyTrayIcon(this._indicator)) {
            this._sizeLegacyTrayIcon();
            return;
        }

        for (const icon of iconsOf(this._indicator)) {
            if (!this._icons.has(icon))
                this._track(icon);
            this._sizeIcon(icon);
        }
    }

    // Gives every icon back the size its indicator gives it.
    destroy() {
        if (isLegacyTrayIcon(this._indicator)) {
            this._indicator._icon.disconnectObject(this);
            this._indicator._updateIconSize();
        }
        for (const [icon, original] of this._icons) {
            icon.disconnectObject(this);
            original.normalized.destroy();
            this._restoreIcon(icon, original);
        }
        this._icons.clear();
        this._indicator = null;
    }

    _track(icon) {
        // The size the indicator fixed, not the one the icon is allocated
        // (a panel stretches it); -1 for none.
        const normalized = new NormalizedIcon(icon, () => this._sizeIcon(icon));
        this._icons.set(icon, {
            iconSize: isAppIndicatorIcon(icon) ? icon._iconSize : icon.icon_size,
            width: fixedSize(icon, 'width'),
            height: fixedSize(icon, 'height'),
            normalized,
        });
        icon.connectObject(
            'notify::icon-size', () => this._sizeIcon(icon),
            'destroy', () => this._icons.delete(icon),
            this
        );
        normalized.scaleFor(this._size || icon.icon_size);
        normalized.setEnabled(this._normalize, false);
    }

    // A normalized icon loads its image `scale` times as large, one that a
    // hover animation enlarges `renderScale` times, and both keep the size
    // they are drawn at.
    _sizeIcon(icon) {
        const original = this._icons.get(icon);
        const size = this._size || original.iconSize;
        const scale = original.normalized.scaleFor(size) * (size > 0 ? this._renderScale : 1);
        const raster = scale === 1 ? size : Math.ceil(size * scale);
        const pixels = size * scaleFactor();
        const width = scale === 1 ? original.width : pixels;
        if (!isAppIndicatorIcon(icon)) {
            if (icon.icon_size !== raster)
                icon.icon_size = raster;
            if (fixedSize(icon, 'width') !== width)
                icon.width = width;
            const height = scale === 1 ? original.height : pixels;
            if (fixedSize(icon, 'height') !== height)
                icon.height = height;
            return;
        }

        const height = this._size || scale !== 1 ? pixels : original.height;
        if (icon._iconSize === raster && icon.icon_size === raster &&
            fixedSize(icon, 'width') === width && fixedSize(icon, 'height') === height)
            return;

        icon._iconSize = raster;
        icon.width = width;
        icon.height = height;
        icon.set_icon_size(raster);
        icon._invalidateIcon();
    }

    _restoreIcon(icon, original) {
        icon.width = original.width;
        icon.height = original.height;
        if (!isAppIndicatorIcon(icon)) {
            icon.icon_size = original.iconSize;
            return;
        }

        icon._iconSize = original.iconSize;
        icon.set_icon_size(original.iconSize);
        icon._invalidateIcon();
    }

    _sizeLegacyTrayIcon() {
        const icon = this._indicator._icon;
        icon.disconnectObject(this);
        if (!this._size) {
            this._indicator._updateIconSize();
            return;
        }

        const resize = () => {
            const pixels = this._size * scaleFactor();
            if (icon.width !== pixels || icon.height !== pixels)
                icon.set({width: pixels, height: pixels});
        };
        resize();
        icon.connectObject(
            'notify::width', resize,
            'notify::height', resize,
            this
        );
    }
}
