// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {defineCategory, defineControl, N_} from './api.js';

const LOGIN1_NAME = 'org.freedesktop.login1';
const LOGIN1_PATH = '/org/freedesktop/login1';
const LOGIN1_MANAGER_IFACE = 'org.freedesktop.login1.Manager';

const UPOWER_NAME = 'org.freedesktop.UPower';
const UPOWER_PATH = '/org/freedesktop/UPower';
const UPOWER_IFACE = 'org.freedesktop.UPower';
const UPOWER_DEVICE_IFACE = 'org.freedesktop.UPower.Device';
const UP_DEVICE_KIND_BATTERY = 2;

const BLUEZ_NAME = 'org.bluez';
const BLUEZ_ADAPTER_IFACE = 'org.bluez.Adapter1';
const OBJECT_MANAGER_IFACE = 'org.freedesktop.DBus.ObjectManager';

const NM_NAME = 'org.freedesktop.NetworkManager';
const NM_PATH = '/org/freedesktop/NetworkManager';
const NM_IFACE = 'org.freedesktop.NetworkManager';
const NM_ACTIVE_IFACE = 'org.freedesktop.NetworkManager.Connection.Active';
const NM_SETTINGS_CONN_IFACE = 'org.freedesktop.NetworkManager.Settings.Connection';
const NM_PERM_NETWORK = 'org.freedesktop.NetworkManager.enable-disable-network';
const NM_METERED_YES = 1;
const NM_METERED_NO = 2;
const NM_METERED_GUESS_YES = 3;
const NM_UPDATE2_TO_DISK = 1;

function systemBus() {
    try {
        return Gio.DBus.system;
    } catch {
        return null;
    }
}

function callSystemVariant(ctx, {name, path, iface, method, params = null, replyType = null}) {
    const bus = systemBus();
    if (!bus)
        return Promise.resolve({ok: false, variant: null, message: ''});

    return new Promise(resolve => {
        bus.call(
            name,
            path,
            iface,
            method,
            params,
            replyType ? new GLib.VariantType(replyType) : null,
            Gio.DBusCallFlags.NONE,
            -1,
            ctx.cancellable,
            (source, result) => {
                try {
                    const variant = source.call_finish(result);
                    resolve({ok: true, variant, message: ''});
                } catch (error) {
                    const cancelled = ctx.destroyed ||
                        error.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED);
                    Gio.DBusError.strip_remote_error(error);
                    resolve({ok: false, variant: null, cancelled, message: error.message});
                }
            });
    });
}

async function callSystem(ctx, options) {
    const reply = await callSystemVariant(ctx, options);
    if (!reply.ok)
        return reply;
    return {ok: true, value: reply.variant.recursiveUnpack(), message: ''};
}

function canAnswerAllowed(answer) {
    return answer === 'yes' || answer === 'challenge';
}

async function canLoginAction(ctx, method) {
    const reply = await callSystem(ctx, {
        name: LOGIN1_NAME,
        path: LOGIN1_PATH,
        iface: LOGIN1_MANAGER_IFACE,
        method,
        replyType: '(s)',
    });
    return reply.ok && canAnswerAllowed(reply.value[0]);
}

async function triggerReboot(ctx, title) {
    const systemActions = ctx.modules.SystemActions?.getDefault?.();
    if (systemActions?.can_restart) {
        systemActions.activateRestart();
        return;
    }

    const reboot = await callSystem(ctx, {
        name: LOGIN1_NAME,
        path: LOGIN1_PATH,
        iface: LOGIN1_MANAGER_IFACE,
        method: 'Reboot',
        params: new GLib.Variant('(b)', [true]),
    });
    if (!reboot.ok && !reboot.cancelled)
        ctx.notify(ctx.gettext(title), reboot.message);
}

