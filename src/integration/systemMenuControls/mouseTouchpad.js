// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {
    defineCategory,
    defineControl,
    gsettingsChoice,
    gsettingsRange,
    gsettingsToggle,
    N_,
} from './api.js';

const TOUCHPAD_SCHEMA = 'org.gnome.desktop.peripherals.touchpad';
const MOUSE_SCHEMA = 'org.gnome.desktop.peripherals.mouse';

function defaultSeat() {
    try {
        return global.stage?.context?.get_backend?.()?.get_default_seat?.() ?? null;
    } catch {
        return null;
    }
}

function isTouchpadDevice(Clutter, device) {
    if (device.get_device_type?.() === Clutter.InputDeviceType?.TOUCHPAD_DEVICE)
        return true;
    const caps = Clutter.InputCapabilities;
    return Boolean(caps && (device.get_capabilities?.() & caps.TOUCHPAD) !== 0);
}

// Whether the seat has a touchpad, or a pointing device that isn't one.
// When the devices can't be listed, the device counts as present.
function hasDevice(ctx, touchpad) {
    const {Clutter} = ctx.modules;
    const seat = defaultSeat();
    if (!seat)
        return true;

    try {
        const caps = Clutter.InputCapabilities;
        return seat.list_devices().some(device => {
            const isTouchpad = isTouchpadDevice(Clutter, device);
            if (touchpad)
                return isTouchpad;
            if (isTouchpad)
                return false;
            if (device.get_device_type?.() === Clutter.InputDeviceType?.POINTER_DEVICE)
                return true;
            return Boolean(caps && (device.get_capabilities?.() & caps.POINTER) !== 0);
        });
    } catch {
        return true;
    }
}

// Shows the control only while the device is plugged in, following hot-plug
// signals on the seat and rechecking when the menu opens.
function forDevice(touchpad, control) {
    return defineControl({
        ...control,
        create(ctx) {
            const binding = control.create(ctx);
            if (!binding)
                return null;

            const sync = () => ctx.setAvailable(hasDevice(ctx, touchpad));
            const seat = defaultSeat();
            if (seat) {
                ctx.connect(seat, 'device-added', sync);
                ctx.connect(seat, 'device-removed', sync);
            }
            sync();
            return {...binding, refresh: sync};
        },
    });
}

const forTouchpad = control => forDevice(true, control);
const forMouse = control => forDevice(false, control);

const ACCEL_PROFILES = [
    {id: 'default', label: N_('Default')},
    {id: 'adaptive', label: N_('Adaptive')},
    {id: 'flat', label: N_('Flat')},
];

export default defineCategory({
    id: 'mouse-touchpad',
    title: N_('Mouse & touchpad'),
    prefsTitle: N_('Mouse & Touchpad'),
    icon: 'input-mouse-symbolic',
    controls: [
        forTouchpad(gsettingsChoice({
            id: 'touchpad',
            title: N_('Touchpad'),
            icon: 'input-touchpad-symbolic',
            schema: TOUCHPAD_SCHEMA,
            key: 'send-events',
            choices: [
                {id: 'enabled', label: N_('On')},
                {id: 'disabled', label: N_('Off')},
                {id: 'disabled-on-external-mouse', label: N_('Off with a mouse')},
            ],
        })),
        forTouchpad(gsettingsToggle({
            id: 'tap-to-click',
            title: N_('Tap to click'),
            prefsTitle: N_('Tap to Click'),
            icon: 'input-touchpad-symbolic',
            schema: TOUCHPAD_SCHEMA,
            key: 'tap-to-click',
        })),
        forTouchpad(gsettingsToggle({
            id: 'touchpad-natural-scroll',
            title: N_('Touchpad natural scrolling'),
            prefsTitle: N_('Touchpad Natural Scrolling'),
            icon: 'input-touchpad-symbolic',
            schema: TOUCHPAD_SCHEMA,
            key: 'natural-scroll',
        })),
        forTouchpad(gsettingsToggle({
            id: 'disable-while-typing',
            title: N_('Disable touchpad while typing'),
            prefsTitle: N_('Disable Touchpad While Typing'),
            icon: 'touchpad-disabled-symbolic',
            schema: TOUCHPAD_SCHEMA,
            key: 'disable-while-typing',
        })),
        forTouchpad(gsettingsRange({
            id: 'touchpad-speed',
            title: N_('Touchpad speed'),
            prefsTitle: N_('Touchpad Speed'),
            icon: 'input-touchpad-symbolic',
            schema: TOUCHPAD_SCHEMA,
            key: 'speed',
            min: -1,
            max: 1,
            step: 0.05,
        })),
        forMouse(gsettingsRange({
            id: 'mouse-speed',
            title: N_('Mouse speed'),
            prefsTitle: N_('Mouse Speed'),
            icon: 'input-mouse-symbolic',
            schema: MOUSE_SCHEMA,
            key: 'speed',
            min: -1,
            max: 1,
            step: 0.05,
        })),
        forMouse(gsettingsChoice({
            id: 'mouse-acceleration',
            title: N_('Mouse acceleration'),
            prefsTitle: N_('Mouse Acceleration'),
            icon: 'input-mouse-symbolic',
            schema: MOUSE_SCHEMA,
            key: 'accel-profile',
            choices: ACCEL_PROFILES,
        })),
        forMouse(gsettingsToggle({
            id: 'mouse-natural-scroll',
            title: N_('Mouse natural scrolling'),
            prefsTitle: N_('Mouse Natural Scrolling'),
            icon: 'input-mouse-symbolic',
            schema: MOUSE_SCHEMA,
            key: 'natural-scroll',
        })),
        gsettingsToggle({
            id: 'left-handed',
            title: N_('Left-handed'),
            prefsTitle: N_('Left-Handed'),
            icon: 'object-flip-horizontal-symbolic',
            schema: MOUSE_SCHEMA,
            key: 'left-handed',
        }),
        gsettingsRange({
            id: 'double-click',
            title: N_('Double-click delay'),
            prefsTitle: N_('Double-Click Delay'),
            icon: 'input-mouse-symbolic',
            schema: MOUSE_SCHEMA,
            key: 'double-click',
            min: 100,
            max: 1000,
            step: 10,
        }),
        gsettingsToggle({
            id: 'locate-pointer',
            title: N_('Locate pointer'),
            prefsTitle: N_('Locate Pointer'),
            icon: 'find-location-symbolic',
            schema: 'org.gnome.desktop.interface',
            key: 'locate-pointer',
        }),
    ],
});
