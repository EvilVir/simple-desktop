// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {BLUR_OPACITY_FIELD, DEFAULT_BLUR_OPACITY} from './blurOpacity.js';
import {DEFAULT_GRADIENT_ANGLE, DEFAULT_GRADIENT_MIDPOINT} from './gradientAngle.js';
import {closeButtonPlaces, windowPartPlaces} from './styleGroupData.js';

// The places of element states that had no style of their own before the
// element tree: each answers the same keys, element-<place>-<field>, with
// the fields of its style. While a place has no style its "assigned" key is
// false and the element keeps the look it had before.

const N_ = text => text;

// Each field with the type and the default of its key.
export const ELEMENT_STYLE_FIELDS = Object.freeze({
    assigned: ['b', false],
    bgSource: ['s', 'theme'],
    bg: ['s', 'rgb(0,0,0)'],
    hasGradient: ['b', false],
    gradientSource: ['s', 'custom'],
    gradient: ['s', 'rgb(255,255,255)'],
    angle: ['i', DEFAULT_GRADIENT_ANGLE],
    midpoint: ['i', DEFAULT_GRADIENT_MIDPOINT],
    transparency: ['i', 0],
    hasBorder: ['b', false],
    borderSource: ['s', 'theme'],
    border: ['s', 'rgb(255,255,255)'],
    borderTransparency: ['i', 0],
    borderWidth: ['i', 1],
    // Whether the border is left to the theme: no style draws it, or the
    // style inherits it from states without one. A styled state whose
    // Border is off draws none, not the theme border.
    themeBorder: ['b', true],
    hasText: ['b', false],
    // Icon Dominant: the text takes the colour of the element's icon.
    textSource: ['s', 'theme'],
    text: ['s', 'rgb(255,255,255)'],
    themeTextTransparency: ['i', 0],
    font: ['s', ''],
    // Where the text sits (textAlign.js), '' as the element draws it.
    textAlign: ['s', ''],
    blurEnabled: ['b', false],
    blurRadius: ['i', 30],
    blurMode: ['s', 'static'],
    [BLUR_OPACITY_FIELD]: ['i', DEFAULT_BLUR_OPACITY],
    // The shadows of styleEffects.js, as JSON.
    shadow: ['s', ''],
    glow: ['s', ''],
    iconShadow: ['s', ''],
    textShadow: ['s', ''],
});