function createLoginSleepButton({id, title, prefsTitle, icon, canMethod, actionMethod}) {
    return defineControl({
        id,
        type: 'button',
        title,
        ...(prefsTitle ? {prefsTitle} : {}),
        icon,
        async create(ctx) {
            let seq = 0;
            let proxy = null;

            const sync = async () => {
                const currentSeq = ++seq;
                if (!proxy?.g_name_owner) {
                    ctx.setAvailable(false);
                    return;
                }
                const allowed = await canLoginAction(ctx, canMethod);
                if (!ctx.destroyed && currentSeq === seq)
                    ctx.setAvailable(Boolean(proxy?.g_name_owner) && allowed);
            };

            proxy = await ctx.dbusProxy({
                bus: 'system',
                name: LOGIN1_NAME,
                path: LOGIN1_PATH,
                iface: LOGIN1_MANAGER_IFACE,
                flags: Gio.DBusProxyFlags.DO_NOT_AUTO_START,
                onChanged: () => sync(),
            });
            if (!proxy || ctx.destroyed)
                return null;

            await sync();
            if (ctx.destroyed)
                return null;

            return {
                activate: async () => {
                    const reply = await callSystem(ctx, {
                        name: LOGIN1_NAME,
                        path: LOGIN1_PATH,
                        iface: LOGIN1_MANAGER_IFACE,
                        method: actionMethod,
                        params: new GLib.Variant('(b)', [true]),
                    });
                    if (!reply.ok && !reply.cancelled)
                        ctx.notify(ctx.gettext(title), reply.message);
                },
                refresh: () => sync(),
            };
        },
    });
}

function closeFd(fd) {
    if (fd < 0)
        return;
    try {
        GLib.close(fd);
    } catch {
        // Descriptor was already closed.
    }
}

const dontSuspendOnLidClose = defineControl({
    id: 'dont-suspend-on-lid-close',
    type: 'toggle',
    title: N_("Don't suspend on lid close"),
    prefsTitle: N_("Don't Suspend on Lid Close"),
    icon: 'computer-symbolic',
    async create(ctx) {
        const bus = systemBus();
        if (!bus)
            return null;

        let inhibitFd = -1;
        let inFlight = false;
        let desired = Boolean(ctx.state?.enabled);
        let loginProxy = null;
        let upowerProxy = null;

        const isAvailable = () => {
            if (!loginProxy?.g_name_owner || !upowerProxy?.g_name_owner)
                return false;
            return ctx.dbusGet(upowerProxy, 'LidIsPresent') === true;
        };

        const syncUi = available => {
            ctx.setAvailable(available);
            ctx.setValue(desired && (inhibitFd >= 0 || inFlight));
        };

        const sync = () => {
            const available = isAvailable();
            if (!available) {
                closeFd(inhibitFd);
                inhibitFd = -1;
                syncUi(false);
                return;
            }

            if (desired && inhibitFd < 0 && !inFlight) {
                inFlight = true;
                bus.call_with_unix_fd_list(
                    LOGIN1_NAME,
                    LOGIN1_PATH,
                    LOGIN1_MANAGER_IFACE,
                    'Inhibit',
                    new GLib.Variant('(ssss)', [
                        'handle-lid-switch',
                        'Simple Taskbar',
                        ctx.gettext(N_("Don't suspend on lid close")),
                        'block',
                    ]),
                    new GLib.VariantType('(h)'),
                    Gio.DBusCallFlags.NONE,
                    -1,
                    null,
                    ctx.cancellable,
                    (source, result) => {
                        inFlight = false;
                        let fds = [];
                        try {
                            const [, fdList] = source.call_with_unix_fd_list_finish(result);
                            fds = fdList?.steal_fds() ?? [];
                        } catch (error) {
                            if (!ctx.destroyed) {
                                Gio.DBusError.strip_remote_error(error);
                                desired = false;
                                ctx.setState(null);
                                syncUi(isAvailable());
                                ctx.notify(ctx.gettext(N_("Don't suspend on lid close")), error.message);
                            }
                            return;
                        }

                        if (ctx.destroyed || !desired || !isAvailable() || fds.length === 0) {
                            for (const fd of fds)
                                closeFd(fd);
                            if (!ctx.destroyed)
                                syncUi(isAvailable());
                            return;
                        }

                        inhibitFd = fds[0];
                        for (let i = 1; i < fds.length; i++)
                            closeFd(fds[i]);
                        syncUi(true);
                    });
            } else if (!desired && inhibitFd >= 0) {
                closeFd(inhibitFd);
                inhibitFd = -1;
            }

            syncUi(true);
        };

        loginProxy = await ctx.dbusProxy({
            bus: 'system',
            name: LOGIN1_NAME,
            path: LOGIN1_PATH,
            iface: LOGIN1_MANAGER_IFACE,
            flags: Gio.DBusProxyFlags.DO_NOT_AUTO_START,
            onChanged: () => sync(),
        });
        if (!loginProxy || ctx.destroyed)
            return null;

        upowerProxy = await ctx.dbusProxy({
            bus: 'system',
            name: UPOWER_NAME,
            path: UPOWER_PATH,
            iface: UPOWER_IFACE,
            flags: Gio.DBusProxyFlags.DO_NOT_AUTO_START,
            onChanged: () => sync(),
        });
        if (ctx.destroyed)
            return null;

        sync();

        return {
            set: enable => {
                desired = Boolean(enable);
                ctx.setState(desired ? {enabled: true} : null);
                sync();
            },
            destroy: () => {
                desired = false;
                closeFd(inhibitFd);
                inhibitFd = -1;
            },
        };
    },
});

