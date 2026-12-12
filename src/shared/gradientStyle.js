// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

export function gradientBackgroundStyle(direction, start, end, priority = '') {
    return `background-color: transparent${priority}; ` +
        `background-gradient-direction: ${direction}${priority}; ` +
        `background-gradient-start: ${start}${priority}; ` +
        `background-gradient-end: ${end}${priority}; `;
}
