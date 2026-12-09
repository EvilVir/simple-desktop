// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// Every part of the extension that can be given a style. The title names
// the element in the style editor of a set.

const N_ = text => text;

function element(id, title) {
    return Object.freeze({id, title});
}

export const STYLE_ELEMENTS = Object.freeze([
    element('taskbar', N_('Taskbar')),
    element('taskbarTouched', N_('Taskbar While a Window Touches It')),
    element('dock', N_('Dock')),
    element('dockTouched', N_('Dock While a Window Touches It')),
    element('iconHighlight', N_('Application Icon Highlight')),
    element('iconHover', N_('Hovered Application Icon')),
    element('iconFocused', N_('Focused Application Icon')),
    element('defaultPanelIconHighlight', N_('Default Panel Application Icon Highlight')),
    element('defaultPanelIconHover', N_('Default Panel Hovered Application Icon')),
    element('defaultPanelIconFocused', N_('Default Panel Focused Application Icon')),
    element('appLabels', N_('Application Labels')),
    element('defaultPanelAppLabels', N_('Default Panel Application Labels')),
    element('tooltips', N_('Application Tooltips')),
    element('indicatorFocused', N_('Focused Running Indicator')),
    element('indicatorUnfocused', N_('Running Indicator')),
    element('progressBar', N_('Progress Bar')),
    element('badge', N_('Notification Badge')),
    element('attention', N_('Window Attention')),
    element('startMenu', N_('Start Menu')),
    element('startButtonHighlight', N_('Start Button Highlight')),
    element('trayMenu', N_('Tray Icon Menu')),
    element('trayHighlight', N_('Tray Icon Arrow Highlight')),
    element('systemMenu', N_('System Menu')),
    element('systemHighlight', N_('System Menu Highlight')),
    element('systemButtons', N_('System Menu Buttons')),
    element('systemButtonsHighlight', N_('System Menu Buttons Highlight')),
    element('systemSliders', N_('System Menu Sliders')),
    element('systemSlidersHighlight', N_('System Menu Sliders Highlight')),
    element('clockMenu', N_('Clock Menu')),
    element('clockHighlight', N_('Clock Highlight')),
    element('clockWidgets', N_('Clock Menu Widgets')),
    element('clockWidgetsHighlight', N_('Clock Menu Widgets Highlight')),
    element('clockNotifications', N_('Notifications')),
    element('clockNotificationsHighlight', N_('Notifications Highlight')),
    element('showDesktop', N_('Show Desktop Button')),
    element('folderIcon', N_('Folder Icon')),
    element('folderPopup', N_('Folder Popup')),
    element('folderPopupIcon', N_('Folder Popup Icons')),
    element('folderPopupIconHighlight', N_('Folder Popup Icon Highlight')),
    element('folderMenu', N_('Folder Menu')),
    element('folderMenuHighlight', N_('Folder Menu Highlight')),
    element('previewBox', N_('Window Preview Box')),
    element('previewHighlight', N_('Window Preview Highlight')),
    element('switcher', N_('Window Switcher')),
    element('overflowPopup', N_('Application Overflow Popup')),
]);

export const STYLE_ELEMENT_IDS = Object.freeze(STYLE_ELEMENTS.map(entry => entry.id));

export function styleElement(id) {
    return STYLE_ELEMENTS.find(entry => entry.id === id) ?? null;
}