const hibernate = createLoginSleepButton({
    id: 'hibernate',
    title: N_('Hibernate'),
    icon: 'gnome-power-manager-symbolic',
    canMethod: 'CanHibernate',
    actionMethod: 'Hibernate',
});

const hybridSleep = createLoginSleepButton({
    id: 'hybrid-sleep',
    title: N_('Hybrid sleep'),
    prefsTitle: N_('Hybrid Sleep'),
    icon: 'weather-clear-night-symbolic',
    canMethod: 'CanHybridSleep',
    actionMethod: 'HybridSleep',
});

const firmwareSetup = defineControl({
    id: 'firmware-setup',
    type: 'button',
    title: N_('Restart into firmware setup'),
    prefsTitle: N_('Restart into Firmware Setup'),
    icon: 'system-reboot-symbolic',
    async create(ctx) {
        let seq = 0;
        let proxy = null;

        const sync = async () => {
            const currentSeq = ++seq;
            if (!proxy?.g_name_owner) {
                ctx.setAvailable(false);
                return;
            }
            const [canFirmware, canReboot] = await Promise.all([
                canLoginAction(ctx, 'CanRebootToFirmwareSetup'),
                canLoginAction(ctx, 'CanReboot'),
            ]);
            if (!ctx.destroyed && currentSeq === seq)
                ctx.setAvailable(Boolean(proxy?.g_name_owner) && canFirmware && canReboot);
        };

        proxy = await ctx.dbusProxy({
            bus: 'system',
            name: LOGIN1_NAME,
            path: LOGIN1_PATH,
            iface: LOGIN1_MANAGER_IFACE,
            flags: Gio.DBusProxyFlags.DO_NOT_AUTO_START,
            onChanged: () => sync(),
        });
        if (!proxy || ctx.destroyed)
            return null;

        await sync();
        if (ctx.destroyed)
            return null;

        return {
            activate: async () => {
                const reply = await callSystem(ctx, {
                    name: LOGIN1_NAME,
                    path: LOGIN1_PATH,
                    iface: LOGIN1_MANAGER_IFACE,
                    method: 'SetRebootToFirmwareSetup',
                    params: new GLib.Variant('(b)', [true]),
                });
                if (!reply.ok) {
                    if (!reply.cancelled)
                        ctx.notify(ctx.gettext(N_('Restart into firmware setup')), reply.message);
                    return;
                }
                await triggerReboot(ctx, N_('Restart into firmware setup'));
            },
            refresh: () => sync(),
        };
    },
});

