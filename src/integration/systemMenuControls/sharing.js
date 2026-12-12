// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import GLib from 'gi://GLib';

import {defineCategory, defineControl, N_} from './api.js';

const RDP_SCHEMA = 'org.gnome.desktop.remote-desktop.rdp';
const RDP_UNIT = 'gnome-remote-desktop.service';
const SHARING_BUS = 'org.gnome.SettingsDaemon.Sharing';
const SHARING_PATH = '/org/gnome/SettingsDaemon/Sharing';
const SHARING_SERVICE_SCHEMA = 'org.gnome.settings-daemon.plugins.sharing.service';
const SHARING_AVAILABLE = 3;

// Remote desktop over RDP. The key alone does nothing while the daemon
// doesn't run, so turning it on also starts the daemon, as GNOME Settings
// does. The password is set in GNOME Settings.
const remoteDesktop = defineControl({
    id: 'remote-desktop',
    type: 'toggle',
    title: N_('Remote desktop'),
    prefsTitle: N_('Remote Desktop'),
    icon: 'preferences-desktop-remote-desktop-symbolic',
    async create(ctx) {
        const settings = ctx.settings(RDP_SCHEMA, ['enable']);
        if (!settings)
            return null;
        const service = await ctx.run(['systemctl', '--user', 'cat', RDP_UNIT]);
        if (!service.ok || ctx.destroyed)
            return null;

        const sync = () => ctx.setValue(settings.get_boolean('enable'));
        ctx.connect(settings, 'changed::enable', sync);
        sync();
        return {
            set: async on => {
                settings.set_boolean('enable', on);
                if (!on)
                    return;
                const result = await ctx.run(['systemctl', '--user', 'enable', '--now', RDP_UNIT]);
                if (!result.ok && !ctx.destroyed)
                    ctx.notify(ctx.gettext(N_('Remote desktop')), result.message);
            },
        };
    },
});

// A service that GNOME shares on chosen networks only: the switch shares it
// on the current network. It needs a network that allows sharing.
function networkSharingToggle({service, installed, ...control}) {
    return defineControl({
        ...control,
        type: 'toggle',
        async create(ctx) {
            const settings = ctx.settings(SHARING_SERVICE_SCHEMA, ['enabled-connections'],
                `/org/gnome/settings-daemon/plugins/sharing/${service}/`);
            if (!settings || !installed(ctx))
                return null;

            let proxy = null;
            const sync = () => {
                const network = ctx.dbusGet(proxy, 'CurrentNetwork');
                ctx.setAvailable(Boolean(network) && ctx.dbusGet(proxy, 'SharingStatus') === SHARING_AVAILABLE);
                ctx.setValue(Boolean(network) && settings.get_strv('enabled-connections').includes(network));
            };
            proxy = await ctx.dbusProxy({
                bus: 'session',
                name: SHARING_BUS,
                path: SHARING_PATH,
                iface: SHARING_BUS,
                onChanged: sync,
            });
            if (!proxy)
                return null;

            ctx.connect(settings, 'changed::enabled-connections', sync);
            sync();
            return {
                set: async on => {
                    const call = on
                        ? {method: 'EnableService', params: new GLib.Variant('(s)', [service])}
                        : {
                            method: 'DisableService',
                            params: new GLib.Variant('(ss)', [service, ctx.dbusGet(proxy, 'CurrentNetwork') ?? '']),
                        };
                    await ctx.dbusCall({bus: 'session', name: SHARING_BUS, path: SHARING_PATH, iface: SHARING_BUS, ...call});
                    if (!ctx.destroyed)
                        sync();
                },
            };
        },
    });
}

export default defineCategory({
    id: 'sharing',
    title: N_('Sharing'),
    icon: 'preferences-system-sharing-symbolic',
    controls: [
        remoteDesktop,
        networkSharingToggle({
            id: 'file-sharing',
            title: N_('File sharing'),
            prefsTitle: N_('File Sharing'),
            icon: 'folder-publicshare-symbolic',
            service: 'gnome-user-share-webdav',
            installed: ctx => ctx.settings('org.gnome.desktop.file-sharing') !== null,
        }),
        networkSharingToggle({
            id: 'media-sharing',
            title: N_('Media sharing'),
            prefsTitle: N_('Media Sharing'),
            icon: 'applications-multimedia-symbolic',
            service: 'rygel',
            installed: () => GLib.find_program_in_path('rygel') !== null,
        }),
    ],
});
