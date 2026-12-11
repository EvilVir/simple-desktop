// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {
    defaultPanelWindowsEnabled,
    panelApplicationsVisible,
} from '../shared/panelApplicationVisibility.js';
import {START_BUTTON_LOCATION_KEY} from '../shared/panelModeSettings.js';
import {startButtonPlaced, startMenuAvailable} from '../shared/startButtonLocation.js';

// The elements of a set as the style editor of a set shows them. A section
// is a card of its own; a group folds open inside it; a leaf names one place;
// a row names a place for each of its labelled columns. A node with a
// visible() test is shown only while the part of the extension it styles is
// on, and VISIBILITY_KEYS are the settings those tests read.

const N_ = text => text;

const CLICK_ACTION_KEYS = [
    'application-click-action',
    'shift-click-action',
    'ctrl-click-action',
    'middle-click-action',
    'shift-middle-click-action',
];

export const VISIBILITY_KEYS = Object.freeze([
    'transparency-on-unmaximized',
    'windows-xp-theme-enabled',
    'dock-mode',
    'dock-transparency-on-unmaximized',
    'default-gnome-panel',
    'default-panel-show-running-windows',
    'panel-position',
    'hide-pinned-taskbar-apps',
    'hide-unpinned-taskbar-apps',
    'windows-start-menu-enabled',
    'gnome-start-button-visible',
    START_BUTTON_LOCATION_KEY,
    'panel-buttons-follow-app-highlight',
    'default-panel-buttons-follow-app-highlight',
    'tray-overflow-enabled',
    'taskbar-app-folders',
    'application-hover-action',
    ...CLICK_ACTION_KEYS,
    'default-panel-window-application-hover-action',
    ...CLICK_ACTION_KEYS.map(key => `default-panel-window-${key}`),
    'grid-alt-tab-enabled',
    'spotlight-enabled',
    'spotlight-hotkey',
]);

const xpTheme = settings => settings.get_boolean('windows-xp-theme-enabled');
const dock = settings => settings.get_boolean('dock-mode');

function previewsEnabled(settings, prefix) {
    return settings.get_string(`${prefix}application-hover-action`) === 'show-previews' ||
        CLICK_ACTION_KEYS.some(key => settings.get_string(`${prefix}${key}`) === 'toggle-show-preview');
}

// Panel buttons are highlighted only while they follow the application
// icon highlight.
function panelButtonsHighlighted(settings) {
    if (xpTheme(settings))
        return false;
    return settings.get_boolean(settings.get_boolean('default-gnome-panel')
        ? 'default-panel-buttons-follow-app-highlight'
        : 'panel-buttons-follow-app-highlight');
}

const VISIBLE = {
    taskbarTouched: settings => settings.get_boolean('transparency-on-unmaximized') && !xpTheme(settings),
    dock,
    dockTouched: settings => dock(settings) && settings.get_boolean('dock-transparency-on-unmaximized'),
    taskbarIcons: settings => dock(settings) ||
        (!xpTheme(settings) && !settings.get_boolean('default-gnome-panel') &&
            panelApplicationsVisible(settings, false)),
    topPanel: settings => defaultPanelWindowsEnabled(settings),
    startButton: settings => (settings.get_boolean('windows-start-menu-enabled') ||
        settings.get_boolean('gnome-start-button-visible')) && startButtonPlaced(settings),
    panelButtons: panelButtonsHighlighted,
    tray: settings => settings.get_boolean('tray-overflow-enabled'),
    folders: settings => settings.get_strv('taskbar-app-folders').length > 0,
    previews: settings => previewsEnabled(settings, '') ||
        (defaultPanelWindowsEnabled(settings) && previewsEnabled(settings, 'default-panel-window-')),
    altTab: settings => settings.get_boolean('grid-alt-tab-enabled'),
    startMenu: startMenuAvailable,
    spotlight: settings => settings.get_boolean('spotlight-enabled') &&
        settings.get_strv('spotlight-hotkey').length > 0,
};

const leaf = (title, place, visible = null) => ({title, place, visible});

const RUN_COLUMNS = [N_('Not running'), N_('Running'), N_('Focused')];
const MENU_COLUMNS = [N_('Menu closed'), N_('Menu open')];
const POINTER_ROWS = [N_('At rest'), N_('Hovered'), N_('Pressed')];

// Rows of the pointer states, each with a place per column.
function rows(columns, places) {
    return POINTER_ROWS.map((title, index) => ({title, columns, places: places[index]}));
}

function appRows(prefix, focused) {
    return rows(RUN_COLUMNS, ['Rest', 'Hover', 'Pressed'].map((pointer, index) => [
        `${prefix}${pointer}Idle`,
        `${prefix}${pointer}Running`,
        focused ? focused[index] : `${prefix}${pointer}Focused`,
    ]));
}

function menuRows(closed, prefix) {
    return rows(MENU_COLUMNS, ['Rest', 'Hover', 'Pressed'].map((pointer, index) =>
        [closed[index], `${prefix}Open${pointer}`]));
}

function pointerLeaves(places) {
    return POINTER_ROWS.map((title, index) => leaf(title, places[index]));
}