const bootEntry = defineControl({
    id: 'boot-entry',
    type: 'menu',
    title: N_('Restart into another boot entry'),
    prefsTitle: N_('Restart into Another Boot Entry'),
    icon: 'drive-harddisk-system-symbolic',
    async create(ctx) {
        let seq = 0;
        let proxy = null;

        const sync = async () => {
            const currentSeq = ++seq;
            const entries = ctx.dbusGet(proxy, 'BootLoaderEntries');
            if (!proxy?.g_name_owner || !Array.isArray(entries) || entries.length === 0) {
                ctx.setChoices([]);
                ctx.setAvailable(false);
                return;
            }

            const [canEntry, canReboot] = await Promise.all([
                canLoginAction(ctx, 'CanRebootToBootLoaderEntry'),
                canLoginAction(ctx, 'CanReboot'),
            ]);
            if (ctx.destroyed || currentSeq !== seq)
                return;

            const latest = ctx.dbusGet(proxy, 'BootLoaderEntries');
            const validEntries = Array.isArray(latest) ? latest.filter(item => typeof item === 'string' && item.length > 0) : [];
            const available = Boolean(proxy?.g_name_owner) && canEntry && canReboot && validEntries.length > 0;
            ctx.setChoices(validEntries.map(entry => ({id: entry, label: entry, action: true})));
            ctx.setAvailable(available);
        };

        proxy = await ctx.dbusProxy({
            bus: 'system',
            name: LOGIN1_NAME,
            path: LOGIN1_PATH,
            iface: LOGIN1_MANAGER_IFACE,
            flags: Gio.DBusProxyFlags.DO_NOT_AUTO_START,
            onChanged: () => sync(),
        });
        if (!proxy || ctx.destroyed)
            return null;

        await sync();
        if (ctx.destroyed)
            return null;

        return {
            activate: async entryId => {
                if (!entryId)
                    return;

                const reply = await callSystem(ctx, {
                    name: LOGIN1_NAME,
                    path: LOGIN1_PATH,
                    iface: LOGIN1_MANAGER_IFACE,
                    method: 'SetRebootToBootLoaderEntry',
                    params: new GLib.Variant('(s)', [entryId]),
                });
                if (!reply.ok) {
                    if (!reply.cancelled)
                        ctx.notify(ctx.gettext(N_('Restart into another boot entry')), reply.message);
                    return;
                }
                await triggerReboot(ctx, N_('Restart into another boot entry'));
            },
            refresh: () => sync(),
        };
    },
});

const batteryChargeLimit = defineControl({
    id: 'battery-charge-limit',
    type: 'toggle',
    title: N_('Battery charge limit'),
    prefsTitle: N_('Battery Charge Limit'),
    icon: 'battery-good-charging-symbolic',
    async create(ctx) {
        const deviceEntries = new Map();
        let seq = 0;
        let upowerProxy = null;

        const clearDevices = () => {
            for (const {proxy, signalId} of deviceEntries.values())
                ctx.disconnect(proxy, signalId);
            deviceEntries.clear();
        };

        const supportedBatteries = () => [...deviceEntries.values()]
            .map(entry => entry.proxy)
            .filter(dev =>
                ctx.dbusGet(dev, 'Type') === UP_DEVICE_KIND_BATTERY &&
                ctx.dbusGet(dev, 'PowerSupply') === true &&
                ctx.dbusGet(dev, 'IsPresent') !== false &&
                ctx.dbusGet(dev, 'ChargeThresholdSupported') === true);

        const syncState = () => {
            if (!upowerProxy?.g_name_owner) {
                ctx.setAvailable(false);
                return;
            }
            const batteries = supportedBatteries();
            ctx.setAvailable(batteries.length > 0);
            if (batteries.length > 0)
                ctx.setValue(batteries.every(dev => ctx.dbusGet(dev, 'ChargeThresholdEnabled') === true));
        };

        const addDevice = async path => {
            if (deviceEntries.has(path) || ctx.destroyed)
                return;
            const devProxy = await ctx.dbusProxy({
                bus: 'system',
                name: UPOWER_NAME,
                path,
                iface: UPOWER_DEVICE_IFACE,
                flags: Gio.DBusProxyFlags.DO_NOT_AUTO_START,
            });
            if (!devProxy || ctx.destroyed || deviceEntries.has(path) || !upowerProxy?.g_name_owner)
                return;
            const signalId = ctx.connect(devProxy, 'g-properties-changed', () => syncState());
            deviceEntries.set(path, {proxy: devProxy, signalId});
            syncState();
        };

        const removeDevice = path => {
            const entry = deviceEntries.get(path);
            if (!entry)
                return;
            ctx.disconnect(entry.proxy, entry.signalId);
            deviceEntries.delete(path);
            syncState();
        };

        const reloadDevices = async () => {
            const currentSeq = ++seq;
            clearDevices();
            if (!upowerProxy?.g_name_owner) {
                ctx.setAvailable(false);
                return;
            }

            const reply = await callSystem(ctx, {
                name: UPOWER_NAME,
                path: UPOWER_PATH,
                iface: UPOWER_IFACE,
                method: 'EnumerateDevices',
                replyType: '(ao)',
            });
            if (ctx.destroyed || currentSeq !== seq)
                return;
            if (!reply.ok) {
                ctx.setAvailable(false);
                return;
            }

            const [paths] = reply.value;
            await Promise.all(paths.map(path => addDevice(path)));
            if (!ctx.destroyed && currentSeq === seq)
                syncState();
        };

        upowerProxy = await ctx.dbusProxy({
            bus: 'system',
            name: UPOWER_NAME,
            path: UPOWER_PATH,
            iface: UPOWER_IFACE,
            flags: Gio.DBusProxyFlags.DO_NOT_AUTO_START,
        });
        if (!upowerProxy || ctx.destroyed)
            return null;

        ctx.connect(upowerProxy, 'notify::g-name-owner', () => reloadDevices());
        ctx.connect(upowerProxy, 'g-signal', (_proxy, _sender, signalName, params) => {
            if (signalName === 'DeviceAdded') {
                const [path] = params.recursiveUnpack();
                addDevice(path);
            } else if (signalName === 'DeviceRemoved') {
                const [path] = params.recursiveUnpack();
                removeDevice(path);
            }
        });

        await reloadDevices();
        if (ctx.destroyed)
            return null;

        return {
            set: async enable => {
                const batteries = supportedBatteries();
                if (batteries.length === 0)
                    return;

                for (const dev of batteries) {
                    const reply = await callSystem(ctx, {
                        name: UPOWER_NAME,
                        path: dev.g_object_path,
                        iface: UPOWER_DEVICE_IFACE,
                        method: 'EnableChargeThreshold',
                        params: new GLib.Variant('(b)', [Boolean(enable)]),
                    });
                    if (!reply.ok) {
                        if (!reply.cancelled)
                            ctx.notify(ctx.gettext(N_('Battery charge limit')), reply.message);
                        syncState();
                        return;
                    }
                }
            },
            destroy: clearDevices,
        };
    },
});

