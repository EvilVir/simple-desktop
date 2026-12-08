// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {defineCategory, defineControl, N_} from './api.js';

function hasKeys(settings, keys) {
    return keys.every(key => settings.settings_schema.has_key(key));
}

export default defineCategory({
    id: 'simple-taskbar',
    title: N_('Simple Taskbar'),
    icon: 'user-desktop-symbolic',
    controls: [
        defineControl({
            id: 'panel-mode',
            type: 'menu',
            title: N_('Panel mode'),
            prefsTitle: N_('Panel Mode'),
            icon: 'preferences-desktop-display-symbolic',
            choices: [
                {id: 'taskbar', label: N_('Taskbar')},
                {id: 'dock', label: N_('Dock')},
            ],
            create(ctx) {
                const settings = ctx.extensionSettings;
                const key = 'dock-mode';
                if (!hasKeys(settings, [key]))
                    return null;

                const sync = () =>
                    ctx.setValue(settings.get_boolean(key) ? 'dock' : 'taskbar');
                ctx.connect(settings, `changed::${key}`, sync);
                sync();
                return {
                    select: id => settings.set_boolean(key, id === 'dock'),
                };
            },
        }),
        defineControl({
            id: 'dynamic-taskbar',
            type: 'toggle',
            title: N_('Dynamic taskbar'),
            prefsTitle: N_('Dynamic Taskbar'),
            icon: 'preferences-desktop-multitasking-symbolic',
            create(ctx) {
                const settings = ctx.extensionSettings;
                const key = 'taskbar-dynamic';
                if (!hasKeys(settings, [key]))
                    return null;

                const sync = () => ctx.setValue(settings.get_boolean(key));
                ctx.connect(settings, `changed::${key}`, sync);
                sync();
                return {set: enabled => settings.set_boolean(key, enabled)};
            },
        }),
        defineControl({
            id: 'auto-hide',
            type: 'toggle',
            title: N_('Auto-hide'),
            prefsTitle: N_('Auto-Hide'),
            icon: 'view-fullscreen-symbolic',
            create(ctx) {
                const settings = ctx.extensionSettings;
                const modeKey = 'dock-mode';
                const taskbarKey = 'panel-autohide-enabled';
                const dockKey = 'dock-autohide-enabled';
                if (!hasKeys(settings, [modeKey, taskbarKey, dockKey]))
                    return null;

                const activeKey = () =>
                    settings.get_boolean(modeKey) ? dockKey : taskbarKey;
                const sync = () => ctx.setValue(settings.get_boolean(activeKey()));
                for (const key of [modeKey, taskbarKey, dockKey])
                    ctx.connect(settings, `changed::${key}`, sync);
                sync();
                return {
                    set: enabled => settings.set_boolean(activeKey(), enabled),
                };
            },
        }),
    ],
});
