// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {
    defineCategory,
    defineControl,
    gsettingsChoice,
    gsettingsToggle,
    N_,
    nowSeconds,
    tomorrowSeconds,
} from './api.js';

const MINUTE_SECONDS = 60;
const HOUR_SECONDS = 60 * MINUTE_SECONDS;
const SESSION_SCHEMA = 'org.gnome.desktop.session';
const POWER_SCHEMA = 'org.gnome.settings-daemon.plugins.power';
const SCREENSAVER_SCHEMA = 'org.gnome.desktop.screensaver';

const SESSION_MANAGER_NAME = 'org.gnome.SessionManager';
const SESSION_MANAGER_PATH = '/org/gnome/SessionManager';
const SESSION_MANAGER_IFACE = 'org.gnome.SessionManager';
const SHELL_BRIGHTNESS_NAME = 'org.gnome.Shell.Brightness';
const SHELL_BRIGHTNESS_PATH = '/org/gnome/Shell/Brightness';
const SHELL_BRIGHTNESS_IFACE = 'org.gnome.Shell.Brightness';
const GSD_POWER_NAME = 'org.gnome.SettingsDaemon.Power';
const GSD_POWER_PATH = '/org/gnome/SettingsDaemon/Power';
const GSD_POWER_SCREEN_IFACE = 'org.gnome.SettingsDaemon.Power.Screen';
const SENSOR_NAME = 'net.hadess.SensorProxy';
const SENSOR_PATH = '/net/hadess/SensorProxy';
const SENSOR_IFACE = 'net.hadess.SensorProxy';
const UPOWER_NAME = 'org.freedesktop.UPower';
const UPOWER_DISPLAY_PATH = '/org/freedesktop/UPower/devices/DisplayDevice';
const UPOWER_DEVICE_IFACE = 'org.freedesktop.UPower.Device';
const POWER_PROFILES_NAME = 'org.freedesktop.UPower.PowerProfiles';
const POWER_PROFILES_PATH = '/org/freedesktop/UPower/PowerProfiles';
const POWER_PROFILES_IFACE = 'org.freedesktop.UPower.PowerProfiles';
// GnomeSession.InhibitFlags.SUSPEND (4) | GnomeSession.InhibitFlags.IDLE (8).
const KEEP_AWAKE_FLAGS = 12;
const UP_DEVICE_KIND_BATTERY = 2;

const DEFAULT_SUSPEND_TIMEOUT = 15 * MINUTE_SECONDS;

const SUSPEND_DELAYS = [
    {id: '15m', label: N_('15 minutes'), seconds: 15 * MINUTE_SECONDS},
    {id: '20m', label: N_('20 minutes'), seconds: 20 * MINUTE_SECONDS},
    {id: '30m', label: N_('30 minutes'), seconds: 30 * MINUTE_SECONDS},
    {id: '45m', label: N_('45 minutes'), seconds: 45 * MINUTE_SECONDS},
    {id: '1h', label: N_('1 hour'), seconds: HOUR_SECONDS},
    {id: '2h', label: N_('2 hours'), seconds: 2 * HOUR_SECONDS},
];

async function brightnessProxy(ctx, onChanged) {
    const gnome48 = ctx.shellVersion === 48;
    return ctx.dbusProxy({
        bus: 'session',
        name: gnome48 ? GSD_POWER_NAME : SHELL_BRIGHTNESS_NAME,
        path: gnome48 ? GSD_POWER_PATH : SHELL_BRIGHTNESS_PATH,
        iface: gnome48 ? GSD_POWER_SCREEN_IFACE : SHELL_BRIGHTNESS_IFACE,
        flags: Gio.DBusProxyFlags.DO_NOT_AUTO_START,
        onChanged,
    });
}

function hasBrightnessControl(ctx, proxy) {
    if (!proxy?.g_name_owner)
        return false;
    if (ctx.shellVersion === 48) {
        const brightness = ctx.dbusGet(proxy, 'Brightness');
        return typeof brightness === 'number' && brightness >= 0;
    }
    return ctx.dbusGet(proxy, 'HasBrightnessControl') === true;
}

