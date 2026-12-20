// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {
    actionButton,
    defineCategory,
    defineControl,
    gsettingsChoice,
    gsettingsRange,
    gsettingsToggle,
    N_,
} from './api.js';

const INTERFACE_SCHEMA = 'org.gnome.desktop.interface';
const BACKGROUND_SCHEMA = 'org.gnome.desktop.background';
const PICTURE_KEYS = ['picture-uri', 'picture-uri-dark'];
const PICTURE_ATTRIBUTES = 'standard::name,standard::content-type,standard::is-hidden';
const PICTURE_BATCH = 100;

// The percentage only shows with a battery, so the switch does too.
const batteryPercentage = defineControl({
    id: 'battery-percentage',
    type: 'toggle',
    title: N_('Battery percentage'),
    prefsTitle: N_('Battery Percentage'),
    icon: 'battery-symbolic',
    async create(ctx) {
        const settings = ctx.settings(INTERFACE_SCHEMA, ['show-battery-percentage']);
        if (!settings)
            return null;

        const syncBattery = proxy => ctx.setAvailable(ctx.dbusGet(proxy, 'IsPresent') === true);
        const proxy = await ctx.dbusProxy({
            bus: 'system',
            name: 'org.freedesktop.UPower',
            path: '/org/freedesktop/UPower/devices/DisplayDevice',
            iface: 'org.freedesktop.UPower.Device',
            onChanged: syncBattery,
        });
        if (!proxy)
            return null;

        const sync = () => ctx.setValue(settings.get_boolean('show-battery-percentage'));
        ctx.connect(settings, 'changed::show-battery-percentage', sync);
        syncBattery(proxy);
        sync();
        return {set: value => settings.set_boolean('show-battery-percentage', value)};
    },
});

// The names of the pictures in a folder, sorted.
function listPictures(folder, cancellable) {
    return new Promise(resolve => {
        const names = [];
        const finish = () => resolve(names.sort((a, b) => a.localeCompare(b)));
        folder.enumerate_children_async(PICTURE_ATTRIBUTES, Gio.FileQueryInfoFlags.NONE,
            GLib.PRIORITY_DEFAULT, cancellable, (source, result) => {
                let enumerator;
                try {
                    enumerator = source.enumerate_children_finish(result);
                } catch {
                    finish();
                    return;
                }
                const next = () => enumerator.next_files_async(PICTURE_BATCH,
                    GLib.PRIORITY_DEFAULT, cancellable, (_source, nextResult) => {
                        let infos = [];
                        try {
                            infos = enumerator.next_files_finish(nextResult);
                        } catch {
                            // Cancelled, or the folder can't be read further.
                        }
                        for (const info of infos) {
                            if (!info.get_is_hidden() && info.get_content_type()?.startsWith('image/'))
                                names.push(info.get_name());
                        }
                        if (infos.length > 0)
                            next();
                        else
                            finish();
                    });
                next();
            });
    });
}

// Shows the picture that follows the current wallpaper in its folder, in
// both the light and the dark style.
async function nextWallpaper(ctx) {
    const settings = ctx.settings(BACKGROUND_SCHEMA, PICTURE_KEYS);
    const dark = ctx.settings(INTERFACE_SCHEMA, ['color-scheme'])?.get_string('color-scheme') === 'prefer-dark';
    const current = Gio.File.new_for_uri(settings.get_string(PICTURE_KEYS[dark ? 1 : 0]));
    const folder = current.get_parent();
    const names = folder ? await listPictures(folder, ctx.cancellable) : [];
    if (ctx.destroyed)
        return;

    const others = names.filter(name => name !== current.get_basename());
    if (others.length === 0) {
        ctx.notify(ctx.gettext(N_('Next wallpaper')),
            ctx.gettext(N_('The folder of the wallpaper has no other pictures.')));
        return;
    }
    const name = names[(names.indexOf(current.get_basename()) + 1) % names.length];
    for (const key of PICTURE_KEYS)
        settings.set_string(key, folder.get_child(name).get_uri());
}

export default defineCategory({
    id: 'appearance',
    title: N_('Appearance'),
    icon: 'preferences-desktop-appearance-symbolic',
    controls: [
        // Each step resizes the whole Shell, so the value is written when
        // the slider is released.
        gsettingsRange({
            id: 'text-size',
            title: N_('Text size'),
            prefsTitle: N_('Text Size'),
            icon: 'preferences-desktop-font-symbolic',
            schema: 'org.gnome.desktop.interface',
            key: 'text-scaling-factor',
            min: 0.5,
            max: 3,
            step: 0.05,
            applyOnRelease: true,
        }),
        gsettingsChoice({
            id: 'accent-color',
            title: N_('Accent color'),
            prefsTitle: N_('Accent Color'),
            icon: 'color-select-symbolic',
            schema: INTERFACE_SCHEMA,
            key: 'accent-color',
            choices: [
                {id: 'blue', label: N_('Blue')},
                {id: 'teal', label: N_('Teal')},
                {id: 'green', label: N_('Green')},
                {id: 'yellow', label: N_('Yellow')},
                {id: 'orange', label: N_('Orange')},
                {id: 'red', label: N_('Red')},
                {id: 'pink', label: N_('Pink')},
                {id: 'purple', label: N_('Purple')},
                {id: 'slate', label: N_('Slate')},
            ],
        }),
        // Apps reload the cursor on every change, so the value is written
        // when the slider is released.
        gsettingsRange({
            id: 'cursor-size',
            title: N_('Cursor size'),
            prefsTitle: N_('Cursor Size'),
            icon: 'input-mouse-symbolic',
            schema: INTERFACE_SCHEMA,
            key: 'cursor-size',
            min: 24,
            max: 96,
            step: 8,
            applyOnRelease: true,
        }),
        gsettingsToggle({
            id: 'animations',
            title: N_('Animations'),
            icon: 'media-playback-start-symbolic',
            schema: INTERFACE_SCHEMA,
            key: 'enable-animations',
        }),
        gsettingsToggle({
            id: 'always-show-scrollbars',
            title: N_('Always show scrollbars'),
            prefsTitle: N_('Always Show Scrollbars'),
            icon: 'view-continuous-symbolic',
            schema: INTERFACE_SCHEMA,
            key: 'overlay-scrolling',
            invert: true,
        }),
        batteryPercentage,
        gsettingsChoice({
            id: 'font-antialiasing',
            title: N_('Font antialiasing'),
            prefsTitle: N_('Font Antialiasing'),
            icon: 'font-x-generic-symbolic',
            schema: INTERFACE_SCHEMA,
            key: 'font-antialiasing',
            choices: [
                {id: 'none', label: N_('None')},
                {id: 'grayscale', label: N_('Grayscale')},
                {id: 'rgba', label: N_('Subpixel')},
            ],
        }),
        gsettingsChoice({
            id: 'font-hinting',
            title: N_('Font hinting'),
            prefsTitle: N_('Font Hinting'),
            icon: 'font-x-generic-symbolic',
            schema: INTERFACE_SCHEMA,
            key: 'font-hinting',
            choices: [
                {id: 'none', label: N_('None')},
                {id: 'slight', label: N_('Slight')},
                {id: 'medium', label: N_('Medium')},
                {id: 'full', label: N_('Full')},
            ],
        }),
        actionButton({
            id: 'next-wallpaper',
            title: N_('Next wallpaper'),
            prefsTitle: N_('Next Wallpaper'),
            icon: 'preferences-desktop-wallpaper-symbolic',
            available: ctx => ctx.settings(BACKGROUND_SCHEMA, PICTURE_KEYS) !== null,
            activate: nextWallpaper,
        }),
    ],
});
