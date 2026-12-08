// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {actionButton, defineCategory, defineControl, N_} from './api.js';

const SETTINGS_PROGRAM = 'gnome-control-center';

// The pages of GNOME Settings by their panel name, which is the same on
// GNOME 48 to 51.
const SETTINGS_PAGES = [
    {id: 'wifi', label: N_('Wi-Fi')},
    {id: 'network', label: N_('Network')},
    {id: 'bluetooth', label: N_('Bluetooth')},
    {id: 'display', label: N_('Displays')},
    {id: 'sound', label: N_('Sound')},
    {id: 'power', label: N_('Power')},
    {id: 'background', label: N_('Appearance')},
    {id: 'notifications', label: N_('Notifications')},
    {id: 'multitasking', label: N_('Multitasking')},
    {id: 'applications', label: N_('Apps')},
    {id: 'mouse', label: N_('Mouse & touchpad')},
    {id: 'keyboard', label: N_('Keyboard')},
    {id: 'printers', label: N_('Printers')},
    {id: 'universal-access', label: N_('Accessibility')},
    {id: 'privacy', label: N_('Privacy & security')},
    {id: 'system', label: N_('System')},
].map(page => ({...page, action: true}));

const TERMINAL_SCHEMA = 'org.gnome.desktop.default-applications.terminal';
const TERMINAL_KEY = 'exec';
const TERMINAL_LAUNCHER = 'xdg-terminal-exec';
const TERMINAL_APPS = [
    'org.gnome.Ptyxis.desktop',
    'org.gnome.Console.desktop',
    'org.gnome.Terminal.desktop',
];

const SYSTEM_MONITOR_APPS = [
    'org.gnome.SystemMonitor.desktop',
    'net.nokyan.Resources.desktop',
    'org.gnome.Resources.desktop',
    'io.missioncenter.MissionCenter.desktop',
];

const EXTENSIONS_APPS = [
    'org.gnome.Extensions.desktop',
    'org.gnome.Shell.Extensions.desktop',
    'com.mattjakeman.ExtensionManager.desktop',
];

const DIRECTORY_TYPE = 'inode/directory';

function findApp(ctx, desktopIds) {
    const appSystem = ctx.modules.Shell.AppSystem.get_default();
    return desktopIds.map(id => appSystem.lookup_app(id)).find(Boolean) ?? null;
}

// Hides the control while available() is false, and checks again when
// applications are installed or removed.
function followInstalledApps(ctx, available) {
    const sync = () => ctx.setAvailable(available());
    ctx.connect(ctx.modules.Shell.AppSystem.get_default(), 'installed-changed', sync);
    sync();
    return sync;
}

// A button that opens the first installed application of a list.
function appButton({apps, ...control}) {
    return defineControl({
        ...control,
        type: 'button',
        create(ctx) {
            followInstalledApps(ctx, () => findApp(ctx, apps) !== null);
            return {activate: () => ctx.launchApp(apps)};
        },
    });
}

// The command of the terminal that the user chose, or of the launcher of
// the default terminal; null when neither is installed.
function terminalCommand(settings) {
    const chosen = settings?.get_string(TERMINAL_KEY);
    if (chosen && GLib.find_program_in_path(chosen))
        return [chosen];
    return GLib.find_program_in_path(TERMINAL_LAUNCHER) ? [TERMINAL_LAUNCHER] : null;
}

function isRemovable(mount) {
    if (mount.is_shadowed())
        return false;

    const drive = mount.get_drive();
    return mount.can_eject() || Boolean(drive?.can_eject() || drive?.is_removable() ||
        drive?.is_media_removable());
}

// Ejects the drive of a mount, or unmounts it when it can't be ejected.
function ejectMount(ctx, mount) {
    const name = mount.get_name();
    const finished = finish => (object, result) => {
        try {
            object[finish](result);
            if (!ctx.destroyed)
                ctx.notify(name, ctx.gettext(N_('The drive can be removed now')));
        } catch (error) {
            if (!ctx.destroyed && !error.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.FAILED_HANDLED))
                ctx.notify(name, error.message);
        }
    };
    const ejectable = [mount, mount.get_volume(), mount.get_drive()].find(object => object?.can_eject());
    if (ejectable) {
        ejectable.eject_with_operation(Gio.MountUnmountFlags.NONE, null, ctx.cancellable,
            finished('eject_with_operation_finish'));
    } else {
        mount.unmount_with_operation(Gio.MountUnmountFlags.NONE, null, ctx.cancellable,
            finished('unmount_with_operation_finish'));
    }
}

