// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {
    defineCategory,
    defineControl,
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

export default defineCategory({
    id: 'notifications-privacy',
    title: N_('Notifications & privacy'),
    prefsTitle: N_('Notifications & Privacy'),
    icon: 'preferences-system-notifications-symbolic',
    controls: [
        doNotDisturb,
    ],
});
