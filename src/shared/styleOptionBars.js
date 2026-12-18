// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// How the taskbar and the dock see an option of a style (see
// styleOptions.js): `dock` holds the fields the dock shows instead, such as
// its own key, and `bars` lists the bars that show the option at all.

// The option as a bar shows it: on the dock, with the dock's keys.
export function barOption(option, bar) {
    if (bar !== 'dock' || !option.dock)
        return option;
    const {dock, ...rest} = option;
    return {...rest, ...dock};
}

// Whether a bar shows an option.
export function barShows(option, bar) {
    return !option.bars || option.bars.includes(bar);
}

// The Hover and Focus Effect of the bar in use, read with the value of an
// option (styleOptionRows.js:addOptionPage): the buttons of both bars share
// their highlight options, the effect is the bar's own.
export function barHighlightStyle(value) {
    return value(value('dock-mode') ? 'dock-highlight-style' : 'taskbar-highlight-style');
}
