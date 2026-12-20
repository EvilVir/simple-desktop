// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import notificationsPrivacy from './notificationsPrivacy.js';
import appearance from './appearance.js';
import nightLight from './nightLight.js';
import powerScreen from './powerScreen.js';
import sound from './sound.js';
import mouseTouchpad from './mouseTouchpad.js';
import keyboard from './keyboard.js';
import accessibility from './accessibility.js';
import windowsWorkspaces from './windowsWorkspaces.js';
import dateTime from './dateTime.js';
import sharing from './sharing.js';
import displays from './displays.js';
import system from './system.js';
import shortcuts from './shortcuts.js';
import simpleTaskbar from './simpleTaskbar.js';

// Every control category, in the order the preferences list them.
export const CONTROL_CATEGORIES = Object.freeze([
    notificationsPrivacy,
    appearance,
    nightLight,
    powerScreen,
    sound,
    mouseTouchpad,
    keyboard,
    accessibility,
    windowsWorkspaces,
    dateTime,
    sharing,
    displays,
    system,
    shortcuts,
    simpleTaskbar,
].filter(Boolean));
