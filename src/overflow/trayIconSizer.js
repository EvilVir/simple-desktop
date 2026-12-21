// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import St from 'gi://St';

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

// Gives the icons of an indicator a size while it is in the tray menu. Each
// kind of indicator sizes its icons itself and does so again when its image
// or its settings change, so the size is applied again after it does.
export class TrayIconSizer {
    constructor(indicator) {
        this._indicator = indicator;
        this._size = 0;
        this._icons = new Map();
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
            this._restoreIcon(icon, original);
        }
        this._icons.clear();
        this._indicator = null;
    }

    _track(icon) {
        // The height the indicator fixed, not the one the icon is allocated
        // (a panel stretches it); -1 for none.
        this._icons.set(icon, isAppIndicatorIcon(icon)
            ? {iconSize: icon._iconSize, height: icon.natural_height_set ? icon.natural_height : -1}
            : {iconSize: icon.icon_size});
        icon.connectObject(
            'notify::icon-size', () => this._sizeIcon(icon),
            'destroy', () => this._icons.delete(icon),
            this
        );
    }

    _sizeIcon(icon) {
        const original = this._icons.get(icon);
        const size = this._size || original.iconSize;
        if (!isAppIndicatorIcon(icon)) {
            if (icon.icon_size !== size)
                icon.icon_size = size;
            return;
        }

        if (icon._iconSize === size && icon.icon_size === size)
            return;

        icon._iconSize = size;
        icon.height = this._size ? size * scaleFactor() : original.height;
        icon.set_icon_size(size);
        icon._invalidateIcon();
    }

    _restoreIcon(icon, original) {
        if (!isAppIndicatorIcon(icon)) {
            icon.icon_size = original.iconSize;
            return;
        }

        icon._iconSize = original.iconSize;
        icon.height = original.height;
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
