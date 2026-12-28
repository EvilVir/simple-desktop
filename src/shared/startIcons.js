// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Gio from 'gi://Gio';

export const RESOURCE_PATH = '/org/gnome/Shell/Extensions/simple-taskbar';

const BUILTIN_START_ICONS = new Map([
    ['builtin:gnome', 'gnome-start-symbolic.svg'],
    ['builtin:eleven', 'eleven-start-symbolic.svg'],
    ['builtin:ten', 'ten-start-symbolic.svg'],
]);

const APP_GRID_ICON_NAME = 'view-app-grid-symbolic';
const DISTRO_LOCATION_PREFIX = 'distro:';
const DISTRO_ICON_FILENAME = /^distro-[a-z0-9-]+\.(?:png|svg)$/;

export function bundledIcon(path) {
    return new Gio.FileIcon({file: Gio.File.new_for_uri(`resource://${RESOURCE_PATH}/${path}`)});
}

function isDistroIconFilename(filename) {
    return DISTRO_ICON_FILENAME.test(filename);
}

export function isBundledStartIcon(location) {
    return BUILTIN_START_ICONS.has(location) ||
        location.startsWith(DISTRO_LOCATION_PREFIX);
}

export function bundledStartIcon(location) {
    const builtinFilename = BUILTIN_START_ICONS.get(location);
    if (builtinFilename)
        return bundledIcon(`icons/start/${builtinFilename}`);

    const distroFilename = location.slice(DISTRO_LOCATION_PREFIX.length);
    return isDistroIconFilename(distroFilename)
        ? bundledIcon(`icons/distros/${distroFilename}`)
        : null;
}

function customStartButtonGIcon(settings) {
    const location = settings.get_string('start-button-custom-icon');
    if (!location)
        return null;

    if (location === 'theme:app-grid')
        return new Gio.ThemedIcon({name: APP_GRID_ICON_NAME});
    if (isBundledStartIcon(location))
        return bundledStartIcon(location);

    const file = location.includes('://')
        ? Gio.File.new_for_uri(location)
        : Gio.File.new_for_path(location);
    return file.query_exists(null) ? new Gio.FileIcon({file}) : null;
}

export function startButtonGIcon(settings) {
    const customIcon = customStartButtonGIcon(settings);
    if (customIcon)
        return customIcon;

    return settings.get_boolean('windows-start-menu-enabled')
        ? bundledStartIcon('builtin:gnome')
        : new Gio.ThemedIcon({name: APP_GRID_ICON_NAME});
}
