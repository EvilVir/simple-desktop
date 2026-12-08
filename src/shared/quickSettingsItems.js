// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

export const OTHER_EXTENSIONS_ITEM = 'other-extensions';
export const VOLUME_MIXER_ITEM = 'volume-mixer';

// Every indicator field of GNOME's QuickSettings. Their panel boxes and menu
// items belong to GNOME; anything else in the menu came from an extension.
export const QUICK_SETTINGS_INDICATOR_FIELDS = Object.freeze([
    '_network',
    '_bluetooth',
    '_system',
    '_camera',
    '_volumeOutput',
    '_volumeInput',
    '_brightness',
    '_remoteAccess',
    '_location',
    '_thunderbolt',
    '_nightLight',
    '_darkMode',
    '_doNotDisturb',
    '_backlight',
    '_powerProfiles',
    '_rfkill',
    '_autoRotate',
    '_unsafeMode',
    '_backgroundApps',
]);

// Menu items in GNOME's own order. An item is the quickSettingsItems of its
// indicator, or the named toggle of that indicator.
export const QUICK_SETTINGS_ITEMS = Object.freeze([
    {id: 'system', section: 'full', indicator: '_system'},
    {id: 'volume-output', section: 'full', indicator: '_volumeOutput'},
    {id: 'volume-input', section: 'full', indicator: '_volumeInput'},
    {id: 'brightness', section: 'full', indicator: '_brightness'},
    {id: 'network-wired', section: 'toggles', indicator: '_network', toggle: '_wiredToggle'},
    {id: 'network-wireless', section: 'toggles', indicator: '_network', toggle: '_wirelessToggle'},
    {id: 'network-modem', section: 'toggles', indicator: '_network', toggle: '_modemToggle'},
    {id: 'network-bluetooth', section: 'toggles', indicator: '_network', toggle: '_btToggle'},
    {id: 'network-vpn', section: 'toggles', indicator: '_network', toggle: '_vpnToggle'},
    {id: 'bluetooth', section: 'toggles', indicator: '_bluetooth'},
    {id: 'power-profiles', section: 'toggles', indicator: '_powerProfiles'},
    {id: 'night-light', section: 'toggles', indicator: '_nightLight'},
    {id: 'dark-mode', section: 'toggles', indicator: '_darkMode'},
    {id: 'do-not-disturb', section: 'toggles', indicator: '_doNotDisturb', minShellVersion: 49},
    {id: 'keyboard-brightness', section: 'toggles', indicator: '_backlight'},
    {id: 'airplane-mode', section: 'toggles', indicator: '_rfkill'},
    {id: 'auto-rotate', section: 'toggles', indicator: '_autoRotate'},
    {id: VOLUME_MIXER_ITEM, section: 'toggles', canHide: false},
    {id: OTHER_EXTENSIONS_ITEM, section: 'toggles', canHide: false},
].map(item => Object.freeze(item)));

// Panel status icons in GNOME's own order. Privacy icons and the battery
// can be moved but not hidden.
export const QUICK_SETTINGS_INDICATORS = Object.freeze([
    {id: 'screen-sharing', indicator: '_remoteAccess', canHide: false, privacy: true},
    {id: 'camera', indicator: '_camera', canHide: false, privacy: true},
    {id: 'microphone', indicator: '_volumeInput', canHide: false, privacy: true},
    {id: 'location', indicator: '_location', canHide: false, privacy: true},
    {id: OTHER_EXTENSIONS_ITEM, canHide: false},
    {id: 'thunderbolt', indicator: '_thunderbolt'},
    {id: 'night-light', indicator: '_nightLight'},
    {id: 'network', indicator: '_network'},
    {id: 'do-not-disturb', indicator: '_doNotDisturb', minShellVersion: 49},
    {id: 'bluetooth', indicator: '_bluetooth'},
    {id: 'airplane-mode', indicator: '_rfkill'},
    {id: 'volume', indicator: '_volumeOutput'},
    {id: 'power-profiles', indicator: '_powerProfiles', minShellVersion: 50},
    {id: 'system', indicator: '_system', canHide: false},
].map(item => Object.freeze(item)));

export const QUICK_SETTINGS_SYSTEM_BUTTONS = Object.freeze([
    'screenshot',
    'settings',
    'lock',
    'shutdown',
]);

export const DEFAULT_QUICK_SETTINGS_ITEM_ORDER = Object.freeze(
    QUICK_SETTINGS_ITEMS.map(item => item.id)
);

export const DEFAULT_QUICK_SETTINGS_INDICATOR_ORDER = Object.freeze(
    QUICK_SETTINGS_INDICATORS.map(item => item.id)
);

export function quickSettingsItemAvailable(item, shellVersion) {
    return !item.minShellVersion || shellVersion >= item.minShellVersion;
}

export function isDefaultQuickSettingsOrder(order, defaultOrder) {
    return order.length === defaultOrder.length &&
        order.every((id, index) => id === defaultOrder[index]);
}