function uninhibitSession(cookie) {
    if (!cookie)
        return;

    Gio.DBus.session.call(
        SESSION_MANAGER_NAME,
        SESSION_MANAGER_PATH,
        SESSION_MANAGER_IFACE,
        'Uninhibit',
        new GLib.Variant('(u)', [cookie]),
        null,
        Gio.DBusCallFlags.NO_AUTO_START,
        -1,
        null,
        (_source, result) => {
            try {
                Gio.DBus.session.call_finish(result);
            } catch {
                // Session manager already exited or cookie was already released.
            }
        });
}

// Holds a session idle and suspend inhibitor, with optional persisted timers
// so an active timer survives a screen lock cycle.
const keepAwake = defineControl({
    id: 'keep-awake',
    type: 'menu',
    toggle: true,
    title: N_('Keep awake'),
    prefsTitle: N_('Keep Awake'),
    icon: 'alarm-symbolic',
    choices: [
        {id: 'on', label: N_('On')},
        {id: '30m', label: N_('For 30 minutes')},
        {id: 'hour', label: N_('For 1 hour')},
        {id: '2h', label: N_('For 2 hours')},
        {id: 'tomorrow', label: N_('Until tomorrow')},
    ],
    async create(ctx) {
        let cookie = 0;
        let inFlight = false;
        let timer = 0;
        let active = false;
        let mode = null;
        let proxy = null;

        const stopTimer = () => {
            if (timer)
                ctx.clearTimeout(timer);
            timer = 0;
        };

        const syncUi = () => {
            ctx.setAvailable(Boolean(proxy?.g_name_owner));
            ctx.setChecked(active);
            ctx.setValue(active ? mode ?? 'on' : null);
        };

        const syncInhibitor = () => {
            const hasOwner = Boolean(proxy?.g_name_owner);
            if (!hasOwner) {
                cookie = 0;
                syncUi();
                return;
            }

            if (active && !cookie && !inFlight) {
                inFlight = true;
                Gio.DBus.session.call(
                    SESSION_MANAGER_NAME,
                    SESSION_MANAGER_PATH,
                    SESSION_MANAGER_IFACE,
                    'Inhibit',
                    new GLib.Variant('(susu)', [
                        'org.gnome.Shell.Extensions.SimpleTaskbar',
                        0,
                        ctx.gettext(N_('Keep awake')),
                        KEEP_AWAKE_FLAGS,
                    ]),
                    new GLib.VariantType('(u)'),
                    Gio.DBusCallFlags.NO_AUTO_START,
                    -1,
                    ctx.cancellable,
                    (source, result) => {
                        inFlight = false;
                        let newCookie = 0;
                        try {
                            [newCookie] = source.call_finish(result).recursiveUnpack();
                        } catch (error) {
                            if (!ctx.destroyed) {
                                Gio.DBusError.strip_remote_error(error);
                                active = false;
                                mode = null;
                                stopTimer();
                                ctx.setState(null);
                                syncUi();
                                ctx.notify(ctx.gettext(N_('Keep awake')), error.message);
                            }
                            return;
                        }

                        if (ctx.destroyed || !active || !proxy?.g_name_owner) {
                            uninhibitSession(newCookie);
                            return;
                        }
                        cookie = newCookie;
                    });
            } else if (!active && cookie) {
                const oldCookie = cookie;
                cookie = 0;
                uninhibitSession(oldCookie);
            }

            syncUi();
        };

        const turnOff = () => {
            stopTimer();
            active = false;
            mode = null;
            ctx.setState(null);
            syncInhibitor();
        };

        const turnOn = (nextMode, until) => {
            stopTimer();
            active = true;
            mode = nextMode;
            ctx.setState({mode: nextMode, until});
            if (until > 0) {
                timer = ctx.timeoutAt(until, () => {
                    timer = 0;
                    turnOff();
                });
            }
            syncInhibitor();
        };

        proxy = await ctx.dbusProxy({
            bus: 'session',
            name: SESSION_MANAGER_NAME,
            path: SESSION_MANAGER_PATH,
            iface: SESSION_MANAGER_IFACE,
            flags: Gio.DBusProxyFlags.DO_NOT_AUTO_START,
            onChanged: () => syncInhibitor(),
        });
        if (!proxy || ctx.destroyed)
            return null;

        const saved = ctx.state;
        if (saved?.mode) {
            const until = saved.until ?? 0;
            if (until > 0 && until <= nowSeconds()) {
                ctx.setState(null);
            } else {
                active = true;
                mode = saved.mode;
                if (until > 0) {
                    timer = ctx.timeoutAt(until, () => {
                        timer = 0;
                        turnOff();
                    });
                }
            }
        }
        syncInhibitor();

        return {
            set: on => {
                if (on)
                    turnOn('on', 0);
                else
                    turnOff();
            },
            select: choiceId => {
                if (choiceId === '30m')
                    turnOn(choiceId, nowSeconds() + 30 * MINUTE_SECONDS);
                else if (choiceId === 'hour')
                    turnOn(choiceId, nowSeconds() + HOUR_SECONDS);
                else if (choiceId === '2h')
                    turnOn(choiceId, nowSeconds() + 2 * HOUR_SECONDS);
                else if (choiceId === 'tomorrow')
                    turnOn(choiceId, tomorrowSeconds());
                else
                    turnOn('on', 0);
            },
            destroy: () => {
                const oldCookie = cookie;
                cookie = 0;
                active = false;
                if (proxy?.g_name_owner)
                    uninhibitSession(oldCookie);
            },
        };
    },
});

