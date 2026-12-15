// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {paddingText, readSides} from './stylePadding.js';

// The margins of a style part: the space a floating bar keeps from the
// screen edges and from the windows, side by side (barShape.js). Like the
// padding, the key holds "top right bottom left" in pixels and an empty
// string keeps the margins the part has without a style. Only the normal
// state has margins: a margin of another state would move the bar under
// the pointer or the windows that set that state.

export const MAX_MARGIN = 64;

export const BAR_MARGIN_KEY = 'bar-style-margin';

// The margin key of each place that feeds one.
export const MARGIN_KEYS = Object.freeze({
    taskbar: BAR_MARGIN_KEY,
});

export const marginText = paddingText;

// The margins a key holds, or null.
export function readMargin(settings, key) {
    return readSides(settings.get_string(key));
}