const bluetoothDiscoverable = defineControl({
    id: 'bluetooth-discoverable',
    type: 'toggle',
    title: N_('Bluetooth discoverable'),
    prefsTitle: N_('Bluetooth Discoverable'),
    icon: 'bluetooth-active-symbolic',
    create(ctx) {
        const bus = systemBus();
        if (!bus)
            return null;

        const adapters = new Map();
        let objectManagerSub = 0;
        let hasOwner = false;
        let seq = 0;

        const clearAdapters = () => {
            for (const {proxy, signalId} of adapters.values())
                ctx.disconnect(proxy, signalId);
            adapters.clear();
        };

        const unsubscribeSignals = () => {
            if (objectManagerSub) {
                bus.signal_unsubscribe(objectManagerSub);
                objectManagerSub = 0;
            }
        };

        const poweredAdapters = () => [...adapters.values()]
            .map(entry => entry.proxy)
            .filter(adapter => ctx.dbusGet(adapter, 'Powered') === true);

        const syncState = () => {
            if (!hasOwner) {
                ctx.setAvailable(false);
                return;
            }
            const active = poweredAdapters();
            ctx.setAvailable(active.length > 0);
            if (active.length > 0)
                ctx.setValue(active.some(adapter => ctx.dbusGet(adapter, 'Discoverable') === true));
        };

        const reloadAdapters = async () => {
            const currentSeq = ++seq;
            clearAdapters();
            if (!hasOwner) {
                syncState();
                return;
            }

            const reply = await callSystemVariant(ctx, {
                name: BLUEZ_NAME,
                path: '/',
                iface: OBJECT_MANAGER_IFACE,
                method: 'GetManagedObjects',
                replyType: '(a{oa{sa{sv}}})',
            });
            if (ctx.destroyed || currentSeq !== seq || !hasOwner)
                return;
            if (!reply.ok) {
                syncState();
                return;
            }

            const objects = reply.variant.get_child_value(0);
            const count = objects.n_children();
            const paths = [];
            for (let i = 0; i < count; i++) {
                const entry = objects.get_child_value(i);
                const [objectPath] = entry.get_child_value(0).get_string();
                const interfaces = entry.get_child_value(1);
                if (interfaces.lookup_value(BLUEZ_ADAPTER_IFACE, null) !== null)
                    paths.push(objectPath);
            }

            await Promise.all(paths.map(async path => {
                const proxy = await ctx.dbusProxy({
                    bus: 'system',
                    name: BLUEZ_NAME,
                    path,
                    iface: BLUEZ_ADAPTER_IFACE,
                    flags: Gio.DBusProxyFlags.DO_NOT_AUTO_START,
                });
                if (!proxy || ctx.destroyed || currentSeq !== seq || adapters.has(path) || !hasOwner)
                    return;
                const signalId = ctx.connect(proxy, 'g-properties-changed', () => syncState());
                adapters.set(path, {proxy, signalId});
            }));
            if (!ctx.destroyed && currentSeq === seq)
                syncState();
        };

        ctx.setAvailable(false);
        ctx.watchName({
            bus: 'system',
            name: BLUEZ_NAME,
            onAppeared: () => {
                hasOwner = true;
                unsubscribeSignals();
                objectManagerSub = bus.signal_subscribe(
                    BLUEZ_NAME,
                    OBJECT_MANAGER_IFACE,
                    null,
                    '/',
                    null,
                    Gio.DBusSignalFlags.NONE,
                    (_conn, _sender, _path, _iface, signalName) => {
                        if (signalName === 'InterfacesAdded' || signalName === 'InterfacesRemoved')
                            reloadAdapters();
                    });
                reloadAdapters();
            },
            onVanished: () => {
                hasOwner = false;
                unsubscribeSignals();
                clearAdapters();
                syncState();
            },
        });

        return {
            set: async enable => {
                const active = poweredAdapters();
                if (active.length === 0)
                    return;

                for (const adapter of active) {
                    const reply = await callSystem(ctx, {
                        name: BLUEZ_NAME,
                        path: adapter.g_object_path,
                        iface: 'org.freedesktop.DBus.Properties',
                        method: 'Set',
                        params: new GLib.Variant('(ssv)', [
                            BLUEZ_ADAPTER_IFACE,
                            'Discoverable',
                            new GLib.Variant('b', Boolean(enable)),
                        ]),
                    });
                    if (!reply.ok) {
                        if (!reply.cancelled)
                            ctx.notify(ctx.gettext(N_('Bluetooth discoverable')), reply.message);
                        syncState();
                        return;
                    }
                }
            },
            destroy: () => {
                hasOwner = false;
                unsubscribeSignals();
                clearAdapters();
            },
        };
    },
});

