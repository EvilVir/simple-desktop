// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import GLib from 'gi://GLib';

import {defineCategory, defineControl, gsettingsRange, gsettingsToggle, N_} from './api.js';

const COLOR_SCHEMA = 'org.gnome.settings-daemon.plugins.color';
const COLOR_BUS = 'org.gnome.SettingsDaemon.Color';
const COLOR_PATH = '/org/gnome/SettingsDaemon/Color';

// Night Light can be paused only while it colors the screen. It resumes by
// itself the next day.
const pauseUntilTomorrow = defineControl({
    id: 'pause-until-tomorrow',
    type: 'button',
    title: N_('Pause until tomorrow'),
    prefsTitle: N_('Pause Until Tomorrow'),
    icon: 'media-playback-pause-symbolic',
    async create(ctx) {
        const sync = proxy => {
            const paused = ctx.dbusGet(proxy, 'DisabledUntilTomorrow');
        ctx.setAvailable(typeof paused === 'boolean' && !paused &&
            ctx.dbusGet(proxy, 'NightLightActive') === true);
        };
        const proxy = await ctx.dbusProxy({
            bus: 'session',
            name: COLOR_BUS,
            path: COLOR_PATH,
            iface: COLOR_BUS,
            onChanged: sync,
        });
        if (!proxy)
            return null;

        sync(proxy);
        return {
            activate: () => ctx.dbusSet(proxy, 'DisabledUntilTomorrow',
                new GLib.Variant('b', true)),
        };
    },
});

export default defineCategory({
    id: 'night-light',
    title: N_('Night Light'),
    icon: 'night-light-symbolic',
    controls: [
        // The range is the one of GNOME Settings; lower values are warmer.
        gsettingsRange({
            id: 'temperature',
            title: N_('Color temperature'),
            prefsTitle: N_('Color Temperature'),
            icon: 'night-light-symbolic',
            schema: COLOR_SCHEMA,
            key: 'night-light-temperature',
            min: 1700,
            max: 4700,
            step: 100,
        }),
        gsettingsToggle({
            id: 'sunset-to-sunrise',
            title: N_('Sunset to sunrise'),
            prefsTitle: N_('Sunset to Sunrise'),
            icon: 'daytime-sunset-symbolic',
            schema: COLOR_SCHEMA,
            key: 'night-light-schedule-automatic',
        }),
        pauseUntilTomorrow,
    ],
});