const kebab = text => text.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`);

export function elementStyleKey(placeId, field) {
    return `element-${kebab(placeId)}-${kebab(field)}`;
}

// The running states of an application element, and the look of each
// pointer state: at rest, hovered or selected, and pressed or activated.
export const APP_RUN_STATES = Object.freeze(['Idle', 'Running', 'Focused']);
export const POINTER_STATES = Object.freeze(['Rest', 'Hover', 'Pressed']);

const RUN_TITLES = {Idle: N_('not running'), Running: N_('running'), Focused: N_('focused')};
const POINTER_TITLES = {Rest: N_('at rest'), Hover: N_('hovered'), Pressed: N_('pressed')};

function appStatePlaces(prefix, title, {skip = []} = {}) {
    const places = [];
    for (const pointer of POINTER_STATES) {
        for (const run of APP_RUN_STATES) {
            const id = `${prefix}${pointer}${run}`;
            if (!skip.includes(id))
                places.push([id, `${title}, ${POINTER_TITLES[pointer]}, ${RUN_TITLES[run]}`]);
        }
    }
    if (!skip.includes(`${prefix}Attention`))
        places.push([`${prefix}Attention`, `${title}, ${N_('attention')}`]);
    return places;
}

function pointerPlaces(prefix, title) {
    return POINTER_STATES.map(pointer => [`${prefix}${pointer}`, `${title}, ${POINTER_TITLES[pointer]}`]);
}

// The look of a button that opens a menu, with its menu closed and open.
function menuButtonPlaces(prefix, title) {
    return [
        ...pointerPlaces(prefix, title),
        ...POINTER_STATES.map(pointer => [`${prefix}Open${pointer}`,
            `${title}, ${N_('menu open')}, ${POINTER_TITLES[pointer]}`]),
    ];
}

function windowCardPartPlaces(prefix, title) {
    const {normal, hover, pressed, attention} = windowPartPlaces(prefix);
    return [[normal, title], [hover, `${title}, ${POINTER_TITLES.Hover}`],
        [pressed, `${title}, ${POINTER_TITLES.Pressed}`], [attention, `${title}, ${N_('attention')}`]];
}

function closeButtonStatePlaces(prefix, title) {
    const {normal, hover} = closeButtonPlaces(prefix);
    return [[normal, title], [hover, `${title}, ${POINTER_TITLES.Hover}`]];
}

// Every element state place: [id, title]. Titles are joined in English for
// logs; the preferences show their own labels.
export const ELEMENT_STATE_PLACES = Object.freeze([
    // The focused states of the application icons are the highlight places.
    ...appStatePlaces('icon', N_('Application icon'), {skip: ['iconRestFocused', 'iconHoverFocused',
        'iconPressedFocused', 'iconAttention']}),
    ...appStatePlaces('topPanelIcon', N_('GNOME top panel application'), {skip: ['topPanelIconRestFocused',
        'topPanelIconHoverFocused', 'topPanelIconPressedFocused', 'topPanelIconAttention']}),
    // A folder while its popup is open, and the Start button.
    ['iconOpen', `${N_('Application icon')}, ${N_('menu open')}`],
    ['topPanelIconOpen', `${N_('GNOME top panel application')}, ${N_('menu open')}`],
    ...menuButtonPlaces('startButton', N_('Start button')).filter(([id]) =>
        !['startButtonHover', 'startButtonPressed'].includes(id)),
    ...menuButtonPlaces('menuButton', N_('Panel menu button')),
    ...pointerPlaces('plainButton', N_('Panel button')),
    ...pointerPlaces('showDesktop', N_('Show desktop button')),
    ['showDesktopShown', N_('Show desktop button, desktop shown')],
    ...menuButtonPlaces('trayItem', N_('Tray menu button')),
    ...appStatePlaces('folderItem', N_('Folder popup application'), {skip: ['folderItemRestFocused',
        'folderItemHoverFocused', 'folderItemPressedFocused']}),
    ['previewItemRest', N_('Window preview, at rest')],
    ['previewItemPressed', N_('Window preview, pressed')],
    ['previewItemAttention', N_('Window preview, attention')],
    ['altTabItemRest', N_('Alt-Tab window, at rest')],
    ['altTabItemPressed', N_('Alt-Tab window, pressed')],
    ['altTabItemAttention', N_('Alt-Tab window, attention')],
    ...pointerPlaces('startMenuNav', N_('Start menu navigation button')),
    ...pointerPlaces('startMenuFooter', N_('Start menu bottom button')),
    ...appStatePlaces('startMenuPinned', N_('Start menu pinned application')),
    ...appStatePlaces('startMenuApp', N_('Start menu application')),
    ...pointerPlaces('startMenuCategory', N_('Start menu category')),
    ['spotlightPopup', N_('Spotlight')],
    ['startMenuSearchRest', N_('Start menu search box, at rest')],
    ['startMenuSearchHover', N_('Start menu search box, hovered')],
    ['startMenuSearchFocused', N_('Start menu search box, focused')],
    ['startMenuHeading', N_('Start menu heading')],
    ['startMenuFooterBar', N_('Start menu footer')],
    ['folderPopupTitle', N_('Folder popup title')],
    ...windowCardPartPlaces('previewTitle', N_('Window preview title')),
    ['previewIcon', N_('Window preview icon')],
    ...windowCardPartPlaces('previewMiniature', N_('Window miniature')),
    ...windowCardPartPlaces('altTabTitle', N_('Alt-Tab window title')),
    ['altTabIcon', N_('Alt-Tab window icon')],
    ...windowCardPartPlaces('altTabMiniature', N_('Alt-Tab window miniature')),
    ...closeButtonStatePlaces('preview', N_('Window preview close button')),
    ...closeButtonStatePlaces('altTab', N_('Alt-Tab close button')),
    ...appStatePlaces('spotlightResult', N_('Spotlight result')),
]);

// The fields a place has no renderer for: the attention mark draws over the
// icon, the icons of the Spotlight belong to its results, titles are text
// only and the Show desktop button has neither. Text keys stay, as every
// place's theme text transparency is read (themeTextOpacity.js). The border
// of the Show desktop button is the line beside it, which only the normal
// state draws (stylePlaces.js:showDesktopEntries), with the width of its
// rest place.
const SHOW_DESKTOP_UNDRAWN = ['iconShadow', 'textShadow', 'textAlign', 'hasBorder', 'border', 'borderSource',
    'borderTransparency'];
const MINIATURE_UNDRAWN = Object.keys(ELEMENT_STYLE_FIELDS)
    .filter(field => !['shadow', 'themeTextTransparency',
        'hasBorder', 'border', 'borderSource', 'borderTransparency', 'borderWidth'].includes(field));
// A close button draws its background, its border and the colour of its
// icon (the text colour); it has no text, blur or shadows.
const CLOSE_BUTTON_UNDRAWN = ['font', 'textAlign', 'blurEnabled', 'blurRadius', 'blurMode', BLUR_OPACITY_FIELD,
    'shadow', 'glow', 'iconShadow', 'textShadow'];
const UNDRAWN_FIELDS = Object.freeze({
    showDesktopRest: SHOW_DESKTOP_UNDRAWN,
    showDesktopHover: [...SHOW_DESKTOP_UNDRAWN, 'borderWidth'],
    showDesktopPressed: [...SHOW_DESKTOP_UNDRAWN, 'borderWidth'],
    showDesktopShown: [...SHOW_DESKTOP_UNDRAWN, 'borderWidth'],
    attention: ['iconShadow', 'textShadow', 'textAlign'],
    folderItemAttention: ['iconShadow', 'textShadow'],
    // The Spotlight holds its results, which align their own text.
    spotlightPopup: ['iconShadow', 'textAlign'],
    // St.Entry places its text and hint itself, so the search box has no
    // text alignment.
    startMenuSearchRest: ['textAlign'],
    startMenuSearchHover: ['textAlign'],
    startMenuSearchFocused: ['textAlign'],
    startMenuHeading: ['iconShadow'],
    startMenuFooterBar: ['iconShadow'],
    folderPopupTitle: ['iconShadow'],
    // The optional window icons draw only their own icon shadow.
    previewIcon: Object.keys(ELEMENT_STYLE_FIELDS)
        .filter(field => !['iconShadow', 'themeTextTransparency'].includes(field)),
    altTabIcon: Object.keys(ELEMENT_STYLE_FIELDS)
        .filter(field => !['iconShadow', 'themeTextTransparency'].includes(field)),
});

// The places whose renderer draws no blur behind them.
const UNBLURRED_PREFIXES = Object.freeze([
    'startMenuNav', 'startMenuFooter', 'startMenuCategory', 'startMenuPinned', 'startMenuApp',
    'spotlightResult', 'startMenuSearch', 'startMenuHeading', 'trayItem',
    'folderPopupTitle', 'previewTitle', 'altTabTitle', 'showDesktop',
]);
const BLUR_FIELDS = Object.freeze(['blurEnabled', 'blurMode', 'blurRadius', BLUR_OPACITY_FIELD]);

// Whether a place has a renderer for an element field.
export function placeDrawsField(placeId, field) {
    if (/^(preview|altTab)Miniature/.test(placeId))
        return !MINIATURE_UNDRAWN.includes(field);
    if (/^(preview|altTab)CloseButton/.test(placeId))
        return !CLOSE_BUTTON_UNDRAWN.includes(field);
    if (field === 'iconShadow' && /^(preview|altTab)Title/.test(placeId))
        return false;
    if (BLUR_FIELDS.includes(field) && UNBLURRED_PREFIXES.some(prefix => placeId.startsWith(prefix)))
        return false;
    return !UNDRAWN_FIELDS[placeId]?.includes(field);
}

export function elementPlaceEntries(placeId) {
    return Object.keys(ELEMENT_STYLE_FIELDS).filter(field => placeDrawsField(placeId, field))
        .map(field => [elementStyleKey(placeId, field), field]);
}

// The hover card places draw their surface from keys of their own
// (stylePlaces.js:previewHighlightEntries); their text takes the element
// keys of the text fields, so the title of a hovered or selected card draws
// the text of its style as the other card states draw theirs. The source
// of the border says where it is Icon Dominant, which those keys cannot
// (highlightSettings.js:cardHoverSurface).
export const CARD_HOVER_PLACES = Object.freeze(['gridAltTabHighlight', 'previewHighlight']);
const CARD_HOVER_FIELDS = Object.freeze(['hasText', 'textSource', 'text', 'themeTextTransparency', 'font', 'textAlign',
    'borderSource']);

export function cardHoverEntries(placeId) {
    return CARD_HOVER_FIELDS.map(field => [elementStyleKey(placeId, field), field]);
}

export function elementStyleKeyDefaults() {
    return [
        ...ELEMENT_STATE_PLACES.flatMap(([placeId]) =>
            Object.entries(ELEMENT_STYLE_FIELDS).map(([field, value]) => [elementStyleKey(placeId, field), value])),
        ...CARD_HOVER_PLACES.flatMap(placeId =>
            CARD_HOVER_FIELDS.map(field => [elementStyleKey(placeId, field), ELEMENT_STYLE_FIELDS[field]])),
    ];
}
