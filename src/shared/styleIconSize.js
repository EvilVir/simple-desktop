// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {stateShapeKeys} from './styleStateKeys.js';

// The icon size of the other taskbar buttons (status, tray and other
// symbolic icons) is a field of the styles of each state, like padding. The
// size GNOME gives a panel status icon is the default; Normal always has a
// size, and at that default every icon keeps the size it has of its own
// (the theme's, or the one an AppIndicator gives it), so nothing changes
// until a style changes it. The other states inherit it like any field.
// A state's size scales the icon around its centre from the Normal size,
// over the button, which keeps its size (panelIconSizeController.js).

export const DEFAULT_ICON_SIZE = 16;
export const MIN_ICON_SIZE = 8;
export const MAX_ICON_SIZE = 128;

// The key of the Normal state of the other buttons; each other state has
// one with its name appended (styleStateKeys.js). 0 means no style.
export const OTHER_BUTTON_ICON_SIZE_KEY = 'other-button-style-icon-size';

// The settings key of before: one size per set, kept in the schema only to
// move a stored value into the styles (styleOptionMigration.js, styles.js).
export const RETIRED_ICON_SIZE_KEY = 'other-button-icon-size';

// The style holding the size of before, and the states taking theirs from it.
export const ICON_SIZE_NORMAL_STYLE = 'otherButtons-buttons-normal';
export const ICON_SIZE_STATE_STYLES = Object.freeze(['hover', 'pressed', 'active']
    .map(state => `otherButtons-buttons-${state}`));

const SHAPE_KEYS = stateShapeKeys({menuButtonRest: OTHER_BUTTON_ICON_SIZE_KEY});

// The icon size keys the places feed from their styles.
export const ICON_SIZE_KEYS = SHAPE_KEYS.feed;

// The key of the Normal state and those of the other states.
export const iconSizeKeys = () => SHAPE_KEYS.keysOf(OTHER_BUTTON_ICON_SIZE_KEY);

// The size a stored value of before stands for: 0 was the theme's size.
export function retiredIconSize(value) {
    return Number.isInteger(value) && value > 0
        ? Math.min(Math.max(value, MIN_ICON_SIZE), MAX_ICON_SIZE)
        : DEFAULT_ICON_SIZE;
}
