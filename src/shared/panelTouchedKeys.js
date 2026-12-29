// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {RemappedSettings} from './remappedSettings.js';

// The text color and font of the look of the taskbar. The Dock has its own
// `dock-` copies, which panelTextStylesheet.js reads directly.
export const PANEL_TEXT_LOOK_KEYS = Object.freeze([
    'panel-text-color-enabled',
    'panel-text-color',
    'panel-theme-text-transparency',
    'panel-font',
]);

// The keys of the look of the taskbar; the Dock has the same keys with
// "dock-" in front. With Dynamic Transparency, a panel a window touches is
// drawn from the same keys with TOUCHED_PREFIX in front, which hold the
// style for a touching window (see stylePlaces.js).
export const PANEL_LOOK_KEYS = Object.freeze([
    'custom-panel-color-enabled',
    'custom-panel-color',
    'custom-panel-color-light',
    'custom-panel-gradient-enabled',
    'custom-panel-gradient-enabled-light',
    'custom-panel-gradient-color',
    'custom-panel-gradient-color-light',
    'custom-panel-gradient-direction',
    'custom-panel-gradient-angle',
    'custom-panel-gradient-midpoint',
    'custom-panel-gradient-direction-light',
    'custom-panel-gradient-angle-light',
    'custom-panel-gradient-midpoint-light',
    'panel-border-enabled',
    'panel-border-light-enabled',
    'panel-border-color',
    'panel-border-light-color',
    'panel-border-transparency',
    'panel-border-light-transparency',
    'panel-border-width',
    ...PANEL_TEXT_LOOK_KEYS,
    'native-blur-enabled',
    'native-blur-mode',
    'native-blur-radius',
    'native-blur-opacity',
]);

export const TOUCHED_PREFIX = 'touched-';

const LOOK_KEYS = new Set(PANEL_LOOK_KEYS);

export function touchedKey(key) {
    return `${TOUCHED_PREFIX}${key}`;
}

export const TOUCHED_PANEL_LOOK_KEYS = Object.freeze(PANEL_LOOK_KEYS.map(touchedKey));

// The style classes of a panel a window touches and of one it does not. A
// panel has one of them, so a stylesheet rule can take either state alone.
export const PANEL_TOUCHED_CLASS = 'simple-taskbar-window-touched';
export const PANEL_UNTOUCHED_CLASS = 'simple-taskbar-window-untouched';

// The settings of a panel, with the look of a touching window.
class TouchedPanelSettings extends RemappedSettings {
    _settingKey(key) {
        return LOOK_KEYS.has(key) ? touchedKey(key) : key;
    }
}

export function panelLookSettings(settings, touched) {
    return touched ? new TouchedPanelSettings(settings) : settings;
}

export function syncPanelTouchedClass(actor, touched) {
    const [added, removed] = touched
        ? [PANEL_TOUCHED_CLASS, PANEL_UNTOUCHED_CLASS]
        : [PANEL_UNTOUCHED_CLASS, PANEL_TOUCHED_CLASS];
    actor.remove_style_class_name(removed);
    actor.add_style_class_name(added);
}

export function removePanelTouchedClasses(actor) {
    actor.remove_style_class_name(PANEL_TOUCHED_CLASS);
    actor.remove_style_class_name(PANEL_UNTOUCHED_CLASS);
}
