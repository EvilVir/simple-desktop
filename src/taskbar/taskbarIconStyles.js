// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {APP_RUN_STATES, POINTER_STATES} from '../shared/elementStylePlaces.js';
import {elementStyleAssigned} from '../shared/elementStyle.js';
import {ATTENTION_PLACE, highlightPlaceIds, highlightStatePlaceId} from '../shared/stylePlaces.js';
import {OPEN_STYLED_KEY} from '../shared/styleGroupData.js';
import {cssRgba, surfaceCss} from '../shared/surfaceStyle.js';

export const FOLDER_ITEM_ATTENTION = 'folderItemAttention';
export const NO_ATTENTION_BLUR = Object.freeze({enabled: false, radius: 0});

function iconStyleFamily(prefix, highlight, {attention = null, open = null} = {}) {
    const statePlaces = POINTER_STATES.flatMap(pointer =>
        APP_RUN_STATES.slice(0, 2).map(run => `${prefix}${pointer}${run}`));
    return {prefix, highlight, statePlaces, attention, open};
}

const TASKBAR = iconStyleFamily('icon', 'highlight', {open: 'iconOpen'});
const TOP_PANEL = iconStyleFamily('topPanelIcon', 'defaultPanelHighlight', {open: 'topPanelIconOpen'});
const FOLDER = iconStyleFamily('folderItem', 'folderPopupHighlight', {attention: FOLDER_ITEM_ATTENTION});

export const ICON_STYLE_PLACES = Object.freeze([TASKBAR, TOP_PANEL, FOLDER]
    .flatMap(familyPlaces));

// The places a folder member draws other than its attention mark.
export const FOLDER_ITEM_PLACES = Object.freeze([...FOLDER.statePlaces, ...highlightPlaceIds(FOLDER.highlight)]);

function familyPlaces({statePlaces, highlight, attention, open}) {
    return [...statePlaces, ...highlightPlaceIds(highlight), ...[attention, open].filter(Boolean)];
}

// Every place the items of a bar, or the members of a folder popup, draw.
export function taskbarItemPlaces(settings) {
    return [...familyPlaces(settings.isDefaultPanelWindows ? TOP_PANEL : TASKBAR), ATTENTION_PLACE];
}

export const FOLDER_POPUP_PLACES = Object.freeze([...familyPlaces(FOLDER), ATTENTION_PLACE]);

function itemStyleFamily(item, settings) {
    if (item._taskbarAppFolderId)
        return FOLDER;

    return settings.isDefaultPanelWindows ? TOP_PANEL : TASKBAR;
}

// Whether an item is a folder whose popup is open and which draws the Open
// state. Until that state has a style of its own such a folder draws what it
// drew before: Hover or, focused, Focused hover.
function drawsOpenState(item, settings) {
    return Boolean(item._taskbarFolderOpen) && settings.get_boolean(OPEN_STYLED_KEY);
}

// Locations and minimized windows draw the styles of the application buttons.
// Only the Windows XP look keeps its locations without one.
export function isUnstyledLocation(item, settings) {
    return Boolean(item._taskbarApp?._simpleTaskbarLocation) && settings.get_boolean('windows-xp-theme-enabled');
}

export function iconStateStylesAssigned(item, settings) {
    if (isUnstyledLocation(item, settings))
        return false;

    const {statePlaces, attention} = itemStyleFamily(item, settings);
    return drawsOpenState(item, settings) || statePlaces.some(place => elementStyleAssigned(settings, place)) ||
        Boolean(attention && elementStyleAssigned(settings, attention));
}

export function iconStylePlace(item, settings) {
    const {prefix, highlight, open} = itemStyleFamily(item, settings);
    const pressed = item._taskbarButton.pressed || item._taskbarFolderCellPressed;
    const hovered = item.hover || item.has_style_pseudo_class('hover') ||
        global.stage.get_key_focus() === item._taskbarButton;
    const pointer = pressed ? 'Pressed' : hovered ? 'Hover' : 'Rest';
    const focused = item._taskbarFocused;
    const run = item._taskbarIconStyleRunning ? 'Running' : 'Idle';
    if (open && !pressed && drawsOpenState(item, settings))
        return {place: open, focused, rest: false};
    // A focused button under the pointer draws the focused hover state.
    const focusedState = pointer === 'Hover' ? 'focus-hover' : pointer.toLowerCase();
    const place = focused
        ? pointer === 'Rest' ? highlight : highlightStatePlaceId(highlight, focusedState)
        : `${prefix}${pointer}${run}`;
    return {place, focused, rest: pointer === 'Rest'};
}

// The places the pointer takes an item through while its running and focused
// states stay: at rest, hovered and pressed.
export function pointerStylePlaces(item, settings) {
    const {prefix, highlight} = itemStyleFamily(item, settings);
    if (item._taskbarFocused) {
        return [highlight, ...['focus-hover', 'pressed'].map(state =>
            highlightStatePlaceId(highlight, state))];
    }
    const run = item._taskbarIconStyleRunning ? 'Running' : 'Idle';
    return POINTER_STATES.map(pointer => `${prefix}${pointer}${run}`);
}

export function iconSurfaceCss(surface, renderScale, painted = false) {
    const fill = surface.custom ? surfaceCss({...surface, border: null, text: null}, {painted}) : '';
    const border = surface.border
        ? `border: ${surface.borderWidth * renderScale}px solid ${cssRgba(surface.border)};`
        : '';
    return fill + border;
}