const screenBlank = gsettingsChoice({
    id: 'screen-blank',
    title: N_('Screen blank'),
    prefsTitle: N_('Screen Blank'),
    icon: 'preferences-desktop-screensaver-symbolic',
    schema: SESSION_SCHEMA,
    key: 'idle-delay',
    choices: [
        {id: '1m', label: N_('1 minute'), value: MINUTE_SECONDS},
        {id: '2m', label: N_('2 minutes'), value: 2 * MINUTE_SECONDS},
        {id: '3m', label: N_('3 minutes'), value: 3 * MINUTE_SECONDS},
        {id: '4m', label: N_('4 minutes'), value: 4 * MINUTE_SECONDS},
        {id: '5m', label: N_('5 minutes'), value: 5 * MINUTE_SECONDS},
        {id: '8m', label: N_('8 minutes'), value: 8 * MINUTE_SECONDS},
        {id: '10m', label: N_('10 minutes'), value: 10 * MINUTE_SECONDS},
        {id: '12m', label: N_('12 minutes'), value: 12 * MINUTE_SECONDS},
        {id: '15m', label: N_('15 minutes'), value: 15 * MINUTE_SECONDS},
        {id: 'never', label: N_('Never'), value: 0},
    ],
});

const automaticSuspend = defineControl({
    id: 'automatic-suspend',
    type: 'menu',
    toggle: true,
    title: N_('Automatic suspend'),
    prefsTitle: N_('Automatic Suspend'),
    icon: 'gnome-power-manager-symbolic',
    choices: SUSPEND_DELAYS.map(({id, label}) => ({id, label})),
    create(ctx) {
        const keys = [
            'sleep-inactive-ac-type',
            'sleep-inactive-ac-timeout',
            'sleep-inactive-battery-type',
            'sleep-inactive-battery-timeout',
        ];
        const settings = ctx.settings(POWER_SCHEMA, keys);
        if (!settings)
            return null;

        const sync = () => {
            const acType = settings.get_string('sleep-inactive-ac-type');
            const acTimeout = settings.get_int('sleep-inactive-ac-timeout');
            const batType = settings.get_string('sleep-inactive-battery-type');
            const batTimeout = settings.get_int('sleep-inactive-battery-timeout');
            const acOn = acType !== 'nothing' && acTimeout > 0;
            const batOn = batType !== 'nothing' && batTimeout > 0;
            const on = acOn || batOn;
            const timeout = acOn ? acTimeout : batTimeout;
            ctx.setChecked(on);
            ctx.setValue(on ? SUSPEND_DELAYS.find(delay => delay.seconds === timeout)?.id ?? null : null);
        };

        for (const key of keys)
            ctx.connect(settings, `changed::${key}`, sync);
        sync();

        return {
            set: on => {
                if (on) {
                    if (settings.get_int('sleep-inactive-ac-timeout') <= 0)
                        settings.set_int('sleep-inactive-ac-timeout', DEFAULT_SUSPEND_TIMEOUT);
                    if (settings.get_int('sleep-inactive-battery-timeout') <= 0)
                        settings.set_int('sleep-inactive-battery-timeout', DEFAULT_SUSPEND_TIMEOUT);
                    settings.set_string('sleep-inactive-ac-type', 'suspend');
                    settings.set_string('sleep-inactive-battery-type', 'suspend');
                } else {
                    settings.set_string('sleep-inactive-ac-type', 'nothing');
                    settings.set_string('sleep-inactive-battery-type', 'nothing');
                }
            },
            select: choiceId => {
                const delay = SUSPEND_DELAYS.find(other => other.id === choiceId);
                if (!delay)
                    return;

                settings.set_int('sleep-inactive-ac-timeout', delay.seconds);
                settings.set_int('sleep-inactive-battery-timeout', delay.seconds);
                settings.set_string('sleep-inactive-ac-type', 'suspend');
                settings.set_string('sleep-inactive-battery-type', 'suspend');
            },
        };
    },
});