const meteredConnection = defineControl({
    id: 'metered-connection',
    type: 'toggle',
    title: N_('Metered connection'),
    prefsTitle: N_('Metered Connection'),
    icon: 'network-transmit-receive-symbolic',
    async create(ctx) {
        let nmProxy = null;

        const primaryPath = () => {
            const path = ctx.dbusGet(nmProxy, 'PrimaryConnection');
            return typeof path === 'string' && path.length > 1 && path !== '/' ? path : null;
        };

        const sync = () => {
            const activePath = nmProxy?.g_name_owner ? primaryPath() : null;
            const metered = ctx.dbusGet(nmProxy, 'Metered');
            const available = Boolean(activePath) && typeof metered === 'number';
            ctx.setAvailable(available);
            if (available)
                ctx.setValue(metered === NM_METERED_YES || metered === NM_METERED_GUESS_YES);
        };

        nmProxy = await ctx.dbusProxy({
            bus: 'system',
            name: NM_NAME,
            path: NM_PATH,
            iface: NM_IFACE,
            flags: Gio.DBusProxyFlags.DO_NOT_AUTO_START,
            onChanged: () => sync(),
        });
        if (!nmProxy || ctx.destroyed)
            return null;

        sync();

        return {
            set: async enable => {
                const activePath = primaryPath();
                if (!activePath)
                    return;

                const activePropsReply = await callSystem(ctx, {
                    name: NM_NAME,
                    path: activePath,
                    iface: 'org.freedesktop.DBus.Properties',
                    method: 'GetAll',
                    params: new GLib.Variant('(s)', [NM_ACTIVE_IFACE]),
                    replyType: '(a{sv})',
                });
                if (!activePropsReply.ok) {
                    if (!activePropsReply.cancelled)
                        ctx.notify(ctx.gettext(N_('Metered connection')), activePropsReply.message);
                    sync();
                    return;
                }

                const [activeProps] = activePropsReply.value;
                const connectionPath = activeProps.Connection;
                if (typeof connectionPath !== 'string' || connectionPath.length <= 1 || connectionPath === '/') {
                    sync();
                    return;
                }

                const settingsReply = await callSystemVariant(ctx, {
                    name: NM_NAME,
                    path: connectionPath,
                    iface: NM_SETTINGS_CONN_IFACE,
                    method: 'GetSettings',
                    replyType: '(a{sa{sv}})',
                });
                if (!settingsReply.ok) {
                    if (!settingsReply.cancelled)
                        ctx.notify(ctx.gettext(N_('Metered connection')), settingsReply.message);
                    sync();
                    return;
                }

                // deepUnpack() unpacks the outer dictionaries while keeping
                // each 'v' entry's inner GLib.Variant intact for Update2.
                const [sections] = settingsReply.variant.deepUnpack();
                sections.connection = {
                    ...(sections.connection ?? {}),
                    metered: new GLib.Variant('i', enable ? NM_METERED_YES : NM_METERED_NO),
                };

                const updateReply = await callSystem(ctx, {
                    name: NM_NAME,
                    path: connectionPath,
                    iface: NM_SETTINGS_CONN_IFACE,
                    method: 'Update2',
                    params: new GLib.Variant('(a{sa{sv}}ua{sv})', [sections, NM_UPDATE2_TO_DISK, {}]),
                    replyType: '(a{sv})',
                });
                if (!updateReply.ok) {
                    if (!updateReply.cancelled)
                        ctx.notify(ctx.gettext(N_('Metered connection')), updateReply.message);
                    sync();
                }
            },
        };
    },
});

