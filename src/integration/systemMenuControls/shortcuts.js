// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {actionButton, defineCategory, N_} from './api.js';

export default defineCategory({
    id: 'shortcuts',
    title: N_('Shortcuts'),
    icon: 'system-run-symbolic',
    controls: [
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
