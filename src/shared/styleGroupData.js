// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The fields of an effective style (styleInheritance.js:effectiveStyle)
// that no state of its chain holds: they keep the theme look of the state
// that draws them (stylePlaces.js:drawnPlaceStyle), unlike a field a style
// switched off itself.
export const UNSTYLED = Symbol('unstyled fields');
const NO_FIELDS = Object.freeze(new Set());

export function unstyledFields(style) {
    return style?.[UNSTYLED] ?? NO_FIELDS;
}

// Marks a style that switches nothing on, holds the Background and Border
// of a new style and inherits from no state that is styled: it leaves its
// state untouched (styleInheritance.js:effectiveStyle).
export const UNTOUCHED = Symbol('untouched');

export function isUntouchedStyle(style) {
    return Boolean(style?.[UNTOUCHED]);
}

// The style groups of a set: what the style editor shows. A group is a kind
// of object on the desktop; a part is one kind of thing inside it; a state
// is how that part looks at rest, under the pointer and so on. Each state
// of a part has one style, and that style draws every place it names. The
// set keeps it as the style "<group>-<part>-<state>", and gives it to those
// places while it differs from a new style, so a state left alone keeps the
// look of the original extension.

const N_ = text => text;

// Parts split from another part: a set stored before the split (its
// partsRevision below the split's) gives the new part a copy of the styles
// of the old one, so both draw as before (styles.js:splitParts). Options a
// copy keeps under another key move with `keys`.
export const SPLIT_PARTS = Object.freeze([
    {from: 'windowPopups-popups', to: 'altTab-popups', revision: 1},
    {from: 'windowPopups-titles', to: 'altTab-titles', revision: 1},
    {from: 'windowPopups-cards', to: 'altTab-cards', revision: 1},
    {from: 'taskbar-bar', to: 'dock-bar', revision: 2, keys: {
        'panel-group-spacing': 'dock-panel-group-spacing',
        'locations-spacing': 'dock-locations-spacing',
    }},
    // The tray menu left the folder popups for a group of its own, with the
    // overflow popup.
    {from: 'appPopups-popups', to: 'trayPopups-popups', revision: 3},
]);

// Parts that moved to another group under a new id.
export const RENAMED_PARTS = Object.freeze([
    ['windowPopups-altTabPopups', 'altTab-popups'],
    ['windowPopups-altTabTitles', 'altTab-titles'],
    ['windowPopups-altTabCards', 'altTab-cards'],
    ['appPopups-trayItems', 'trayPopups-trayItems'],
]);

// The groups shown in one bar mode only (group.mode): the taskbar and the
// dock each have a style group of their own.
export function groupShown(group, bar) {
    return !group.mode || group.mode === bar;
}

export const STYLE_STATES = Object.freeze({
    normal: N_('Normal'),
    running: N_('Running'),
    hover: N_('Hover'),
    pressed: N_('Pressed'),
    active: N_('Active'),
    focusedHover: N_('Focused hover'),
    open: N_('Open'),
    attention: N_('Attention'),
    touched: N_('Window touching'),
});

// The title of a state of a part: its own (part.stateTitles), else the
// common one.
export function stateTitle(part, state) {
    return part.stateTitles?.[state] ?? STYLE_STATES[state];
}

// The active state of an application is its focus.
const FOCUSED_APP = Object.freeze({active: N_('Focused app')});

// Neither button the Open state draws, the Start button and a folder, has a
// text, so its text rows would do nothing.
const OPEN_TEXTLESS = Object.freeze({open: ['text', 'hasText', 'textSource', 'themeTextTransparency', 'font',
    'textAlign', 'textHalign', 'textValign', 'textShadow']});
const SHOW_DESKTOP_LINE_FIELDS = Object.freeze(['hasBorder', 'border', 'borderSource', 'borderTransparency',
    'borderWidth', 'themeBorder']);