const networking = defineControl({
    id: 'networking',
    type: 'toggle',
    title: N_('Networking'),
    icon: 'preferences-system-network-symbolic',
    async create(ctx) {
        let nmProxy = null;
        let canControl = false;
        let permSeq = 0;

        const syncUi = () => {
            const enabled = ctx.dbusGet(nmProxy, 'NetworkingEnabled');
            const available = Boolean(nmProxy?.g_name_owner) && typeof enabled === 'boolean' && canControl;
            ctx.setAvailable(available);
            if (available)
                ctx.setValue(enabled);
        };

        const refreshPermissions = async () => {
            const currentSeq = ++permSeq;
            if (!nmProxy?.g_name_owner) {
                syncUi();
                return;
            }
            const reply = await callSystem(ctx, {
                name: NM_NAME,
                path: NM_PATH,
                iface: NM_IFACE,
                method: 'GetPermissions',
                replyType: '(a{ss})',
            });
            if (ctx.destroyed || currentSeq !== permSeq)
                return;
            if (reply.ok) {
                const [perms] = reply.value;
                canControl = perms[NM_PERM_NETWORK] !== 'no';
            } else {
                canControl = false;
            }
            syncUi();
        };

        nmProxy = await ctx.dbusProxy({
            bus: 'system',
            name: NM_NAME,
            path: NM_PATH,
            iface: NM_IFACE,
            flags: Gio.DBusProxyFlags.DO_NOT_AUTO_START,
            onChanged: () => syncUi(),
        });
        if (!nmProxy || ctx.destroyed)
            return null;

        ctx.connect(nmProxy, 'notify::g-name-owner', () => refreshPermissions());
        ctx.connect(nmProxy, 'g-signal', (_proxy, _sender, signalName) => {
            if (signalName === 'CheckPermissions')
                refreshPermissions();
        });

        await refreshPermissions();
        if (ctx.destroyed)
            return null;

        return {
            set: async enable => {
                const reply = await callSystem(ctx, {
                    name: NM_NAME,
                    path: NM_PATH,
                    iface: NM_IFACE,
                    method: 'Enable',
                    params: new GLib.Variant('(b)', [Boolean(enable)]),
                });
                if (!reply.ok && !reply.cancelled) {
                    ctx.notify(ctx.gettext(N_('Networking')), reply.message);
                    syncUi();
                }
            },
            refresh: () => refreshPermissions(),
        };
    },
});

export default defineCategory({
    id: 'system',
    title: N_('System'),
    icon: 'computer-symbolic',
    controls: [
        dontSuspendOnLidClose,
        hibernate,
        hybridSleep,
        firmwareSetup,
        bootEntry,
        batteryChargeLimit,
        bluetoothDiscoverable,
        meteredConnection,
        networking,
    ],
});
