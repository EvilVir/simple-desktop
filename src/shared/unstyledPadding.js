// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {appButtonUnstyledPadding} from './appButtonShape.js';
import {barUnstyledPadding} from './barShape.js';
import {titleTextAlign} from './elementStyle.js';
import {elementStyleKey} from './elementStylePlaces.js';
import {appFolderMemberUnstyledPadding} from './panelSizing.js';
import {POPUP_SPACING_KEYS, popupLength} from './popupSpacing.js';
import {WINDOW_CLOSE_BUTTON_KEYS, WINDOW_PREVIEW_ICON_KEYS} from './styleOptionPages/windowPopups.js';

const PREVIEW_PADDING = 8;
// stylesheet.css: .simple-taskbar-tray-overflow-menu.
const TRAY_POPUP_PADDING = 8;
// stylesheet.css: .simple-taskbar-tray-overflow-cell.
const TRAY_ITEM_PADDING = 2;
// stylesheet.css: .simple-taskbar-app-folder-popup-content.
const FOLDER_POPUP_PADDING = 10;
// The left padding of a preview title in stylesheet.css, not enhanced.
const TITLE_END_PADDING = 6;

const sides = (top, right = top, bottom = top, left = right) => ({top, right, bottom, left});
const START_MENU_PADDING = Object.freeze({
    popups: sides(0),
    // The application lists; the pinned tiles take no padding.
    apps: sides(7, 12),
    buttons: sides(7, 10),
    search: sides(0, 16),
    headings: sides(0),
    footer: sides(11, 30),
});

// The padding of the title of a window preview without a style, for its
// horizontal alignment. stylesheet.css, .simple-taskbar-preview-title,
// enhanced or not, keeps room for the close button at the end of the title,
// also at rest, so the title stays put when the button shows. With the
// button switched off a title aligned to the middle or the end takes that
// room (audit item Q1). A title aligned to the left starts where the
// miniature does, or right after the icon beside it, unless the close button
// sits in that corner.
export function previewTitlePadding(settings, halign) {
    const padding = settings.get_boolean('window-preview-enhanced-style') ? sides(3, 31) : sides(2, 22, 0, 6);
    const buttonVisible = settings.get_boolean(WINDOW_CLOSE_BUTTON_KEYS.visible);
    if (halign === 'left' && !(buttonVisible && settings.get_string(WINDOW_CLOSE_BUTTON_KEYS.position) === 'top-left')) {
        const besideIcon = settings.get_boolean(WINDOW_PREVIEW_ICON_KEYS.visible) &&
            settings.get_string(WINDOW_PREVIEW_ICON_KEYS.position) !== 'preview';
        padding.left = besideIcon ? TITLE_END_PADDING : 0;
    }
    if (!buttonVisible) {
        if (halign === 'center')
            padding.right = padding.left;
        else if (halign === 'right')
            padding.right = TITLE_END_PADDING;
    }
    return padding;
}

// The padding a part draws without a style, which its Padding rows start
// from: storing it changes nothing (fix list F27, F39). Null for a part
// without one: every part with a Padding row needs one here, checked for all
// of them by tests/shell/js/padding_rows_1.js.
export function drawnPadding(settings, groupId, partId) {
    if (groupId === 'taskbar' || groupId === 'dock')
        return barUnstyledPadding(settings);
    if (groupId === 'appButtons' && partId === 'buttons')
        return appButtonUnstyledPadding(settings);
    // The padding of Show Desktop adds to its width, which is a setting.
    if (groupId === 'otherButtons' && partId === 'showDesktop')
        return sides(0);
    if (groupId === 'otherButtons') {
        const dynamic = settings.get_boolean('taskbar-dynamic') && !settings.get_boolean('windows-xp-theme-enabled');
        const key = dynamic ? 'taskbar-dynamic-panel-button-padding' : 'panel-button-padding';
        const configured = settings.get_int(key);
        const padding = configured < 0 ? 3 : configured;
        const vertical = ['left', 'right'].includes(settings.get_string('panel-position'));
        const [along, across] = vertical ? [0, padding] : [padding, 0];
        return sides(across, along);
    }
    // A padding stored before the styles had one still draws while no style
    // sets it (taskbarAppFolderPopupSurface.js:syncStyle).
    if (groupId === 'appPopups' && partId === 'popups')
        return sides(popupLength(settings, POPUP_SPACING_KEYS.folderPopup.padding) ?? FOLDER_POPUP_PADDING);
    // stylesheet.css: .simple-taskbar-app-folder-popup-header.
    if (groupId === 'appPopups' && partId === 'titles')
        return sides(5, 8, 4);
    if (groupId === 'appPopups' && partId === 'items')
        return appFolderMemberUnstyledPadding(settings.get_int('icon-size'));
    if (groupId === 'windowPopups') {
        const enhanced = settings.get_boolean('window-preview-enhanced-style');
        // The previews sit 4 px inside the popup, the room the scroll view
        // keeps for its hidden scroll bars, which a padding of the style
        // replaces (windowPreviewController.js, overlay_scrollbars); the
        // enhanced popup pads 7 px more.
        if (partId === 'popups')
            return sides(enhanced ? 11 : 4);
        if (partId === 'titles') {
            const {halign} = titleTextAlign(settings, 'previewTitle',
                settings.get_string(elementStyleKey('previewItemRest', 'textAlign')));
            return previewTitlePadding(settings, halign);
        }
        if (['icons', 'cards', 'miniatures'].includes(partId))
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
    if (groupId === 'startMenu' && partId === 'search' && settings.get_boolean('windows-xp-theme-enabled'))
        return sides(0, 12);
    if (groupId === 'startMenu' && partId in START_MENU_PADDING)
        return START_MENU_PADDING[partId];
    // A tooltip is GNOME's dash label: 6 px above and below, 12 px at the
    // ends (fix list F27).
    if (groupId === 'tooltips')
        return sides(6, 12);
    if (groupId === 'trayPopups')
        return sides(partId === 'trayItems' ? TRAY_ITEM_PADDING : TRAY_POPUP_PADDING);
    return null;
}

// drawnPadding, with some room for the parts the editor only draws in its
// preview.
export function unstyledPadding(settings, groupId, partId) {
    return drawnPadding(settings, groupId, partId) ?? sides(PREVIEW_PADDING);
}
