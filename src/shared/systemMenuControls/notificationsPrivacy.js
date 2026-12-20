// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {
    defineCategory,
    defineControl,
    gsettingsToggle,
    N_,
    nowSeconds,
    tomorrowSeconds,
} from './api.js';

const HOUR_SECONDS = 60 * 60;

// GNOME 49 and later have a Do Not Disturb tile of their own; this one adds
// the timers. A timer's end is saved, so that it still ends when the
// extension was disabled meanwhile, as it is on the lock screen.
const doNotDisturb = defineControl({
    id: 'do-not-disturb',
    type: 'menu',
    toggle: true,
    title: N_('Do Not Disturb'),
    icon: 'notifications-disabled-symbolic',
    choices: [
        {id: 'on', label: N_('On')},
        {id: 'hour', label: N_('For 1 hour')},
        {id: 'tomorrow', label: N_('Until tomorrow')},
    ],
    create(ctx) {
        const settings = ctx.settings('org.gnome.desktop.notifications', ['show-banners']);
        if (!settings)
            return null;

        let timer = 0;
        const stopTimer = () => {
            if (timer)
                ctx.clearTimeout(timer);
            timer = 0;
        };
        const sync = () => {
            const on = !settings.get_boolean('show-banners');
            if (!on && ctx.state)
                ctx.setState(null);
            const until = on ? ctx.state?.until ?? 0 : 0;
            if (!until)
                stopTimer();
            else if (!timer)
                timer = ctx.timeoutAt(until, () => {
                    timer = 0;
                    ctx.setState(null);
                    settings.set_boolean('show-banners', true);
                });
            ctx.setChecked(on);
            ctx.setValue(on ? ctx.state?.mode ?? 'on' : null);
        };
        const turnOn = (mode, until) => {
            stopTimer();
            ctx.setState(until ? {mode, until} : null);
            settings.set_boolean('show-banners', false);
            sync();
        };
        ctx.connect(settings, 'changed::show-banners', sync);
        sync();
        return {
            set: on => {
                if (on) {
                    turnOn('on', 0);
                } else {
                    stopTimer();
                    ctx.setState(null);
                    settings.set_boolean('show-banners', true);
                }
            },
            select: mode => {
                if (mode === 'hour')
                    turnOn(mode, nowSeconds() + HOUR_SECONDS);
                else if (mode === 'tomorrow')
                    turnOn(mode, tomorrowSeconds());
                else
                    turnOn('on', 0);
            },
        };
    },
});

// Deleting the list of recent files empties it in every running app; they
// watch the file.
const recentFiles = defineControl({
    id: 'recent-files',
    type: 'menu',
    toggle: true,
    title: N_('Recent files'),
    prefsTitle: N_('Recent Files'),
    icon: 'document-open-recent-symbolic',
    choices: [
        {id: 'clear', label: N_('Clear history'), action: true},
    ],
    create(ctx) {
        const settings = ctx.settings('org.gnome.desktop.privacy', ['remember-recent-files']);
        if (!settings)
            return null;

        const sync = () => ctx.setChecked(settings.get_boolean('remember-recent-files'));
        ctx.connect(settings, 'changed::remember-recent-files', sync);
        sync();
        return {
            set: on => settings.set_boolean('remember-recent-files', on),
            activate: () => {
                const file = Gio.File.new_for_path(
                    GLib.build_filenamev([GLib.get_user_data_dir(), 'recently-used.xbel']));
                file.delete_async(GLib.PRIORITY_DEFAULT, ctx.cancellable, (source, result) => {
                    try {
                        source.delete_finish(result);
                    } catch (error) {
                        if (!error.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND) &&
                            !error.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                            ctx.notify(ctx.gettext(N_('Recent files')), error.message);
                    }
                });
            },
        };
    },
});

export default defineCategory({
    id: 'notifications-privacy',
    title: N_('Notifications & privacy'),
    prefsTitle: N_('Notifications & Privacy'),
    icon: 'preferences-system-notifications-symbolic',
    controls: [
        doNotDisturb,
        gsettingsToggle({
            id: 'lock-screen-notifications',
            title: N_('Notifications on lock screen'),
            prefsTitle: N_('Notifications on Lock Screen'),
            icon: 'system-lock-screen-symbolic',
            schema: 'org.gnome.desktop.notifications',
            key: 'show-in-lock-screen',
        }),
        gsettingsToggle({
            id: 'location-services',
            title: N_('Location services'),
            prefsTitle: N_('Location Services'),
            icon: 'location-services-active-symbolic',
            schema: 'org.gnome.system.location',
            key: 'enabled',
        }),
        gsettingsToggle({
            id: 'block-camera',
            title: N_('Block camera'),
            prefsTitle: N_('Block Camera'),
            icon: 'camera-disabled-symbolic',
            schema: 'org.gnome.desktop.privacy',
            key: 'disable-camera',
        }),
        gsettingsToggle({
            id: 'block-microphone',
            title: N_('Block microphone'),
            prefsTitle: N_('Block Microphone'),
            icon: 'microphone-disabled-symbolic',
            schema: 'org.gnome.desktop.privacy',
            key: 'disable-microphone',
        }),
        recentFiles,
    ],
});
