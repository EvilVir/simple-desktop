// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// An option drawn as a slider by a kind of prefs/styleOptionKinds/bars.js,
// with the step, curve, digits and inversion of the row it replaces. Its
// value is an integer from lower to upper, or with digits a number.
export function sliderOption({kind = 'slider', lower, upper, digits = 0, unit = 'px', ...option}) {
    return {
        ...option,
        kind,
        lower,
        upper,
        digits,
        unit,
        valid: value => typeof value === 'number' && (digits > 0 || Number.isInteger(value)) &&
            value >= lower && value <= upper,
    };
}