function colorHex({red, green, blue}) {
    return `#${[red, green, blue].map(channel => channel.toString(16).padStart(2, '0')).join('')}`;
}

export default defineCategory({
    id: 'shortcuts',
    title: N_('Shortcuts'),
    icon: 'system-run-symbolic',
    controls: [
        defineControl({
            id: 'settings-page',
            type: 'menu',
            title: N_('Settings'),
            icon: 'org.gnome.Settings-symbolic',
            choices: SETTINGS_PAGES,
            create(ctx) {
                const sync = () =>
                    ctx.setAvailable(Boolean(GLib.find_program_in_path(SETTINGS_PROGRAM)));
                sync();
                return {
                    activate: page => ctx.spawn([SETTINGS_PROGRAM, page]),
                    refresh: sync,
                };
            },
        }),
        defineControl({
            id: 'terminal',
            type: 'button',
            title: N_('Terminal'),
            icon: 'utilities-terminal-symbolic',
            create(ctx) {
                const settings = ctx.settings(TERMINAL_SCHEMA, [TERMINAL_KEY]);
                const sync = followInstalledApps(ctx, () =>
                    terminalCommand(settings) !== null || findApp(ctx, TERMINAL_APPS) !== null);
                if (settings)
                    ctx.connect(settings, `changed::${TERMINAL_KEY}`, sync);
                return {
                    activate: () => {
                        const command = terminalCommand(settings);
                        if (command)
                            ctx.spawn(command);
                        else
                            findApp(ctx, TERMINAL_APPS)?.open_new_window(-1);
                    },
                };
            },
        }),
        defineControl({
            id: 'files',
            type: 'button',
            title: N_('Files'),
            icon: 'system-file-manager-symbolic',
            create(ctx) {
                const sync = () => ctx.setAvailable(
                    Gio.AppInfo.get_default_for_type(DIRECTORY_TYPE, false) !== null);
                ctx.connect(Gio.AppInfoMonitor.get(), 'changed', sync);
                sync();
                return {
                    activate: () => {
                        const home = GLib.filename_to_uri(GLib.get_home_dir(), null);
                        Gio.AppInfo.get_default_for_type(DIRECTORY_TYPE, false)
                            ?.launch_uris([home], global.create_app_launch_context(0, -1));
                    },
                };
            },
        }),
        appButton({
            id: 'system-monitor',
            title: N_('System monitor'),
            prefsTitle: N_('System Monitor'),
            icon: 'utilities-system-monitor-symbolic',
            apps: SYSTEM_MONITOR_APPS,
        }),
        appButton({
            id: 'extensions',
            title: N_('Extensions'),
            icon: 'application-x-addon-symbolic',
            apps: EXTENSIONS_APPS,
        }),
        defineControl({
            id: 'removable-drives',
            type: 'menu',
            title: N_('Removable drives'),
            prefsTitle: N_('Removable Drives'),
            icon: 'media-removable-symbolic',
            create(ctx) {
                const monitor = Gio.VolumeMonitor.get();
                let mounts = new Map();
                const sync = () => {
                    mounts = new Map(monitor.get_mounts().filter(isRemovable)
                        .map(mount => [mount.get_root().get_uri(), mount]));
                    ctx.setChoices([...mounts].map(([id, mount]) => ({
                        id,
                        label: ctx.gettext(N_('Eject %s')).replace('%s', mount.get_name()),
                        action: true,
                    })));
                    ctx.setAvailable(mounts.size > 0);
                };
                for (const signal of ['mount-added', 'mount-removed', 'mount-changed'])
                    ctx.connect(monitor, signal, sync);
                sync();
                return {
                    activate: id => {
                        if (mounts.has(id))
                            ejectMount(ctx, mounts.get(id));
                    },
                };
            },
        }),
        defineControl({
            id: 'color-picker',
            type: 'button',
            title: N_('Color picker'),
            prefsTitle: N_('Color Picker'),
            icon: 'color-select-symbolic',
            create(ctx) {
                const {Shell, St} = ctx.modules;
                if (!Shell.Screenshot)
                    return null;

                let picker = null;
                return {
                    async activate() {
                        if (picker)
                            return;

                        ctx.closeMenu();
                        const {PickPixel} =
                            await import('resource:///org/gnome/shell/ui/screenshot.js');
                        if (ctx.destroyed || picker)
                            return;

                        const current = picker = new PickPixel(new Shell.Screenshot());
                        try {
                            const color = await current.pickAsync();
                            if (ctx.destroyed || !color)
                                return;

                            const hex = colorHex(color);
                            St.Clipboard.get_default().set_text(
                                St.ClipboardType.CLIPBOARD, hex);
                            ctx.notify(ctx.gettext(N_('Color picker')),
                                ctx.gettext(N_('%s copied to the clipboard'))
                                    .replace('%s', hex));
                        } finally {
                            if (picker === current)
                                picker = null;
                        }
                    },
                    destroy() {
                        picker?._grabHelper.ungrab();
                        picker = null;
                    },
                };
            },
        }),
        actionButton({
            id: 'clear-notifications',
            title: N_('Clear all notifications'),
            prefsTitle: N_('Clear All Notifications'),
            icon: 'edit-clear-all-symbolic',
            activate(ctx) {
                const {Main, MessageTray} = ctx.modules;
                for (const source of Main.messageTray.getSources()) {
                    for (const notification of [...source.notifications])
                        notification.destroy(MessageTray.NotificationDestroyedReason.DISMISSED);
                }
            },
        }),
        actionButton({
            id: 'show-desktop',
            title: N_('Show desktop'),
            prefsTitle: N_('Show Desktop'),
            icon: 'user-desktop-symbolic',
            available: ctx => typeof ctx.extension._core?.windowController?.toggleDesktop === 'function',
            activate: ctx => ctx.extension._core.windowController.toggleDesktop(),
        }),
        actionButton({
            id: 'overview',
            title: N_('Overview'),
            icon: 'view-grid-symbolic',
            available: ctx => ctx.modules.Main.sessionMode.hasOverview,
            activate: ctx => ctx.modules.Main.overview.toggle(),
        }),
        actionButton({
            id: 'app-grid',
            title: N_('App grid'),
            prefsTitle: N_('App Grid'),
            icon: 'view-app-grid-symbolic',
            available: ctx => ctx.modules.Main.sessionMode.hasOverview,
            activate(ctx) {
                const {overview} = ctx.modules.Main;
                if (overview.visible && overview.dash.showAppsButton.checked)
                    overview.hide();
                else
                    overview.showApps();
            },
        }),
        defineControl({
            id: 'start-menu',
            type: 'button',
            title: N_('Start menu'),
            prefsTitle: N_('Start Menu'),
            icon: 'start-here-symbolic',
            create(ctx) {
                const settings = ctx.extensionSettings;
                const key = 'windows-start-menu-enabled';
                if (typeof ctx.extension._toggleStartMenuAtPointer !== 'function')
                    return null;

                const sync = () => ctx.setAvailable(settings.get_boolean(key));
                ctx.connect(settings, `changed::${key}`, sync);
                sync();
                return {
                    activate: () => {
                        // The Start menu opens once this menu has let go of
                        // the pointer.
                        ctx.closeMenu();
                        ctx.extension._toggleStartMenuAtPointer();
                    },
                };
            },
        }),
        actionButton({
            id: 'empty-trash',
            title: N_('Empty Trash'),
            icon: 'user-trash-symbolic',
            async activate(ctx) {
                const result = await ctx.run(['gio', 'trash', '--empty']);
                if (!result.ok)
                    ctx.notify(ctx.gettext(N_('Empty Trash')), result.message);
            },
        }),
    ],
});