const appStates = (...prefixes) => ({
    normal: prefixes.map(prefix => `${prefix}RestIdle`),
    running: prefixes.map(prefix => `${prefix}RestRunning`),
    hover: prefixes.flatMap(prefix => [`${prefix}HoverIdle`, `${prefix}HoverRunning`]),
    pressed: prefixes.flatMap(prefix => [`${prefix}PressedIdle`, `${prefix}PressedRunning`]),
});

const pointerStates = (...prefixes) => ({
    normal: prefixes.map(prefix => `${prefix}Rest`),
    hover: prefixes.map(prefix => `${prefix}Hover`),
    pressed: prefixes.map(prefix => `${prefix}Pressed`),
});

// The highlight of a panel button with a menu. Its own look shows under the
// pointer while the hover state has no style. An open menu draws the Menu
// open state (menuButtonOpen*) or the theme, never the open look of the
// highlight (panelButtonHighlightLayer.js:_syncState themeOnly), so the
// part has no Open state (N8, 2026-12-25; styles.js:RETIRED_STYLE_IDS).
const scopeHighlightStates = (...scopes) => ({
    hover: scopes.flatMap(scope => [`${scope}HighlightHover`, `${scope}Highlight`]),
    pressed: scopes.map(scope => `${scope}HighlightPressed`),
});

const openStates = prefix => ['Rest', 'Hover', 'Pressed'].map(pointer => `${prefix}Open${pointer}`);

function joinStates(...parts) {
    const states = {};
    for (const part of parts) {
        for (const [state, places] of Object.entries(part))
            states[state] = [...states[state] ?? [], ...places];
    }
    return states;
}

// The state of an open Start menu or folder popup, and its place that drew
// the only thing the state had before: the highlight of the Start button.
export const OPEN_STYLE_ID = 'appButtons-buttons-open';
export const OPEN_HIGHLIGHT_PLACE = 'startButtonHighlightOpen';
// The style key that says whether that state has a style of its own which
// draws in full (styleKeyBackend.js). Without one an open folder draws Hover
// or Focused hover, and the open Start button the look of its highlight.
export const OPEN_STYLED_KEY = 'app-button-open-styled';

const startMenuApps = appStates('startMenuPinned', 'startMenuApp', 'spotlightResult');
const startMenuAppPrefixes = ['startMenuPinned', 'startMenuApp', 'spotlightResult'];

export function windowPartPlaces(prefix) {
    return {normal: prefix, hover: `${prefix}Hover`, pressed: `${prefix}Pressed`, attention: `${prefix}Attention`};
}

// The close button on a window card: its own colour, icon colour and
// border while at rest and while hovered.
export function closeButtonPlaces(prefix) {
    return {normal: `${prefix}CloseButton`, hover: `${prefix}CloseButtonHover`};
}

function closeButtonPart(prefix) {
    // The text colour of the style colours the icon, so its rows say so.
    return {id: 'closeButtons', title: N_('Close buttons'), inheritFromNormal: true,
        lookTitles: {text: N_('Icon'), textColor: N_('Icon colour'), textTransparency: N_('Icon transparency')},
        states: Object.fromEntries(Object.entries(closeButtonPlaces(prefix)).map(([state, place]) => [state, [place]]))};
}

function windowCardPart(id, title, prefix, hiddenFields = []) {
    return {id, title, hiddenFields, inheritFromNormal: true,
        states: Object.fromEntries(Object.entries(windowPartPlaces(prefix)).map(([state, place]) => [state, [place]]))};
}