const dimWhenIdle = defineControl({
    id: 'dim-when-idle',
    type: 'toggle',
    title: N_('Dim when idle'),
    prefsTitle: N_('Dim When Idle'),
    icon: 'display-brightness-symbolic',
    async create(ctx) {
        const settings = ctx.settings(POWER_SCHEMA, ['idle-dim']);
        if (!settings)
            return null;

        let brightness = null;
        const sync = () => {
            ctx.setAvailable(hasBrightnessControl(ctx, brightness));
            ctx.setValue(settings.get_boolean('idle-dim'));
        };
        brightness = await brightnessProxy(ctx, sync);
        if (!brightness || ctx.destroyed)
            return null;

        ctx.connect(settings, 'changed::idle-dim', sync);
        sync();
        return {set: value => settings.set_boolean('idle-dim', value)};
    },
});

const automaticBrightness = defineControl({
    id: 'automatic-brightness',
    type: 'toggle',
    title: N_('Automatic brightness'),
    prefsTitle: N_('Automatic Brightness'),
    icon: 'night-light-symbolic',
    async create(ctx) {
        const settings = ctx.settings(POWER_SCHEMA, ['ambient-enabled']);
        if (!settings)
            return null;

        let brightness = null;
        let sensor = null;
        const sync = () => {
            const available = hasBrightnessControl(ctx, brightness) &&
                Boolean(sensor?.g_name_owner) &&
                ctx.dbusGet(sensor, 'HasAmbientLight') === true;
            ctx.setAvailable(available);
            ctx.setValue(settings.get_boolean('ambient-enabled'));
        };
        brightness = await brightnessProxy(ctx, sync);
        sensor = await ctx.dbusProxy({
            bus: 'system',
            name: SENSOR_NAME,
            path: SENSOR_PATH,
            iface: SENSOR_IFACE,
            flags: Gio.DBusProxyFlags.DO_NOT_AUTO_START,
            onChanged: sync,
        });
        if (!brightness || !sensor || ctx.destroyed)
            return null;

        ctx.connect(settings, 'changed::ambient-enabled', sync);
        sync();
        return {set: value => settings.set_boolean('ambient-enabled', value)};
    },
});

