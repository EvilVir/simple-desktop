// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {
    defineCategory,
    defineControl,
    gsettingsRange,
    gsettingsToggle,
    N_,
} from './api.js';

const KEYBOARD_SCHEMA = 'org.gnome.desktop.peripherals.keyboard';
const INPUT_SOURCES_SCHEMA = 'org.gnome.desktop.input-sources';

// The slider grows with the speed, while the key holds the interval between
// two repeats, in milliseconds: both ends of the slider add up to this.
const REPEAT_SPEED_MIN = 10;
const REPEAT_SPEED_MAX = 110;
const REPEAT_INTERVAL_SUM = REPEAT_SPEED_MIN + REPEAT_SPEED_MAX;

// The input sources of the Shell's own keyboard indicator. As there, the
// control hides with fewer than two sources.
const inputSource = defineControl({
    id: 'input-source',
    type: 'menu',
    title: N_('Input source'),
    prefsTitle: N_('Input Source'),
    icon: 'input-keyboard-symbolic',
    create(ctx) {
        const manager = ctx.modules.Keyboard?.getInputSourceManager?.();
        if (!manager)
            return null;

        const sources = () => Object.values(manager.inputSources ?? {})
            .sort((a, b) => a.index - b.index);
        const syncCurrent = () => {
            const current = manager.currentSource;
            ctx.setValue(current ? String(current.index) : null);
        };
        const syncSources = () => {
            const list = sources();
            ctx.setChoices(list.map(source => ({
                id: String(source.index),
                label: source.displayName,
            })));
            ctx.setAvailable(list.length > 1);
            syncCurrent();
        };
        ctx.connect(manager, 'sources-changed', syncSources);
        ctx.connect(manager, 'current-source-changed', syncCurrent);
        syncSources();
        return {
            select: id => sources().find(source => String(source.index) === id)?.activate(true),
        };
    },
});

// A menu for one group of XKB options, such as 'caps:'. Each choice is
// {id, label, option}; the choice without an option stands for no option of
// the group. Picking one replaces the options of the group and keeps all
// the others.
function xkbOptionChoice({prefix, choices, ...control}) {
    return defineControl({
        ...control,
        type: 'menu',
        choices: choices.map(({id, label}) => ({id, label})),
        create(ctx) {
            const settings = ctx.settings(INPUT_SOURCES_SCHEMA, ['xkb-options']);
            if (!settings)
                return null;

            const sync = () => {
                const set = settings.get_strv('xkb-options').filter(option => option.startsWith(prefix));
                const choice = set.length > 1
                    ? null
                    : choices.find(other => (other.option ?? null) === (set[0] ?? null));
                ctx.setValue(choice?.id ?? null);
            };
            ctx.connect(settings, 'changed::xkb-options', sync);
            sync();
            return {
                select: id => {
                    const choice = choices.find(other => other.id === id);
                    if (!choice)
                        return;
                    const options = settings.get_strv('xkb-options')
                        .filter(option => !option.startsWith(prefix));
                    if (choice.option)
                        options.push(choice.option);
                    settings.set_strv('xkb-options', options);
                },
            };
        },
    });
}

const repeatSpeed = defineControl({
    id: 'repeat-speed',
    type: 'slider',
    title: N_('Repeat speed'),
    prefsTitle: N_('Repeat Speed'),
    icon: 'media-seek-forward-symbolic',
    min: REPEAT_SPEED_MIN,
    max: REPEAT_SPEED_MAX,
    step: 1,
    create(ctx) {
        const settings = ctx.settings(KEYBOARD_SCHEMA, ['repeat-interval']);
        if (!settings)
            return null;

        const sync = () => ctx.setValue(Math.min(REPEAT_SPEED_MAX, Math.max(REPEAT_SPEED_MIN,
            REPEAT_INTERVAL_SUM - settings.get_uint('repeat-interval'))));
        ctx.connect(settings, 'changed::repeat-interval', sync);
        sync();
        return {
            set: value => settings.set_uint('repeat-interval', Math.round(REPEAT_INTERVAL_SUM - value)),
        };
    },
});

export default defineCategory({
    id: 'keyboard',
    title: N_('Keyboard'),
    icon: 'input-keyboard-symbolic',
    controls: [
        inputSource,
        xkbOptionChoice({
            id: 'caps-lock',
            title: N_('Caps Lock behavior'),
            prefsTitle: N_('Caps Lock Behavior'),
            icon: 'preferences-desktop-keyboard-symbolic',
            prefix: 'caps:',
            choices: [
                {id: 'default', label: N_('Default')},
                {id: 'ctrl', label: N_('Ctrl'), option: 'caps:ctrl_modifier'},
                {id: 'escape', label: N_('Escape'), option: 'caps:escape'},
                {id: 'swap-escape', label: N_('Swap with Escape'), option: 'caps:swapescape'},
                {id: 'backspace', label: N_('Backspace'), option: 'caps:backspace'},
                {id: 'super', label: N_('Super'), option: 'caps:super'},
                {id: 'disabled', label: N_('Disabled'), option: 'caps:none'},
            ],
        }),
        xkbOptionChoice({
            id: 'compose-key',
            title: N_('Compose key'),
            prefsTitle: N_('Compose Key'),
            icon: 'accessories-character-map-symbolic',
            prefix: 'compose:',
            choices: [
                {id: 'none', label: N_('Disabled')},
                {id: 'ralt', label: N_('Right Alt'), option: 'compose:ralt'},
                {id: 'lwin', label: N_('Left Super'), option: 'compose:lwin'},
                {id: 'rwin', label: N_('Right Super'), option: 'compose:rwin'},
                {id: 'menu', label: N_('Menu'), option: 'compose:menu'},
                {id: 'lctrl', label: N_('Left Ctrl'), option: 'compose:lctrl'},
                {id: 'rctrl', label: N_('Right Ctrl'), option: 'compose:rctrl'},
                {id: 'caps', label: N_('Caps Lock'), option: 'compose:caps'},
                {id: 'sclk', label: N_('Scroll Lock'), option: 'compose:sclk'},
                {id: 'prsc', label: N_('Print Screen'), option: 'compose:prsc'},
                {id: 'ins', label: N_('Insert'), option: 'compose:ins'},
            ],
        }),
        gsettingsToggle({
            id: 'key-repeat',
            title: N_('Key repeat'),
            prefsTitle: N_('Key Repeat'),
            icon: 'media-playlist-repeat-symbolic',
            schema: KEYBOARD_SCHEMA,
            key: 'repeat',
        }),
        gsettingsRange({
            id: 'repeat-delay',
            title: N_('Repeat delay'),
            prefsTitle: N_('Repeat Delay'),
            icon: 'alarm-symbolic',
            schema: KEYBOARD_SCHEMA,
            key: 'delay',
            min: 100,
            max: 2000,
            step: 10,
        }),
        repeatSpeed,
        gsettingsToggle({
            id: 'remember-num-lock',
            title: N_('Remember Num Lock state'),
            prefsTitle: N_('Remember Num Lock State'),
            icon: 'input-dialpad-symbolic',
            schema: KEYBOARD_SCHEMA,
            key: 'remember-numlock-state',
        }),
    ],
});