export const STYLE_GROUPS = Object.freeze([
    {id: 'taskbar', title: N_('Taskbar'), mode: 'taskbar', parts: [
        {id: 'bar', title: N_('Bar'), states: {
            normal: ['taskbar'],
            touched: ['taskbarTouched'],
        }},
    ]},
    {id: 'dock', title: N_('Dock'), mode: 'dock', parts: [
        // The Dock shows text only in its application labels, which set
        // their own size (taskbarAppearanceController.js:_labelTextStyle).
        {id: 'bar', title: N_('Bar'), fontSizeHidden: true, states: {
            normal: ['dock'],
            touched: ['dockTouched'],
        }},
    ]},
    {id: 'appButtons', title: N_('Taskbar app, folder and Start menu buttons'), parts: [
        {id: 'buttons', title: N_('Buttons'), stateTitles: FOCUSED_APP, states: joinStates(
            appStates('icon', 'topPanelIcon'),
            {
                normal: ['startButtonRest', 'appLabels', 'defaultPanelAppLabels'],
                hover: ['highlightHover', 'defaultPanelHighlightHover', 'startButtonHighlightHover',
                    'startButtonHighlight'],
                pressed: ['highlightPressed', 'defaultPanelHighlightPressed', 'startButtonHighlightPressed'],
                // The open Start button keeps the look of its highlight, as
                // the original extension drew it.
                active: ['highlight', 'defaultPanelHighlight'],
                // A focused button under the pointer.
                focusedHover: ['highlightFocusHover', 'defaultPanelHighlightFocusHover'],
                // The Start button while its menu is open and a folder while
                // its popup is. A style of before folders drew it stays on
                // the highlight of the Start button until it is edited
                // (styles.js:keepOpenLook).
                open: [OPEN_HIGHLIGHT_PLACE, 'iconOpen', 'topPanelIconOpen'],
                attention: ['attention'],
            }), stateHiddenFields: OPEN_TEXTLESS},
        {id: 'folderIcons', title: N_('Folder icons'), states: {normal: ['folderIcon']}},
        {id: 'indicators', title: N_('Indicators'), stateTitles: FOCUSED_APP, states: {
            running: ['indicatorRunning'],
            active: ['indicatorFocused'],
        }},
        {id: 'badges', title: N_('Badges'), states: {normal: ['notificationBadges']}},
        {id: 'progress', title: N_('Progress'), states: {normal: ['progressBars']}},
    ]},
    {id: 'otherButtons', title: N_('Taskbar other buttons'), parts: [
        // A button is as long as its label along the bar, so its text moves
        // only across the bar (textAlignAxes, see styleGroupPage.js).
        // Across a vertical bar a button is centred in its thickness, so
        // Left and Right could only move both sides: there it pads Top and
        // Bottom only (paddingSides 'vertical', N26).
        // Of the buttons with a text only the focused app shows an icon,
        // whose colour Icon Dominant gives the text (textDominantKey).
        {id: 'buttons', title: N_('Buttons'), textAlignAxes: 'across', paddingSides: 'vertical',
            textDominantKey: 'focused-app-visible',
            // The look of a button while its menu is open.
            stateTitles: {active: N_('Menu open')}, states: joinStates(
            pointerStates('menuButton', 'plainButton'),
            {active: openStates('menuButton')},
            scopeHighlightStates('clock', 'system', 'tray', 'folderMenu'))},
        // The line beside the button is its border; the active state shows
        // while the desktop is shown.
        {id: 'showDesktop', title: N_('Show desktop button'), stateTitles: {active: N_('Desktop shown')},
            // The button has no text, and its padding widens it along the
            // bar only.
            hiddenFields: ['text', 'hasText', 'themeTextTransparency', 'font'], paddingSides: 'along',
            // Only Normal draws the line, in its own colour and width
            // (elementStylePlaces.js:UNDRAWN_FIELDS): the other states have
            // no Border rows (N11, 2026-12-25).
            stateHiddenFields: Object.fromEntries(['hover', 'pressed', 'active'].map(state =>
                [state, SHOW_DESKTOP_LINE_FIELDS])),
            states: {
                normal: ['showDesktop', 'showDesktopRest'],
                hover: ['showDesktopHover'],
                pressed: ['showDesktopPressed'],
                active: ['showDesktopShown'],
            }},
    ]},
    {id: 'appPopups', title: N_('Folder popups'), parts: [
        {id: 'popups', title: N_('Popups'), states: {normal: ['folderPopupPopup']}},
        // The title is one line as tall as its text, with no room to move
        // it up or down.
        {id: 'titles', title: N_('Titles'), hiddenFields: ['textValign'], states: {normal: ['folderPopupTitle']}},
        // A grid cell is one line of name under the icon, with no room to
        // move it up or down; the list gives it the height of the icon.
        {id: 'items', title: N_('Items'), stateTitles: FOCUSED_APP, textAlignAxes: 'folderLayout', states: joinStates(
            appStates('folderItem'),
            {
                normal: ['folderPopupIcon'],
                hover: ['folderPopupHighlightHover'],
                pressed: ['folderPopupHighlightPressed'],
                active: ['folderPopupHighlight'],
                focusedHover: ['folderPopupHighlightFocusHover'],
                attention: ['folderItemAttention'],
            })},
    ]},
    {id: 'trayPopups', title: N_('Overflow and tray popups'), parts: [
        {id: 'popups', title: N_('Popups'), states: {normal: ['trayPopup', 'overflowPopup']}},
        // Tray items keep the look of the stylesheet while folder items
        // take a style, as in the original extension.
        // A tray item is as wide as its icon and label; a label lower than
        // the icon has room only vertically.
        {id: 'trayItems', title: N_('Tray items'), textAlignAxes: ['textValign'], states: joinStates(
            pointerStates('trayItem'),
            {active: openStates('trayItem')})},
    ]},
    {id: 'startMenu', title: N_('Start menu and Spotlight popups'), parts: [
        {id: 'popups', title: N_('Popups'), states: {normal: ['startMenuPopup', 'spotlightPopup']}},
        {id: 'apps', title: N_('Applications'), stateTitles: FOCUSED_APP, states: joinStates(startMenuApps, {
            hover: startMenuAppPrefixes.map(prefix => `${prefix}HoverFocused`),
            pressed: startMenuAppPrefixes.map(prefix => `${prefix}PressedFocused`),
            active: startMenuAppPrefixes.map(prefix => `${prefix}RestFocused`),
            attention: startMenuAppPrefixes.map(prefix => `${prefix}Attention`),
        })},
        // Each button is as tall and as wide as its text: the text has no
        // room to move, but the user button of the footer moves along it
        // (startMenuItemStyles.js:_syncItem, footerName; fix list F60).
        {id: 'buttons', title: N_('Buttons'), hiddenFields: ['textValign'],
            lookSubtitles: {textHalign: N_('Moves the user button along the footer')},
            states: pointerStates('startMenuNav', 'startMenuFooter', 'startMenuCategory')},
        {id: 'search', title: N_('Search box'), states: {
            normal: ['startMenuSearchRest'],
            hover: ['startMenuSearchHover'],
            active: ['startMenuSearchFocused'],
        }},
        {id: 'headings', title: N_('Headings'), states: {normal: ['startMenuHeading']}},
        {id: 'footer', title: N_('Footer'), states: {normal: ['startMenuFooterBar']}},
    ]},
    {id: 'windowPopups', title: N_('Window previews'), parts: [
        {id: 'popups', title: N_('Popups'), states: {normal: ['previewPopup']}},
        windowCardPart('titles', N_('Titles'), 'previewTitle'),
        {id: 'icons', title: N_('Icons'), hiddenFields: ['themeTextTransparency'],
            states: {normal: ['previewIcon']}},
        windowCardPart('miniatures', N_('Window miniature'), 'previewMiniature', ['themeTextTransparency']),
        {id: 'cards', title: N_('Window cards'), states: {
            normal: ['previewItemRest'],
            hover: ['previewHighlight'],
            pressed: ['previewItemPressed'],
            attention: ['previewItemAttention'],
        }},
        closeButtonPart('preview'),
    ]},
    {id: 'altTab', title: N_('Alt-Tab'), parts: [
        // Nothing lies beside the popup, so a margin only shifts it. A stored
        // one is still drawn, and the reset of the part clears it.
        {id: 'popups', title: N_('Popups'), hiddenFields: ['margin'], states: {normal: ['gridAltTabPopup']}},
        windowCardPart('titles', N_('Titles'), 'altTabTitle'),
        {id: 'icons', title: N_('Icons'), hiddenFields: ['themeTextTransparency'],
            states: {normal: ['altTabIcon']}},
        windowCardPart('miniatures', N_('Window miniature'), 'altTabMiniature', ['themeTextTransparency']),
        // The title is the card's only text and moves only by its own
        // vertical alignment (gridAltTabPopup.js:syncStyle): the built-in
        // Acrylic sets store one here that never moved it (fix list F34).
        // The margin of the cards is the gap between them.
        {id: 'cards', title: N_('Window cards'), hiddenFields: ['textValign'],
            lookTitles: {margin: N_('Space between cards')},
            states: {
                normal: ['altTabItemRest'],
                hover: ['gridAltTabHighlight'],
                pressed: ['altTabItemPressed'],
                attention: ['altTabItemAttention'],
            }},
        closeButtonPart('altTab'),
    ]},
    {id: 'volume', title: N_('Volume popover'), parts: []},
    {id: 'tooltips', title: N_('Tooltips'), parts: [
        // A tooltip is as high as its text; lines of different length
        // (the Start menu title and description) align horizontally.
        {id: 'tooltips', title: N_('Tooltips'), textAlignAxes: ['textHalign'], states: {normal: ['tooltipPopup']}},
    ]},
    {id: 'separators', title: N_('Separators'), parts: []},
]);

