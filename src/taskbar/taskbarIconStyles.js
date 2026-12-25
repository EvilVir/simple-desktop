// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {APP_RUN_STATES, POINTER_STATES} from '../shared/elementStylePlaces.js';
import {elementStyleAssigned} from '../shared/elementStyle.js';
import {highlightPlaceIds, highlightStatePlaceId} from '../shared/stylePlaces.js';
import {cssRgba, surfaceCss} from '../shared/surfaceStyle.js';

export const FOLDER_ITEM_ATTENTION = 'folderItemAttention';
export const NO_ATTENTION_BLUR = Object.freeze({enabled: false, radius: 0});

function iconStyleFamily(prefix, highlight, attention = null) {
    const statePlaces = POINTER_STATES.flatMap(pointer =>
        APP_RUN_STATES.slice(0, 2).map(run => `${prefix}${pointer}${run}`));
    return {prefix, highlight, statePlaces, attention};
}

const TASKBAR = iconStyleFamily('icon', 'highlight');
const TOP_PANEL = iconStyleFamily('topPanelIcon', 'defaultPanelHighlight');
const FOLDER = iconStyleFamily('folderItem', 'folderPopupHighlight', FOLDER_ITEM_ATTENTION);

export const ICON_STYLE_PLACES = Object.freeze([TASKBAR, TOP_PANEL, FOLDER]
    .flatMap(({statePlaces, highlight, attention}) =>
        [...statePlaces, ...highlightPlaceIds(highlight), ...(attention ? [attention] : [])]));

// The places a folder member draws other than its attention mark.
export const FOLDER_ITEM_PLACES = Object.freeze([...FOLDER.statePlaces, ...highlightPlaceIds(FOLDER.highlight)]);

function itemStyleFamily(item, settings) {
    if (item._taskbarAppFolderId)
        return FOLDER;

    return settings.isDefaultPanelWindows ? TOP_PANEL : TASKBAR;
}

export function iconStateStylesAssigned(item, settings) {
    if (item._taskbarApp?._simpleTaskbarLocation)
        return false;

    const {statePlaces, attention} = itemStyleFamily(item, settings);
    return statePlaces.some(place => elementStyleAssigned(settings, place)) ||
        Boolean(attention && elementStyleAssigned(settings, attention));
}

export function iconStylePlace(item, settings) {
    const {prefix, highlight} = itemStyleFamily(item, settings);
    const pressed = item._taskbarButton.pressed || item._taskbarFolderCellPressed;
    const hovered = item.hover || item.has_style_pseudo_class('hover') ||
        global.stage.get_key_focus() === item._taskbarButton;
    const pointer = pressed ? 'Pressed' : hovered ? 'Hover' : 'Rest';
    const focused = item._taskbarFocused;
    const run = item._taskbarIconStyleRunning ? 'Running' : 'Idle';
    // A focused button under the pointer, or a folder with its popup open,
    // draws the focused hover state.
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
