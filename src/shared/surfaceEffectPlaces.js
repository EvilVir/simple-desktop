// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The places that draw a surface effect (highlightEffects/index.js) from
// the field highlightEffect of their style, each through a style key of its
// own (stylePlaces.js adds it). The surfaces draw theirs on the actor of
// their background; the elements draw the effect of the style of the state they
// are in, so each state chooses its own. No other place draws one, so the
// style editor shows the row only for these.

import {effectNeeds, readHighlightEffect} from './highlightEffects/index.js';

const appStatePlaces = prefix => ['Rest', 'Hover', 'Pressed'].flatMap(pointer =>
    ['Idle', 'Running'].map(run => `${prefix}${pointer}${run}`));
const pointerPlaces = prefix => ['Rest', 'Hover', 'Pressed'].map(pointer => `${prefix}${pointer}`);
// An application highlight in each state (stylePlaces.js:highlightPlaceIds).
const highlightPlaces = id => [id, `${id}Hover`, `${id}Pressed`, `${id}FocusHover`];

const SURFACE_EFFECT_PLACES = Object.freeze({
    // The bars and the popups. A bar a
    // window touches draws the effect of its Window touching state
    // (panelBackgroundStyle.js:syncPanelSurfaceEffects). The window
    // preview popup and the tooltips draw theirs on their box and label
    // (popupSurfaceStyle.js:resolvePopupStyle).
    surfaces: Object.freeze(['taskbar', 'taskbarTouched', 'dock', 'dockTouched', 'gridAltTabPopup', 'startMenuPopup', 'spotlightPopup',
        'folderPopupPopup', 'trayPopup', 'overflowPopup', 'previewPopup', 'tooltipPopup']),
    // Taskbar application buttons, folders and the Start button, in each
    // state (taskbarIconStyles.js:iconStylePlace, startButtonController.js).
    appButtons: Object.freeze([...appStatePlaces('icon'), ...appStatePlaces('topPanelIcon'),
        ...highlightPlaces('highlight'), ...highlightPlaces('defaultPanelHighlight'),
        'startButtonRest', 'iconOpen', 'topPanelIconOpen', 'attention']),
    // The other taskbar buttons (panelButtonHighlightLayer.js:_elementPlace).
    otherButtons: Object.freeze([...pointerPlaces('menuButton'), ...pointerPlaces('plainButton'),
        ...pointerPlaces('menuButtonOpen')]),
    // The applications of a folder popup.
    folderItems: Object.freeze([...appStatePlaces('folderItem'), ...highlightPlaces('folderPopupHighlight'),
        'folderItemAttention']),
    // The window cards of the window previews and of Alt-Tab.
    previewCards: Object.freeze(['previewItemRest', 'previewHighlight', 'previewItemPressed',
        'previewItemAttention']),
    altTabCards: Object.freeze(['altTabItemRest', 'gridAltTabHighlight', 'altTabItemPressed',
        'altTabItemAttention']),
});

const kebab = text => text.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`);

// The style key of each place, by place id.
export const SURFACE_EFFECT_KEYS = Object.freeze(Object.fromEntries(
    Object.values(SURFACE_EFFECT_PLACES).flat().map(id => [id, `${kebab(id)}-surface-effect`])));

// The places whose elements draw no effect under the Windows XP theme
// (taskbarAppearanceController.js, taskbarWindowAttention.js,
// startButtonController.js).
export const WINDOWS_XP_PLAIN_PLACES = Object.freeze([
    ...SURFACE_EFFECT_PLACES.appButtons, ...SURFACE_EFFECT_PLACES.folderItems]);

// The bars and popups (stylePlaces.js:drawnPlaceStyle).
export const SURFACE_PLACES = SURFACE_EFFECT_PLACES.surfaces;

// The style keys of every place, for change handlers.
export const ALL_SURFACE_EFFECT_KEYS = Object.freeze(Object.values(SURFACE_EFFECT_KEYS));

// The keys of a group of places.
export function surfaceEffectKeys(group) {
    return SURFACE_EFFECT_PLACES[group].map(id => SURFACE_EFFECT_KEYS[id]);
}

// The effect a place draws now, as highlightEffectPaint.js takes it, or
// null: for None, a place without a key and under the Windows 10 theme,
// which draws no effect (it locked the effect of the bars to None).
export function placeSurfaceEffect(settings, placeId) {
    const key = SURFACE_EFFECT_KEYS[placeId];
    if (!key || settings.get_boolean('windows-10-theme-enabled'))
        return null;
    return readHighlightEffect(settings.get_string(key));
}

// The Hover place of each element place at rest.
const REST_HOVER_PLACES = Object.freeze({
    ...Object.fromEntries(Object.keys(SURFACE_EFFECT_KEYS)
        .filter(id => id.includes('Rest') && SURFACE_EFFECT_KEYS[id.replace('Rest', 'Hover')])
        .map(id => [id, id.replace('Rest', 'Hover')])),
    ...Object.fromEntries(['highlight', 'defaultPanelHighlight', 'folderPopupHighlight']
        .map(id => [id, `${id}Hover`])),
    startButtonRest: 'highlightHover',
    previewItemRest: 'previewHighlight',
    altTabItemRest: 'gridAltTabHighlight',
});

// The effect an element draws in the state of placeId. A state at rest
// without an effect of its own keeps the effect of its Hover state when
// that one paints near the pointer at rest (needs.pointer.reach, Reveal
// light while it follows the pointer), with rest set: it then shows only within that reach.
export function stateSurfaceEffect(settings, placeId) {
    const effect = placeSurfaceEffect(settings, placeId);
    const hoverPlace = REST_HOVER_PLACES[placeId];
    if (effect || !hoverPlace)
        return effect;
    const hover = placeSurfaceEffect(settings, hoverPlace);
    return hover && effectNeeds(hover.definition, hover.options).pointer?.reach ? {...hover, rest: true} : null;
}
