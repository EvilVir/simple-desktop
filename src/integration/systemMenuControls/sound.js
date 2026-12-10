// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {defineCategory, defineControl, gsettingsToggle, N_} from './api.js';

const SOUND_SCHEMA = 'org.gnome.desktop.sound';

// The volume of the system sounds, in percent. The sound server has their
// stream only while it runs.
const alertVolume = defineControl({
    id: 'alert-volume',
    type: 'slider',
    title: N_('Alert volume'),
    prefsTitle: N_('Alert Volume'),
    icon: 'dialog-warning-symbolic',
    min: 0,
    max: 100,
    step: 1,
    create(ctx) {
        const control = ctx.modules.Volume.getMixerControl();
        let stream = null;
        let streamId = 0;
        const sync = () => {
            const current = control.get_event_sink_input();
            if (current !== stream) {
                if (stream)
                    ctx.disconnect(stream, streamId);
                stream = current;
                if (stream)
                    streamId = ctx.connect(stream, 'notify::volume', sync);
            }
            ctx.setAvailable(stream !== null);
            if (stream)
                ctx.setValue(Math.min(100, Math.round(stream.volume / control.get_vol_max_norm() * 100)));
        };
        for (const signal of ['state-changed', 'stream-added', 'stream-removed'])
            ctx.connect(control, signal, sync);
        sync();
        return {
            set: value => {
                if (!stream)
                    return;
                stream.volume = value / 100 * control.get_vol_max_norm();
                stream.push_volume();
                if (value > 0 && stream.is_muted)
                    stream.change_is_muted(false);
            },
        };
    },
});

// The profiles of the sound card behind the current output, such as analog
// or digital stereo. GNOME's own output menu already picks the device.
const outputProfile = defineControl({
    id: 'output-profile',
    type: 'menu',
    title: N_('Output profile'),
    prefsTitle: N_('Output Profile'),
    icon: 'audio-card-symbolic',
    create(ctx) {
        const control = ctx.modules.Volume.getMixerControl();
        let device = null;
        let card = null;
        let cardId = 0;
        const sync = () => {
            const stream = control.get_default_sink();
            device = stream ? control.lookup_device_from_stream(stream) : null;
            const current = stream ? control.lookup_card_id(stream.get_card_index()) : null;
            if (current !== card) {
                if (card)
                    ctx.disconnect(card, cardId);
                card = current;
                if (card)
                    cardId = ctx.connect(card, 'notify::profile', sync);
            }
            const profiles = device?.get_profiles() ?? [];
            ctx.setAvailable(profiles.length > 1);
            ctx.setChoices(profiles.map(profile => ({id: profile.profile, label: profile.human_profile})));
            ctx.setValue(device?.get_active_profile() ?? null);
        };
        for (const signal of ['state-changed', 'default-sink-changed', 'active-output-update',
            'card-added', 'card-removed'])
            ctx.connect(control, signal, sync);
        sync();
        return {
            select: id => {
                if (device)
                    control.change_profile_on_selected_device(device, id);
            },
            refresh: sync,
        };
    },
});

export default defineCategory({
    id: 'sound',
    title: N_('Sound'),
    icon: 'audio-speakers-symbolic',
    controls: [
        gsettingsToggle({
            id: 'over-amplification',
            title: N_('Over-amplification'),
            icon: 'audio-volume-overamplified-symbolic',
            schema: SOUND_SCHEMA,
            key: 'allow-volume-above-100-percent',
        }),
        gsettingsToggle({
            id: 'system-sounds',
            title: N_('System sounds'),
            prefsTitle: N_('System Sounds'),
            icon: 'audio-speakers-symbolic',
            schema: SOUND_SCHEMA,
            key: 'event-sounds',
        }),
        alertVolume,
        outputProfile,
    ],
});
