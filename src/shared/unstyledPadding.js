// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {appButtonUnstyledPadding} from './appButtonShape.js';
import {barUnstyledPadding} from './barShape.js';

const DEFAULT_PADDING = 8;
// stylesheet.css: .simple-taskbar-tray-overflow-cell.
const TRAY_ITEM_PADDING = 2;

const sides = (top, right = top, bottom = top, left = right) => ({top, right, bottom, left});
const START_MENU_PADDING = Object.freeze({
    popups: sides(0),
    buttons: sides(7, 10),
    search: sides(0, 12),
    headings: sides(0),
    footer: sides(11, 30),
});

// The padding a part draws without a style, which its Padding rows start
// from: storing it changes nothing (fix list F27, F39; checked for the
// window parts by tests/shell/js/window_card_look_1.js).
export function unstyledPadding(settings, groupId, partId) {
    if (groupId === 'taskbar' || groupId === 'dock')
        return barUnstyledPadding(settings);
    if (groupId === 'appButtons' && partId === 'buttons')
        return appButtonUnstyledPadding(settings);
    // Show Desktop is padded like the other panel buttons.
    if (groupId === 'otherButtons') {
        const dynamic = settings.get_boolean('taskbar-dynamic') && !settings.get_boolean('windows-xp-theme-enabled');
        const key = dynamic ? 'taskbar-dynamic-panel-button-padding' : 'panel-button-padding';
        const configured = settings.get_int(key);
        const padding = configured < 0 ? 3 : configured;
        const vertical = ['left', 'right'].includes(settings.get_string('panel-position'));
        const [along, across] = vertical ? [0, padding] : [padding, 0];
        return sides(across, along);
    }
    if (groupId === 'windowPopups') {
        const enhanced = settings.get_boolean('window-preview-enhanced-style');
        // The previews sit 4 px inside the popup, the room the scroll view
        // keeps for its hidden scroll bars, which a padding of the style
        // replaces (windowPreviewController.js, overlay_scrollbars); the
        // enhanced popup pads 7 px more.
        if (partId === 'popups')
            return sides(enhanced ? 11 : 4);
        // stylesheet.css: .simple-taskbar-preview-title, enhanced or not.
        if (partId === 'titles')
            return enhanced ? sides(3, 31) : sides(2, 22, 0, 6);
        if (['cards', 'miniatures'].includes(partId))
            return sides(0);
    }
    // The stylesheet pads the Alt-Tab switcher and its cards by 10 px, the
    // enhanced style by 16 (gridAltTabPopup.js).
    if (groupId === 'altTab') {
        const padding = settings.get_boolean('grid-alt-tab-enhanced-style') ? 16 : 10;
        return sides(['popups', 'cards'].includes(partId) ? padding : 0);
    }
    // stylesheet.css, the .simple-taskbar-windows-start-* rules. Buttons start
    // from the footer and icon buttons; the navigation button pads 6 px
    // above and below.
    if (groupId === 'startMenu' && partId in START_MENU_PADDING)
        return START_MENU_PADDING[partId];
    // A tooltip is GNOME's dash label: 6 px above and below, 12 px at the
    // ends (fix list F27).
    if (groupId === 'tooltips')
        return sides(6, 12);
    return sides(groupId === 'trayPopups' && partId === 'trayItems' ? TRAY_ITEM_PADDING : DEFAULT_PADDING);
}
