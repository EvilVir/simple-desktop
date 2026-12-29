// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

const N_ = text => text;

const NAME = 'followPointer';

// The switch of an effect that can follow the pointer (needs.pointer). While
// it is off the base gives the effect no pointer (effectNeeds). A style keeps
// it only when it is not the default of the effect, so an effect stored
// without it draws as before there was a switch.
export function followPointerOption(subtitle, on) {
    return Object.freeze({
        name: NAME, title: N_('Follow the pointer'), subtitle, kind: 'bool', default: on, leftOut: true,
    });
}

// Whether an effect with these options follows the pointer. One without the
// switch always does.
export function followsPointer(effect, options) {
    return Boolean(effect.needs?.pointer) &&
        (options[NAME] ?? effect.options.find(({name}) => name === NAME)?.default ?? true);
}
