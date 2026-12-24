// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

export function gradientBackgroundStyle(direction, start, end, priority = '') {
    return `background-color: transparent${priority}; ` +
        `background-gradient-direction: ${direction}${priority}; ` +
        `background-gradient-start: ${start}${priority}; ` +
        `background-gradient-end: ${end}${priority}; `;
}

// The background of an element whose gradient gradientPaint.js paints
// under it. Over a background that is only transparent St draws the
// element's box-shadow across its whole shape, so over the painted fill
// (fix list F16: the badge drew its gradient at 55 %). Over a transparent
// gradient St draws no box-shadow at all; gradientPaint.js then draws it
// under the fill. An element without a box-shadow keeps the plain
// transparent background, which St draws as before.
export function paintedBackgroundStyle({priority = '', shadowed = false} = {}) {
    return shadowed
        ? gradientBackgroundStyle('vertical', 'transparent', 'transparent', priority)
        : `background-gradient-direction: none${priority}; background-color: transparent${priority}; `;
}