const powerSaverOnLowBattery = defineControl({
    id: 'power-saver-on-low-battery',
    type: 'toggle',
    title: N_('Power saver on low battery'),
    prefsTitle: N_('Power Saver on Low Battery'),
    icon: 'power-profile-power-saver-symbolic',
    async create(ctx) {
        const settings = ctx.settings(POWER_SCHEMA, ['power-saver-profile-on-low-battery']);
        if (!settings)
            return null;

        let battery = null;
        let powerProfiles = null;
        const sync = () => {
            const available = Boolean(battery?.g_name_owner) &&
                Boolean(powerProfiles?.g_name_owner) &&
                ctx.dbusGet(battery, 'Type') === UP_DEVICE_KIND_BATTERY &&
                ctx.dbusGet(battery, 'IsPresent') !== false;
            ctx.setAvailable(available);
            ctx.setValue(settings.get_boolean('power-saver-profile-on-low-battery'));
        };
        battery = await ctx.dbusProxy({
            bus: 'system',
            name: UPOWER_NAME,
            path: UPOWER_DISPLAY_PATH,
            iface: UPOWER_DEVICE_IFACE,
            flags: Gio.DBusProxyFlags.DO_NOT_AUTO_START,
            onChanged: sync,
        });
        powerProfiles = await ctx.dbusProxy({
            bus: 'system',
            name: POWER_PROFILES_NAME,
            path: POWER_PROFILES_PATH,
            iface: POWER_PROFILES_IFACE,
            flags: Gio.DBusProxyFlags.DO_NOT_AUTO_START,
            onChanged: sync,
        });
        if (!battery || !powerProfiles || ctx.destroyed)
            return null;

        ctx.connect(settings, 'changed::power-saver-profile-on-low-battery', sync);
        sync();
        return {set: value => settings.set_boolean('power-saver-profile-on-low-battery', value)};
    },
});

const powerButtonAction = gsettingsChoice({
    id: 'power-button-action',
    title: N_('Power button action'),
    prefsTitle: N_('Power Button Action'),
    icon: 'system-shutdown-symbolic',
    schema: POWER_SCHEMA,
    key: 'power-button-action',
    choices: [
        {id: 'suspend', label: N_('Suspend')},
        {id: 'interactive', label: N_('Power off')},
        {id: 'hibernate', label: N_('Hibernate')},
        {id: 'nothing', label: N_('Nothing')},
    ],
});

const automaticScreenLock = gsettingsToggle({
    id: 'automatic-screen-lock',
    title: N_('Automatic screen lock'),
    prefsTitle: N_('Automatic Screen Lock'),
    icon: 'system-lock-screen-symbolic',
    schema: SCREENSAVER_SCHEMA,
    key: 'lock-enabled',
});

const lockDelay = gsettingsChoice({
    id: 'lock-delay',
    title: N_('Lock delay'),
    prefsTitle: N_('Lock Delay'),
    icon: 'preferences-system-time-symbolic',
    schema: SCREENSAVER_SCHEMA,
    key: 'lock-delay',
    choices: [
        {id: 'immediately', label: N_('Immediately'), value: 0},
        {id: '30s', label: N_('30 seconds'), value: 30},
        {id: '1m', label: N_('1 minute'), value: MINUTE_SECONDS},
        {id: '2m', label: N_('2 minutes'), value: 2 * MINUTE_SECONDS},
        {id: '3m', label: N_('3 minutes'), value: 3 * MINUTE_SECONDS},
        {id: '5m', label: N_('5 minutes'), value: 5 * MINUTE_SECONDS},
        {id: '30m', label: N_('30 minutes'), value: 30 * MINUTE_SECONDS},
        {id: '1h', label: N_('1 hour'), value: HOUR_SECONDS},
    ],
});

export default defineCategory({
    id: 'power-screen',
    title: N_('Power & screen'),
    prefsTitle: N_('Power & Screen'),
    icon: 'gnome-power-manager-symbolic',
    controls: [
        keepAwake,
        screenBlank,
        automaticSuspend,
        dimWhenIdle,
        automaticBrightness,
        powerSaverOnLowBattery,
        powerButtonAction,
        automaticScreenLock,
        lockDelay,
    ],
});