export const ELEMENT_TREE = Object.freeze([
    {title: N_('Global'), children: [leaf(N_('Tooltips'), 'tooltipPopup')]},
    {title: N_('Taskbar and Dock'), children: [
        {title: N_('General style'), children: [
            leaf(N_('Taskbar'), 'taskbar'),
            leaf(N_('Taskbar while dynamic transparency is on'), 'taskbarTouched', VISIBLE.taskbarTouched),
            leaf(N_('Dock'), 'dock', VISIBLE.dock),
            leaf(N_('Dock while dynamic transparency is on'), 'dockTouched', VISIBLE.dockTouched),
        ]},
        {title: N_('Application and folder icons'), visible: VISIBLE.taskbarIcons, children: [
            ...appRows('icon', ['highlight', 'highlightHover', 'highlightPressed']),
            leaf(N_('Attention'), 'attention'),
        ]},
        {title: N_('Start menu button'), visible: VISIBLE.startButton, children: menuRows(
            ['startButtonRest', 'startButtonHighlightHover', 'startButtonHighlightPressed'], 'startButton')},
        {title: N_('Tray, system and clock buttons'), visible: VISIBLE.panelButtons, children: menuRows(
            ['menuButtonRest', 'menuButtonHover', 'menuButtonPressed'], 'menuButton')},
        {title: N_('Workspaces and other buttons'), visible: VISIBLE.panelButtons,
            children: pointerLeaves(['plainButtonRest', 'plainButtonHover', 'plainButtonPressed'])},
    ]},
    {title: N_('GNOME top panel'), visible: VISIBLE.topPanel, children: [
        {title: N_('Application icons'), children: appRows('topPanelIcon',
            ['defaultPanelHighlight', 'defaultPanelHighlightHover', 'defaultPanelHighlightPressed'])},
    ]},
    {title: N_('Tray menu'), visible: VISIBLE.tray, children: [
        leaf(N_('General style'), 'trayPopup'),
        {title: N_('Buttons'), children: menuRows(['trayItemRest', 'trayItemHover', 'trayItemPressed'], 'trayItem')},
    ]},
    {title: N_('Folder popup'), visible: VISIBLE.folders, children: [
        leaf(N_('General style'), 'folderPopupPopup'),
        {title: N_('Application and folder icons'), children: [
            ...appRows('folderItem', ['folderPopupHighlight', 'folderPopupHighlightHover',
                'folderPopupHighlightPressed']),
            leaf(N_('Attention'), 'folderItemAttention'),
        ]},
    ]},
    {title: N_('Window preview popup'), visible: VISIBLE.previews, children: [
        leaf(N_('General style'), 'previewPopup'),
        {title: N_('Window previews'), children: [
            ...pointerLeaves(['previewItemRest', 'previewHighlight', 'previewItemPressed']),
            leaf(N_('Attention'), 'previewItemAttention'),
        ]},
    ]},
    {title: N_('Alt-Tab popup'), visible: VISIBLE.altTab, children: [
        leaf(N_('General style'), 'gridAltTabPopup'),
        {title: N_('Windows'), children: [
            ...pointerLeaves(['altTabItemRest', 'gridAltTabHighlight', 'altTabItemPressed']),
            leaf(N_('Attention'), 'altTabItemAttention'),
        ]},
    ]},
    {title: N_('Start menu'), visible: VISIBLE.startMenu, children: [
        leaf(N_('General style'), 'startMenuPopup'),
        {title: N_('Navigation buttons'),
            children: pointerLeaves(['startMenuNavRest', 'startMenuNavHover', 'startMenuNavPressed'])},
        {title: N_('Bottom row buttons'),
            children: pointerLeaves(['startMenuFooterRest', 'startMenuFooterHover', 'startMenuFooterPressed'])},
        {title: N_('Pinned applications'), children: [
            ...appRows('startMenuPinned'),
            leaf(N_('Attention'), 'startMenuPinnedAttention'),
        ]},
        {title: N_('Other applications'), children: [
            ...appRows('startMenuApp'),
            leaf(N_('Attention'), 'startMenuAppAttention'),
        ]},
        {title: N_('Categories'),
            children: pointerLeaves(['startMenuCategoryRest', 'startMenuCategoryHover', 'startMenuCategoryPressed'])},
    ]},
    {title: N_('Spotlight'), visible: VISIBLE.spotlight, children: [
        leaf(N_('General style'), 'spotlightPopup'),
        {title: N_('Search results'), children: [
            ...appRows('spotlightResult'),
            leaf(N_('Attention'), 'spotlightResultAttention'),
        ]},
    ]},
]);

// What a new state shows while it has no style: the look the element had
// in that state before it had a style of its own. The renderers follow it.
export function inheritedStateLabel(placeId) {
    if (/^(icon|topPanelIcon|folderItem)(Hover|Pressed)(Idle|Running)$/.test(placeId))
        return N_('Same as focused');
    if (placeId === 'startButtonOpenRest' || placeId === 'startButtonOpenHover' ||
        placeId === 'previewItemPressed' || placeId === 'altTabItemPressed')
        return N_('Same as hovered');
    if (placeId === 'startButtonOpenPressed')
        return N_('Same as pressed');
    if (placeId === 'spotlightPopup')
        return N_('Same as Start menu');
    return null;
}

// Every place the tree names.
export function treePlaces(nodes = ELEMENT_TREE) {
    return nodes.flatMap(node => {
        if (node.place)
            return [node.place];
        if (node.places)
            return node.places;
        return treePlaces(node.children);
    });
}
