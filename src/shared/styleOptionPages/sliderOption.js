// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// An option drawn as a slider by a kind of prefs/styleOptionKinds/bars.js,
// with the step, curve, digits and inversion of the row it replaces. Its
// value is an integer from lower to upper, or with digits a number.
// scale: the slider shows the stored value times this factor, and lower
// and upper are slider values.
export function sliderOption({kind = 'slider', lower, upper, digits = 0, unit = 'px', scale = 1, ...option}) {
    return {
        ...option,
        kind,
        lower,
        upper,
        digits,
        unit,
        scale,
        valid: value => typeof value === 'number' && (digits > 0 || Number.isInteger(value)) &&
            value * scale >= lower && value * scale <= upper,
    };
}