export function groupStyleId(groupId, partId, state) {
    return `${groupId}-${partId}-${state}`;
}

// Every state of every part: {id, group, part, state, places}.
export const GROUP_STYLES = Object.freeze(STYLE_GROUPS.flatMap(group => group.parts.flatMap(part =>
    Object.entries(part.states).map(([state, places]) => Object.freeze({
        id: groupStyleId(group.id, part.id, state),
        group,
        part,
        state,
        places: Object.freeze([...places]),
    })))));

export function groupStyle(id) {
    return GROUP_STYLES.find(entry => entry.id === id) ?? null;
}

// The state each state of a part inherits from: the pointer states follow
// one another, and the lasting states branch off Running or Normal. A
// focused button under the pointer and an open menu drew the hover look
// before they had states of their own, so they follow Hover.
const STATE_PARENTS = Object.freeze({
    running: 'normal',
    hover: 'running',
    pressed: 'hover',
    active: 'running',
    focusedHover: 'hover',
    open: 'hover',
    attention: 'running',
    touched: 'normal',
});

// The nearest state of a part the state inherits from, or null. In a part
// without Running, such as menu buttons, Active and Open are a menu held
// open, which drew the pressed look, so they follow Pressed.
export function parentState({states, inheritFromNormal}, state) {
    if (inheritFromNormal)
        return state === 'normal' ? null : 'normal';
    if ((state === 'active' || state === 'open') && !('running' in states) && 'pressed' in states)
        return 'pressed';
    for (let parent = STATE_PARENTS[state]; parent; parent = STATE_PARENTS[parent]) {
        if (parent in states)
            return parent;
    }
    return null;
}

// Each state style of the style groups by id: the id prefix of its part,
// its state and the states of its part.
const STATE_STYLES = new Map(STYLE_GROUPS.flatMap(group => group.parts.flatMap(part =>
    Object.keys(part.states).map(state =>
        [`${group.id}-${part.id}-${state}`, {prefix: `${group.id}-${part.id}`, state, part}]))));

// The style id of the state a state style inherits from, or null.
export function parentStyleId(styleId) {
    const info = STATE_STYLES.get(styleId);
    const parent = info ? parentState(info.part, info.state) : null;
    return parent ? `${info.prefix}-${parent}` : null;
}
