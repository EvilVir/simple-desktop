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

// The transparency of a color option, as its slider shows it: the color names
// this option in its transparency and comes before it in the list
// (prefs/styleOptionKinds/colors.js). It holds that of the sources without a
// color of their own; with whole, that of every source, on top of the alpha
// a color still holds.
export function colorTransparencyOption({whole = false, ...option}) {
    return {...option, kind: 'color-transparency', whole, lower: 0, upper: 100, unit: '%'};
}
