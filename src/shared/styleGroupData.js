// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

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

// States added to a part: a set stored before (its partsRevision below the
// revision) gives each new state a copy of the look of the state it comes
// from, without corners and padding, which the new state inherits through
// its shape keys (styles.js:splitStates). The Alt-Tab titles had one look
// for every state of their card.
export const SPLIT_STATES = Object.freeze([
    {part: 'altTab-titles', from: 'normal', to: ['hover', 'pressed', 'attention'], revision: 4},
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
// pointer while the hover state has no style; an open menu shows the pressed
// look.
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

const startMenuApps = appStates('startMenuPinned', 'startMenuApp', 'spotlightResult');
const startMenuAppPrefixes = ['startMenuPinned', 'startMenuApp', 'spotlightResult'];

const ALT_TAB_TEXT_FIELDS = Object.freeze(['text', 'hasText', 'themeTextTransparency', 'font', 'textShadow']);

export const STYLE_GROUPS = Object.freeze([
    {id: 'taskbar', title: N_('Taskbar'), mode: 'taskbar', parts: [
        {id: 'bar', title: N_('Bar'), states: {
            normal: ['taskbar'],
            touched: ['taskbarTouched'],
        }},
    ]},
    {id: 'dock', title: N_('Dock'), mode: 'dock', parts: [
        {id: 'bar', title: N_('Bar'), states: {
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
                attention: ['attention'],
            })},
        {id: 'folderIcons', title: N_('Folder icons'), states: {normal: ['folderIcon']}},
        {id: 'indicators', title: N_('Indicators'), stateTitles: FOCUSED_APP, states: {
            running: ['indicatorRunning'],
            active: ['indicatorFocused'],
        }},
        {id: 'badges', title: N_('Badges'), states: {normal: ['notificationBadges']}},
        {id: 'progress', title: N_('Progress'), states: {normal: ['progressBars']}},
    ]},
    {id: 'otherButtons', title: N_('Taskbar other buttons'), parts: [
        {id: 'buttons', title: N_('Buttons'), states: joinStates(
            pointerStates('menuButton', 'plainButton'),
            {active: openStates('menuButton')},
            scopeHighlightStates('clock', 'system', 'tray', 'folderMenu'))},
        // The line beside the button is its border; the active state shows
        // while the desktop is shown.
        {id: 'showDesktop', title: N_('Show desktop button'), stateTitles: {active: N_('Desktop shown')},
            // The button has no text.
            hiddenFields: ['text', 'hasText', 'themeTextTransparency', 'font'],
            states: {
                normal: ['showDesktop', 'showDesktopRest'],
                hover: ['showDesktopHover'],
                pressed: ['showDesktopPressed'],
                active: ['showDesktopShown'],
            }},
    ]},
    {id: 'appPopups', title: N_('Folder popups'), parts: [
        {id: 'popups', title: N_('Popups'), states: {normal: ['folderPopupPopup']}},
        {id: 'titles', title: N_('Titles'), states: {normal: ['folderPopupTitle']}},
        {id: 'items', title: N_('Items'), stateTitles: FOCUSED_APP, states: joinStates(
            appStates('folderItem'),
            {
                normal: ['folderPopupIcon'],
                hover: ['folderPopupHighlightHover'],
                pressed: ['folderPopupHighlightPressed'],
                active: ['folderPopupHighlight'],
                attention: ['folderItemAttention'],
            })},
    ]},
    {id: 'trayPopups', title: N_('Overflow and tray popups'), parts: [
        {id: 'popups', title: N_('Popups'), states: {normal: ['trayPopup', 'overflowPopup']}},
        // Tray items keep the look of the stylesheet while folder items
        // take a style, as in the original extension.
        {id: 'trayItems', title: N_('Tray items'), states: joinStates(
            pointerStates('trayItem'),
            {active: openStates('trayItem')})},
    ]},
    {id: 'startMenu', title: N_('Start menu and Spotlight popups'), parts: [
        {id: 'popups', title: N_('Popups'), states: {normal: ['startMenuPopup', 'spotlightPopup']}},
        {id: 'apps', title: N_('Applications'), states: joinStates(startMenuApps, {
            hover: startMenuAppPrefixes.map(prefix => `${prefix}HoverFocused`),
            pressed: startMenuAppPrefixes.map(prefix => `${prefix}PressedFocused`),
            active: startMenuAppPrefixes.map(prefix => `${prefix}RestFocused`),
            attention: startMenuAppPrefixes.map(prefix => `${prefix}Attention`),
        })},
        {id: 'buttons', title: N_('Buttons'),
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
        {id: 'titles', title: N_('Titles'), states: {normal: ['previewTitle']}},
        {id: 'miniatures', title: N_('Window miniature'),
            hiddenFields: ['themeTextTransparency'], states: {normal: ['previewMiniature']}},
        {id: 'cards', title: N_('Window cards'), states: {
            normal: ['previewItemRest'],
            hover: ['previewHighlight'],
            pressed: ['previewItemPressed'],
            attention: ['previewItemAttention'],
        }},
    ]},
    {id: 'altTab', title: N_('Alt-Tab'), parts: [
        // The switcher and its cards show no text of their own: the titles
        // have it, in the state of their card (styles.js:moveAltTabText).
        {id: 'popups', title: N_('Popups'), hiddenFields: ALT_TAB_TEXT_FIELDS,
            states: {normal: ['gridAltTabPopup']}},
        {id: 'titles', title: N_('Titles'), states: {
            normal: ['altTabTitle'],
            hover: ['altTabTitleHover'],
            pressed: ['altTabTitlePressed'],
            attention: ['altTabTitleAttention'],
        }},
        {id: 'icons', title: N_('Icons'), hiddenFields: ['themeTextTransparency'],
            states: {normal: ['altTabIcon']}},
        {id: 'miniatures', title: N_('Window miniature'), hiddenFields: ['themeTextTransparency'],
            states: {normal: ['altTabMiniature']}},
        {id: 'cards', title: N_('Window cards'), hiddenFields: ALT_TAB_TEXT_FIELDS, states: {
            normal: ['altTabItemRest'],
            hover: ['gridAltTabHighlight'],
            pressed: ['altTabItemPressed'],
            attention: ['altTabItemAttention'],
        }},
    ]},
    {id: 'volume', title: N_('Volume popover'), parts: []},
    {id: 'tooltips', title: N_('Tooltips'), parts: [
        {id: 'tooltips', title: N_('Tooltips'), states: {normal: ['tooltipPopup']}},
    ]},
    {id: 'separators', title: N_('Separators'), parts: []},
]);
