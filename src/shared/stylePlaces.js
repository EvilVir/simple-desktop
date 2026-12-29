// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {HIGHLIGHT_STYLE_SCOPES, highlightStateKey} from './highlightStyleScopes.js';
import {MENU_ITEM_STYLE_SCOPES} from './menuItemStyleScopes.js';
import {TOUCHED_PREFIX} from './panelTouchedKeys.js';
import {plainStyleEntries} from './plainStyle.js';
import {POPUP_STYLE_SCOPES, SYSTEM_POPUP_SCOPES, TEXT_ALIGN_SCOPES} from './popupStyleSettings.js';
import {parseColor} from './surfaceStyle.js';
import {cardHoverEntries, ELEMENT_STATE_PLACES, elementPlaceEntries} from './elementStylePlaces.js';
import {CORNER_RADIUS_KEYS} from './cornerRadius.js';
import {MARGIN_KEYS, PADDING_KEYS, paddingText} from './stylePadding.js';
import {DEFAULT_ICON_SIZE, ICON_SIZE_KEYS} from './styleIconSize.js';
import {EFFECT_FIELDS, effectText, STYLE_EFFECT_KEYS} from './styleEffects.js';
import {gradientAxis, gradientGeometryKey} from './gradientAngle.js';
import {textAlignText} from './textAlign.js';
import {WHOLE_EFFECT, effectCoverage, highlightEffectText} from './highlightEffects/index.js';
import {fadedLayerOpacity} from './layerFade.js';
import {BLUR_OPACITY_FIELD, blurOpacityKey} from './blurOpacity.js';
import {SURFACE_EFFECT_KEYS, SURFACE_PLACES} from './surfaceEffectPlaces.js';
import {isUntouchedStyle, unstyledFields} from './styleGroupData.js';

// Whether the hovered Alt-Tab card keeps the theme's accent border: without
// a style, or with a Border inherited from states without a style.
export const GRID_ALT_TAB_THEME_BORDER_KEY = 'grid-alt-tab-highlight-theme-border';

// The places that take a style, and the setting keys each one draws with.
// The keys are not stored: their values come from the style the place uses
// (see styleKeyBackend.js), and from their defaults while it uses none. A
// style has one look, so a key of the dark theme and its light sibling get
// the same value. Each key entry is [key, field]. A field a place has no key
// for is not used there.

const N_ = text => text;

// The themes that write settings of their own which a style would override.
// While one of them is on, the places locked by it override nothing.
export const SETTING_OVERRIDE_LOCKS = Object.freeze(['windows-xp-theme-enabled', 'macos-dock-theme-enabled']);

// The modes whose own values of the settings they write
// (styleOptions.js:THEME_LOCKED_KEYS) win over the options of a style: the
// looks above and Windows 10, whose Start logo, icon size and spacing a set
// hid (N38). Windows 10 locks only those options; the places, the theme of
// a set and the indicator colors stay the set's there.
export const OPTION_OVERRIDE_LOCKS = Object.freeze([...SETTING_OVERRIDE_LOCKS, 'windows-10-theme-enabled']);

// The same field for the key of each theme.
function both(dark, light, field) {
    return [[dark, field], [light, field]];
}

function sibling(key, field) {
    return both(key, `${key}-light`, field);
}

// The fields of a background with an optional gradient and border.
function surfaceEntries(prefix) {
    const pair = (suffix, field) => sibling(`${prefix}${suffix}`, field);
    return [
        ...pair('custom-color-enabled', 'hasBg'),
        ...pair('color', 'bg'),
        ...pair('gradient-enabled', 'hasGradient'),
        ...pair('gradient-color', 'gradient'),
        ...pair('gradient-direction', 'direction'),
        ...pair('transparency', 'transparency'),
        ...pair('border-custom-color-enabled', 'hasBorder'),
        ...pair('border-color', 'border'),
        ...pair('border-transparency', 'borderTransparency'),
        [`${prefix}border-width`, 'borderWidth'],
    ];
}

function textEntries(prefix) {
    return [
        ...sibling(`${prefix}text-color-enabled`, 'hasText'),
        ...sibling(`${prefix}text-color`, 'text'),
        [`${prefix}theme-text-transparency`, 'themeTextTransparency'],
        [`${prefix}font`, 'font'],
    ];
}

function popupScopeEntries(scope) {
    return [
        [`${scope}-style-override`, 'assigned'],
        ...surfaceEntries(`${scope}-`),
        ...textEntries(`${scope}-`),
        [`${scope}-blur-enabled`, 'blurEnabled'],
        [`${scope}-blur-mode`, 'blurMode'],
        [`${scope}-blur-radius`, 'blurRadius'],
    ];
}

function highlightScopeEntries(scope) {
    return [
        [`${scope}-style-override`, 'assigned'],
        ...surfaceEntries(`${scope}-`),
        [`${scope}-blur-enabled`, 'blurEnabled'],
        [`${scope}-blur-radius`, 'blurRadius'],
        ...colorSourceEntries(`${scope}-`),
    ];
}

// Where the colors of a highlight come from, so an icon can give its own.
function colorSourceEntries(prefix) {
    return [
        [`${prefix}color-source`, 'bgSource'],
        [`${prefix}gradient-color-source`, 'gradientSource'],
    ];
}

function iconHighlightEntries(prefix) {
    return [
        ...surfaceEntries(`${prefix}highlight-`),
        [`${prefix}highlight-blur-enabled`, 'blurEnabled'],
        [`${prefix}highlight-blur-radius`, 'blurRadius'],
        ...colorSourceEntries(`${prefix}highlight-`),
    ];
}

// The look of a highlight while its element is hovered or pressed.
function highlightStateEntries(prefix, state) {
    const key = field => highlightStateKey(prefix, state, field);
    return [
        [key('style-override'), 'assigned'],
        [key('custom-color-enabled'), 'hasBg'],
        [key('color'), 'bg'],
        [key('gradient-enabled'), 'hasGradient'],
        [key('gradient-color'), 'gradient'],
        [key('gradient-direction'), 'direction'],
        [key('transparency'), 'transparency'],
        [key('border-custom-color-enabled'), 'hasBorder'],
        [key('border-color'), 'border'],
        [key('border-transparency'), 'borderTransparency'],
        [key('border-width'), 'borderWidth'],
        [key('theme-border'), 'themeBorder'],
        [key('color-source'), 'bgSource'],
        [key('gradient-color-source'), 'gradientSource'],
        [key('border-color-source'), 'borderSource'],
    ];
}

function globalPopupEntries() {
    const scheme = name => {
        const key = suffix => `popup-${name}-${suffix}`;
        return [
            [key('style-enabled'), 'assigned'],
            [key('color'), 'bg'],
            [key('gradient-enabled'), 'hasGradient'],
            [key('gradient-color'), 'gradient'],
            [key('gradient-direction'), 'direction'],
            [key('transparency'), 'transparency'],
            [key('border-color'), 'border'],
            [key('border-transparency'), 'borderTransparency'],
            [key('text-color-enabled'), 'hasText'],
            [key('text-color'), 'text'],
            [key('theme-text-transparency'), 'themeTextTransparency'],
        ];
    };
    return [
        ...scheme('dark'),
        ...scheme('light'),
        ['popup-border-width', 'borderWidth'],
        ['popup-font', 'font'],
        ['popup-blur-enabled', 'blurEnabled'],
        ['popup-blur-mode', 'blurMode'],
        ['popup-blur-radius', 'blurRadius'],
    ];
}

// The transparency of a panel is resolved with its Dynamic Transparency, see
// panelTransparencyValues().
function panelEntries(prefix) {
    return [
        [`${prefix}custom-panel-color-enabled`, 'hasBg'],
        ...sibling(`${prefix}custom-panel-color`, 'bg'),
        ...sibling(`${prefix}custom-panel-gradient-enabled`, 'hasGradient'),
        ...sibling(`${prefix}custom-panel-gradient-color`, 'gradient'),
        ...sibling(`${prefix}custom-panel-gradient-direction`, 'direction'),
        ...both(`${prefix}panel-border-enabled`, `${prefix}panel-border-light-enabled`, 'hasBorder'),
        ...both(`${prefix}panel-border-color`, `${prefix}panel-border-light-color`, 'border'),
        ...both(`${prefix}panel-border-transparency`, `${prefix}panel-border-light-transparency`,
            'borderTransparency'),
        [`${prefix}panel-border-width`, 'borderWidth'],
        [`${prefix}panel-text-color-enabled`, 'hasText'],
        [`${prefix}panel-text-color`, 'text'],
        [`${prefix}panel-theme-text-transparency`, 'themeTextTransparency'],
        [`${prefix}panel-font`, 'font'],
        [`${prefix}native-blur-enabled`, 'blurEnabled'],
        [`${prefix}native-blur-mode`, 'blurMode'],
        [`${prefix}native-blur-radius`, 'blurRadius'],
    ];
}

function folderIconEntries() {
    const key = suffix => `app-folder-icon-${suffix}`;
    return [
        // The folder icon has no theme look: a colour left at Theme draws
        // nothing.
        ...sibling(key('background-color'), 'bg'),
        ...sibling(key('background-transparency'), 'own:transparency'),
        ...sibling(key('gradient-enabled'), 'hasGradient'),
        ...sibling(key('gradient-color'), 'gradient'),
        ...sibling(key('gradient-direction'), 'direction'),
        ...sibling(key('border-color'), 'border'),
        ...sibling(key('border-transparency'), 'borderTransparency'),
        [key('border-width'), 'own:borderWidth'],
    ];
}

function previewHighlightEntries(prefix) {
    const key = suffix => `${prefix}${suffix}`;
    return [
        ...sibling(key('custom-enabled'), 'assigned'),
        ...sibling(key('color'), 'bg'),
        ...sibling(key('gradient-enabled'), 'hasGradient'),
        ...sibling(key('gradient-color'), 'gradient'),
        ...sibling(key('gradient-direction'), 'direction'),
        ...sibling(key('transparency'), 'transparency'),
        ...sibling(key('border-custom-color-enabled'), 'hasBorder'),
        ...sibling(key('border-color'), 'border'),
        ...sibling(key('border-transparency'), 'borderTransparency'),
        [key('border-width'), 'borderWidth'],
        [key('blur-enabled'), 'blurEnabled'],
        [key('blur-radius'), 'blurRadius'],
        [key('blur-mode'), 'blurMode'],
        ...colorSourceEntries(prefix),
    ];
}

function appLabelEntries(prefix) {
    return [
        [`${prefix}group-apps-label-font-size`, 'none'],
        [`${prefix}group-apps-label-font-weight`, 'none'],
        ...textEntries(`${prefix}group-apps-label-`),
        [`${prefix}group-apps-label-text-align`, 'textAlign'],
    ];
}

export const ATTENTION_PLACE = 'attention';

// The mark of a window that asks for attention: the Attention style drawn on
// the icon, whose border also colors the spark. A mark with the background
// of the theme is the highlight of the icon, at the opacity of the style.
function attentionEntries() {
    return [
        ['window-attention-highlight-opacity', 'opacity'],
        ...elementPlaceEntries(ATTENTION_PLACE),
    ];
}

// The line of the Show Desktop button, drawn in the background color.
// The line beside the Show desktop button is the border of its style.
function showDesktopEntries() {
    return [
        ...sibling('show-desktop-button-custom-line-color-enabled', 'hasBorder'),
        ...sibling('show-desktop-button-custom-line-color', 'borderAlpha'),
    ];
}

// Where the colour of each indicator state comes from. The stored settings
// have one switch for both states (match-icon-color), so a style of one state
// also coloured the other (N42). Theme, or empty without a style, is the
// colour of the theme.
export const INDICATOR_SOURCE_KEYS = Object.freeze({
    running: 'unfocused-indicator-color-source',
    focused: 'focused-indicator-color-source',
});

// How opaque the Icon Dominant color of each indicator state is, in percent.
export const INDICATOR_OPACITY_KEYS = Object.freeze({
    running: 'unfocused-indicator-dominant-opacity',
    focused: 'focused-indicator-dominant-opacity',
});

// What a place shows while it uses no style of its own.
const PLACE_DEFAULT = Object.freeze({
    THEME: 'theme',
    POPUPS: 'popups',
    HIGHLIGHT: 'highlight',
    PANEL: 'panel',
    SYSTEM: 'system',
    STATE: 'state',
});

// A place with a fallback takes the style of that place while it uses none.
// The overrides of a place are stored settings its style wins over, as
// [key, field, condition]: the key takes the field while the condition field
// is true, and keeps its own value otherwise.
function place(id, title, entries,
    {inherits = PLACE_DEFAULT.THEME, fallback = null, overrides = [], locked = false} = {}) {
    if (CORNER_RADIUS_KEYS[id])
        entries = [...entries, [CORNER_RADIUS_KEYS[id], 'radius']];
    if (PADDING_KEYS[id])
        entries = [...entries, [PADDING_KEYS[id], id === 'taskbar' ? 'barPadding' : 'padding']];
    if (MARGIN_KEYS[id])
        entries = [...entries, [MARGIN_KEYS[id], 'margin']];
    if (ICON_SIZE_KEYS[id])
        entries = [...entries, [ICON_SIZE_KEYS[id], 'iconSize']];
    if (STYLE_EFFECT_KEYS[id])
        entries = [...entries, ...Object.entries(STYLE_EFFECT_KEYS[id]).map(([field, key]) => [key, field])];
    if (SURFACE_EFFECT_KEYS[id])
        entries = [...entries, [SURFACE_EFFECT_KEYS[id], 'highlightEffect']];
    entries = entries.flatMap(entry => {
        const [key, field] = entry;
        if (field === 'direction')
            return [entry, ...['angle', 'midpoint'].map(field => [gradientGeometryKey(key, field), field])];
        return field === 'blurRadius' ? [entry, [blurOpacityKey(key), BLUR_OPACITY_FIELD]] : [entry];
    });
    return Object.freeze({id, title, entries, inherits, fallback, overrides, locked});
}

const HIGHLIGHT_TITLES = {
    folderPopup: N_('Folder Popup Icon Highlight'),
    startButton: N_('Start Button Highlight'),
    clock: N_('Clock Highlight'),
    system: N_('System Menu Highlight'),
    tray: N_('Tray Icon Arrow Highlight'),
    folderMenu: N_('Folder Menu Highlight'),
};

const MENU_ITEM_TITLES = {
    systemButtons: N_('System Menu Buttons'),
    systemButtonsHighlight: N_('System Menu Button Highlight'),
    systemSliders: N_('System Menu Sliders'),
    systemSlidersHighlight: N_('System Menu Slider Fill'),
    clockWidgets: N_('Clock Menu Widgets'),
    clockWidgetsHighlight: N_('Clock Menu Widget Highlight'),
    clockNotifications: N_('Clock Menu Notifications'),
    clockNotificationsHighlight: N_('Clock Menu Notification Highlight'),
};

const POPUP_TITLES = {
    folderPopup: N_('Folder Popup'),
    clock: N_('Clock Menu'),
    system: N_('System Menu'),
    tray: N_('Tray Icon Menu'),
    overflow: N_('Application Overflow Popup'),
    folderMenu: N_('Folder Menu'),
    startMenu: N_('Start Menu'),
    preview: N_('Window Preview Box'),
    tooltip: N_('Tooltips'),
    gridAltTab: N_('Alt-Tab Switcher'),
};

function highlightPlaceId(scope) {
    return `${scope}Highlight`;
}

const HIGHLIGHT_STATE_SUFFIXES = Object.freeze({
    'hover': 'Hover',
    'pressed': 'Pressed',
    'focus-hover': 'FocusHover',
    'open': 'Open',
});

// The place of a state style of a highlight place (highlightStyleScopes.js:
// HIGHLIGHT_STATES).
export function highlightStatePlaceId(placeId, state) {
    return `${placeId}${HIGHLIGHT_STATE_SUFFIXES[state]}`;
}

// The states each highlight place shows, with the title of each state
// place. An application highlight is focused and hovered; a panel button
// highlight is shown while its menu is open.
const appStateTitles = (hover, pressed, focusHover) => ({'hover': hover, 'pressed': pressed,
    'focus-hover': focusHover});
const menuStateTitles = (hover, pressed, open) => ({'hover': hover, 'pressed': pressed, 'open': open});
const HIGHLIGHT_PLACE_STATES = Object.freeze({
    highlight: appStateTitles(N_('Application Icon Hover Highlight'), N_('Application Icon Pressed Highlight'),
        N_('Application icon focused hover highlight')),
    defaultPanelHighlight: appStateTitles(N_('GNOME top panel application hover highlight'),
        N_('GNOME top panel application pressed highlight'),
        N_('GNOME top panel application focused hover highlight')),
    folderPopupHighlight: appStateTitles(N_('Folder Popup Icon Hover Highlight'),
        N_('Folder Popup Icon Pressed Highlight'), N_('Folder popup icon focused hover highlight')),
    startButtonHighlight: menuStateTitles(N_('Start Button Hover Highlight'),
        N_('Start Button Pressed Highlight'), N_('Start button open highlight')),
    clockHighlight: menuStateTitles(N_('Clock Hover Highlight'), N_('Clock Pressed Highlight'),
        N_('Clock open highlight')),
    systemHighlight: menuStateTitles(N_('System Menu Hover Highlight'), N_('System Menu Pressed Highlight'),
        N_('System menu open highlight')),
    trayHighlight: menuStateTitles(N_('Tray Icon Arrow Hover Highlight'),
        N_('Tray Icon Arrow Pressed Highlight'), N_('Tray icon arrow open highlight')),
    folderMenuHighlight: menuStateTitles(N_('Folder Menu Hover Highlight'), N_('Folder Menu Pressed Highlight'),
        N_('Folder menu open highlight')),
});

// A highlight place with its state places.
export function highlightPlaceIds(placeId) {
    return [placeId, ...Object.keys(HIGHLIGHT_PLACE_STATES[placeId])
        .map(state => highlightStatePlaceId(placeId, state))];
}

export const APP_HIGHLIGHT_ELEMENT_PLACES = Object.freeze([
    'highlight', 'defaultPanelHighlight', 'folderPopupHighlight',
].flatMap(highlightPlaceIds));

function highlightEntries(id, entries) {
    if (!APP_HIGHLIGHT_ELEMENT_PLACES.includes(id))
        return entries;

    // The element keys keep the original color order for elementSurface.
    return [...entries, ...elementPlaceEntries(id).map(([key, field]) =>
        [key, `element:${field}`])];
}

// The state places of a highlight place whose keys start with the prefix.
// While they have no style the state is drawn from the style of the
// highlight.
function highlightStatePlaces(placeId, prefix) {
    return Object.entries(HIGHLIGHT_PLACE_STATES[placeId]).map(([state, title]) => {
        const id = highlightStatePlaceId(placeId, state);
        return place(id, title, highlightEntries(id, highlightStateEntries(prefix, state)),
            {inherits: PLACE_DEFAULT.STATE});
    });
}

export function popupPlaceId(scope) {
    return `${scope}Popup`;
}

export const STYLE_PLACES = Object.freeze([
    place('taskbar', N_('Taskbar'), panelEntries('')),
    place('taskbarTouched', N_('Taskbar while dynamic transparency is on'), panelEntries(TOUCHED_PREFIX),
        {inherits: PLACE_DEFAULT.PANEL, fallback: 'taskbar'}),
    place('dock', N_('Dock'), panelEntries('dock-')),
    place('dockTouched', N_('Dock while dynamic transparency is on'), panelEntries(`dock-${TOUCHED_PREFIX}`),
        {inherits: PLACE_DEFAULT.PANEL, fallback: 'dock'}),
    place('highlight', N_('Application Icon Highlight'),
        highlightEntries('highlight', iconHighlightEntries(''))),
    ...highlightStatePlaces('highlight', 'highlight-'),
    place('defaultPanelHighlight', N_('GNOME top panel application highlight'),
        highlightEntries('defaultPanelHighlight', iconHighlightEntries('default-panel-window-'))),
    ...highlightStatePlaces('defaultPanelHighlight', 'default-panel-window-highlight-'),
    place('appLabels', N_('Application Labels'), appLabelEntries('')),
    place('defaultPanelAppLabels', N_('GNOME top panel application labels'),
        appLabelEntries('default-panel-window-')),
    place(ATTENTION_PLACE, N_('Window Attention'), attentionEntries()),
    place('showDesktop', N_('Show Desktop Button'), showDesktopEntries()),
    place('folderIcon', N_('Folder Icon'), folderIconEntries()),
    // Holds the corners of the folder items; their Normal look is that of
    // folderItemRestIdle. A second layer drew it here too, below the first,
    // so half a transparency showed as a quarter (audit item N14).
    place('folderPopupIcon', N_('Folder Popup Icons'), []),
    place('previewHighlight', N_('Window Preview Highlight'), [...previewHighlightEntries('window-preview-highlight-'),
        ...cardHoverEntries('previewHighlight')]),
    place('gridAltTabHighlight', N_('Alt-Tab Switcher Highlight'), [...previewHighlightEntries('grid-alt-tab-highlight-'),
        [GRID_ALT_TAB_THEME_BORDER_KEY, 'themeBorder'], ...cardHoverEntries('gridAltTabHighlight')]),
    ...Object.entries(POPUP_STYLE_SCOPES).map(([scope, prefix]) =>
        place(popupPlaceId(scope), POPUP_TITLES[scope], [...popupScopeEntries(prefix),
            // A tooltip is its text; other popups hold labels of their own.
            ...TEXT_ALIGN_SCOPES.includes(scope) ? [[`${prefix}-text-align`, 'textAlign']] : []], {
            inherits: SYSTEM_POPUP_SCOPES.includes(scope) ? PLACE_DEFAULT.SYSTEM : PLACE_DEFAULT.POPUPS,
        })),
    ...Object.entries(HIGHLIGHT_STYLE_SCOPES).flatMap(([scope, prefix]) => [
        place(highlightPlaceId(scope), HIGHLIGHT_TITLES[scope],
            highlightEntries(highlightPlaceId(scope), highlightScopeEntries(prefix)),
            {inherits: PLACE_DEFAULT.HIGHLIGHT}),
        ...highlightStatePlaces(highlightPlaceId(scope), `${prefix}-`),
    ]),
    ...Object.entries(MENU_ITEM_STYLE_SCOPES).map(([placeId, prefix]) =>
        place(placeId, MENU_ITEM_TITLES[placeId], plainStyleEntries(prefix),
            {inherits: PLACE_DEFAULT.SYSTEM})),
    place('popups', N_('Other Menus and Popups'), globalPopupEntries()),
    ...ELEMENT_STATE_PLACES.map(([id, title]) => place(id, title, elementPlaceEntries(id))),
    // Running indicators keep their own settings, which the Windows XP and
    // macOS Dock themes write. Focused app inherits from Running
    // (styleInheritance.js), never the other way round: a style of Focused
    // app colours only the indicator of the focused application. The
    // indicator of a state without a style keeps the theme colour
    // (INDICATOR_THEME_COLOR), though both share the switch of the custom
    // colours.
    place('indicatorRunning', N_('Running indicators'),
        [[INDICATOR_SOURCE_KEYS.running, 'bgSource'], [INDICATOR_OPACITY_KEYS.running, 'dominantOpacity']],
        {overrides: indicatorOverrides('unfocused-indicator-color'), locked: true}),
    place('indicatorFocused', N_('Focused running indicators'),
        [[INDICATOR_SOURCE_KEYS.focused, 'bgSource'], [INDICATOR_OPACITY_KEYS.focused, 'dominantOpacity']],
        {overrides: indicatorOverrides('focused-indicator-color'), locked: true}),
    place('notificationBadges', N_('Notification badges'), [
        ['notification-badge-theme-text-transparency', 'themeTextTransparency'],
        [blurOpacityKey('notification-badge-blur-radius'), BLUR_OPACITY_FIELD],
    ], {overrides: badgeOverrides()}),
    // The progress bars draw only their options (styleOptionPages/appButtons.js).
    place('progressBars', N_('Progress bars'), []),
]);

export const STYLE_PLACE_IDS = Object.freeze(STYLE_PLACES.map(entry => entry.id));

export function stylePlace(id) {
    return STYLE_PLACES.find(entry => entry.id === id) ?? null;
}

// The indicator colour a state without a style stores: none, so the
// indicator draws the colour of the theme.
export const INDICATOR_THEME_COLOR = '';

// The indicator color of a state: Icon Dominant matches the color of each
// icon, any other source is a custom color.
function indicatorOverrides(colorKey) {
    return [
        ...sibling('custom-indicator-colors-enabled', 'customSource').map(entry => [...entry, 'hasBg']),
        ['match-icon-color', 'dominantSource', 'hasBg'],
        ...sibling(colorKey, 'bgAlpha').map(entry => [...entry, 'customSource']),
    ];
}

// The look of the notification badges. Their size and position stay
// settings.
function badgeOverrides() {
    const key = name => `notification-badge-${name}`;
    return [
        [key('color'), 'bg', 'hasBg'],
        [key('transparency'), 'transparency', 'hasBg'],
        [key('gradient-enabled'), 'hasGradient', 'hasBg'],
        [key('gradient-color'), 'gradient', 'hasGradient'],
        [key('gradient-angle'), 'angle', 'hasGradient'],
        [key('gradient-midpoint'), 'midpoint', 'hasGradient'],
        [key('blur-enabled'), 'blurEnabled', 'assigned'],
        [key('blur-radius'), 'blurRadius', 'blurEnabled'],
        [key('border-enabled'), 'hasBorder', 'assigned'],
        [key('border-color'), 'border', 'hasBorder'],
        [key('border-width'), 'borderWidth', 'hasBorder'],
        [key('border-transparency'), 'borderTransparency', 'hasBorder'],
        [key('text-color'), 'text', 'hasText'],
        [key('custom-font-enabled'), 'hasFontFace', 'hasFontFace'],
        [key('font'), 'fontFace', 'hasFontFace'],
        [key('custom-font-size-enabled'), 'hasFontSize', 'hasFontSize'],
        [key('font-size'), 'fontSize', 'hasFontSize'],
    ];
}

// The keys of the transparency of the taskbar and the Dock. They follow the
// style of the panel and, with Dynamic Transparency, the style for a window
// touching it.
export const PANEL_TRANSPARENCY_KEYS = Object.freeze({
    '': {
        place: 'taskbar',
        touched: 'taskbarTouched',
        enabled: 'transparency-enabled',
        level: 'transparency-level',
        dynamicLevel: 'transparency-dynamic-level',
        dynamic: 'transparency-on-unmaximized',
        opaqueThemes: ['windows-10-theme-enabled'],
        lockedOpaqueThemes: ['windows-xp-theme-enabled'],
    },
    'dock-': {
        place: 'dock',
        touched: 'dockTouched',
        enabled: 'dock-transparency-enabled',
        level: 'dock-transparency-level',
        dynamicLevel: 'dock-transparency-dynamic-level',
        dynamic: 'dock-transparency-on-unmaximized',
        opaqueThemes: [],
        lockedOpaqueThemes: [],
    },
});

// The accent color of GNOME, for a drawn color that is no field of a style
// (the attention spark).
export const ACCENT_COLOR_KEY = 'style-accent-color';

// The colors GNOME names as accent colors.
const ACCENT_COLORS = Object.freeze({
    blue: 'rgb(53,132,228)',
    teal: 'rgb(33,144,164)',
    green: 'rgb(58,148,74)',
    yellow: 'rgb(200,136,0)',
    orange: 'rgb(237,91,0)',
    red: 'rgb(230,45,66)',
    pink: 'rgb(213,97,153)',
    purple: 'rgb(145,65,172)',
    slate: 'rgb(111,131,153)',
});

export function accentColor(name) {
    return ACCENT_COLORS[name] ?? ACCENT_COLORS.blue;
}

// The color None gives a text: transparent, and told apart from a
// transparent color of the user, as the shadow of the text still draws
// (styleEffectPaint.js).
export const NO_TEXT_COLOR = 'rgba(1,1,1,0)';

// Whether a parsed color ([red, green, blue, alpha]) is that of a text of
// None.
export function isNoTextColor(color) {
    return color?.join() === '1,1,1,0';
}

export const NO_COLOR = 'rgba(0,0,0,0)';

// The color of a part of a style ({source, color, colorTransparency}) as its
// keys hold it. A custom color has its own alpha. The color of an icon is
// not known to a setting: its key holds the color of the style, for a place
// that cannot take the icon's, with the alpha the icon's is drawn with.
function partColor({source, color, colorTransparency = 0}, accent) {
    switch (source) {
    case 'none':
        return NO_COLOR;
    case 'accent':
        return colorTransparency ? withDrawnTransparency(accent, colorTransparency) : accent;
    case 'dominant':
        return fadedColor(color, 1 - colorTransparency / 100);
    default:
        return color;
    }
}

// A style of before folders drew the Open state is only on the highlight of the
// Start button (styles.js:keepOpenLook), which drew the stored color of a
// border of Icon Dominant with its alpha.
function keepsBorderColor({startOnly, border}) {
    return startOnly && border.source === 'dominant';
}

// The channels of a color with an alpha in place of its own.
function fadedColor(text, alpha) {
    const color = parseColor(text);
    if (!color)
        return text;
    return alpha === 1 ? `rgb(${color[0]},${color[1]},${color[2]})`
        : `rgba(${color[0]},${color[1]},${color[2]},${Math.round(alpha * 1000) / 1000})`;
}

// The two ends of the background of a style, each {source, color}. A blur
// under a background of None alone still draws (highlightBlur.js), so its
// source stays. The renderers mix the plain channels of the ends, so an end of
// None holds the color of the other one, fully transparent: the gradient fades
// into nothing instead of into black.
function backgroundEnds({source, color, colorTransparency, gradient}, accent) {
    const end = part => ({source: part.source, color: partColor(part, accent)});
    const start = end({source, color, colorTransparency});
    const stop = end(gradient);
    if (!gradient.enabled || (source === 'none') === (gradient.source === 'none'))
        return [start, stop];
    const vanish = other => ({source: other.source, color: fadedColor(other.color, 0)});
    return source === 'none' ? [vanish(stop), stop] : [start, vanish(start)];
}

// What the Transparency of a style leaves of its background, as the surface
// effect takes it (highlightEffects/index.js:WHOLE_EFFECT): over, and the
// alphas of the color it is drawn under. Transparency fades the whole
// background as one piece (layerFade.js). A Background left to the theme or
// switched off (NO_FILL) fades nothing.
function backgroundOpacity(style, accent) {
    const {background} = style;
    if (background.source === 'theme' || !background.transparency || style[NO_FILL] ||
        unstyledFields(style).has('background'))
        return WHOLE_EFFECT;
    const over = 1 - background.transparency / 100;
    const [start, end] = backgroundEnds(background, accent).map(({color}) => parseColor(color)?.[3] ?? 1);
    const {enabled, angle, midpoint} = background.gradient;
    return enabled && start !== end ? {over, alphas: [start, end], angle, midpoint} : {over, alphas: [start, start]};
}

// How much of the blur of a style shows, below its surface effect and its
// color. A blur has one strength, so a gradient counts with its mean alpha.
function blurOpacity(style, accent) {
    const {over, alphas: [start, end]} = backgroundOpacity(style, accent);
    return fadedLayerOpacity(over, 1 - (1 - (start + end) / 2) * (1 - effectCoverage(style.highlightEffect)));
}

// A color with a transparency on top of its alpha, given as an alpha that
// draws as the two did. The theme engine and the keys hold 8 bits of alpha,
// some rounded and some cut, so the alpha is the smallest of three decimals
// that reads back as the drawn one either way. The theme engine rounds, a half
// (at 10, 30, 50, 70 and 90 percent) down below 128 and up from there.
export function withDrawnTransparency(text, transparency) {
    const color = parseColor(text);
    if (!color)
        return text;
    const stored = Math.trunc(Math.min(color[3], 1) * 255 + 1e-6) / 255;
    const exact = Number((stored * (1 - transparency / 100)).toFixed(3)) * 255;
    const drawn = exact < 127 ? Math.ceil(exact - 0.5) : Math.round(exact);
    return `rgba(${color[0]},${color[1]},${color[2]},${Math.ceil(drawn / 255 * 1000 - 1e-6) / 1000})`;
}

export function withTransparency(text, transparency) {
    const color = parseColor(text);
    if (!color)
        return text;

    const alpha = Math.round(color[3] * (1 - transparency / 100) * 1000) / 1000;
    return `rgba(${color[0]},${color[1]},${color[2]},${alpha})`;
}

const FONT_WEIGHT_NAMES = Object.freeze({
    100: 'Thin',
    200: 'Ultra-Light',
    300: 'Light',
    400: 'Regular',
    500: 'Medium',
    600: 'Semi-Bold',
    700: 'Bold',
    800: 'Ultra-Bold',
    900: 'Heavy',
});

// A Pango font description, as the font keys hold it.
function fontDescription(font) {
    const parts = [];
    if (font.family)
        parts.push(font.family);
    if (font.italic)
        parts.push('Italic');
    if (font.weight)
        parts.push(FONT_WEIGHT_NAMES[font.weight]);
    if (font.size)
        parts.push(`${font.size}`);
    return parts.join(' ');
}

// Whether a place draws its gradient from a direction key, which the theme
// engine runs only from the top or the left.
export function placeHasDirection(place) {
    return place.entries.some(([, field]) => field === 'direction');
}

// Places whose Background off keeps the theme surface: content whose
// background is the element itself (indicators, badges, folder tiles,
// the system menu sliders and the Shell menu widgets), and
// titles and window miniatures, which draw no theme background, so a style
// there would only lose the text and shadow they take from their card
// (windowThumbnailStyle.js:syncTitleStyle).
const THEME_SURFACE_PLACES = /Title(?:Hover|Pressed|Attention)?$|^(preview|altTab)Miniature|^indicator|^notificationBadges$|^folderIcon$|^(systemButtons|systemSliders|clockWidgets|clockNotifications)$/;

// Marks a drawn style that keeps the theme's Background but draws a look of
// its own (drawnPlaceStyle).
const OWN_LOOK = Symbol('own look');
// Marks a drawn style whose Background is switched off: it draws no fill, and
// its surface effect and blur stay whole.
const NO_FILL = Symbol('no fill');

// The style a place draws. In a state the user styled, Background off draws
// no background rather than the theme's, so the theme look shows only in a
// state without a style: bars, popups, buttons, items and cards alike turn
// transparent, with no blur behind them. Border off already draws
// none. A style that holds only options (an animation, a spark) leaves the
// look untouched, and so does a Background the state inherits from states
// without a style (styleInheritance.js:effectiveStyle): the element keeps
// the theme look of the state it is in, as with no style at all.
export function drawnPlaceStyle(placeId, style) {
    if (!style || style.background.source !== 'theme' || THEME_SURFACE_PLACES.test(placeId))
        return style;
    // A bar or popup draws its surface effect under its whole background:
    // with Background off it draws none over the effect, which then shows
    // (fix list F26 of 2026-12-24; the theme bar was opaque over it).
    if (isOptionsOnlyStyle(style) && !(style.highlightEffect && SURFACE_PLACES.includes(placeId)))
        return style;
    const unstyled = unstyledFields(style);
    if (unstyled.has('background')) {
        // A Border switched off over it still draws none, which takes the
        // style's own look.
        return !unstyled.has('border') && style.border.source === 'theme' ? {...style, [OWN_LOOK]: true} : style;
    }
    return {
        ...style,
        [NO_FILL]: true,
        background: {...style.background, source: 'custom', color: 'rgb(0,0,0)', transparency: 100,
            gradient: {...style.background.gradient, enabled: false}},
    };
}

// The value of a field of a style, or the default when the style leaves it
// to the place. A missing style draws every key at its default. A place with
// a direction key gets the nearest of its two directions, with the colors
// swapped for a gradient that runs from the bottom or the right.
// A style that only gives its place corners, padding, margins, an icon size,
// shadows, a surface effect or options leaves the place its look otherwise, as if it
// had no style.
export function isShapeOnlyStyle(style) {
    const {background, border, text, blur, font, radius, padding, margin, options, textHalign, textValign} = style;
    if ((radius === null || radius === undefined) && !padding && !margin &&
        !EFFECT_FIELDS.some(field => style[field]) && !Object.keys(options ?? {}).length &&
        !style.highlightEffect && (style.iconSize ?? DEFAULT_ICON_SIZE) === DEFAULT_ICON_SIZE)
        return false;

    if (style[OWN_LOOK])
        return false;

    return background.source === 'theme' && !background.transparency &&
        border.source === 'theme' &&
        text.source === 'theme' && !text.transparency &&
        !blur?.enabled &&
        !font?.family && !font?.size && !font?.weight && !font?.italic &&
        !textHalign && !textValign;
}

// A style that leaves the look of its place untouched: only options, a
// surface effect or an icon size.
export function isOptionsOnlyStyle(style) {
    return (style.radius === null || style.radius === undefined) && !style.padding && !style.margin &&
        !EFFECT_FIELDS.some(field => style[field]) && isShapeOnlyStyle(style);
}

// What an own: field takes while its colour is left at Theme, where the
// place has no theme look to fall back to.
const NOTHING_DRAWN = Object.freeze({transparency: 100, borderWidth: 0});

// The style field each key field draws: a key of a field the state inherits
// from states without a style takes its default, as without a style.
const FIELD_OWNERS = Object.freeze(Object.fromEntries([
    ['background', ['hasBg', 'customSource', 'dominantSource', 'bgSource', 'gradientSource', 'angle', 'midpoint',
        'bg', 'bgAlpha', 'hasGradient', 'gradient', 'direction', 'transparency', 'opacity', 'dominantOpacity']],
    ['border', ['hasBorder', 'hasBorderColor', 'borderSource', 'border', 'borderTransparency', 'borderAlpha',
        'borderWidth']],
    ['text', ['hasText', 'textSource', 'themeTextTransparency', 'text']],
    ['blur', ['blurEnabled', 'blurRadius', 'blurMode', BLUR_OPACITY_FIELD]],
    ['iconSize', ['iconSize']],
].flatMap(([owner, fields]) => fields.map(field => [field, owner]))));

export function styleFieldValue(style, field, fallback, {accent = ACCENT_COLORS.blue, axis = false} = {}) {
    if (field.startsWith('element:'))
        return styleFieldValue(style, field.slice('element:'.length), fallback, {accent});

    if (field.startsWith('own:')) {
        const name = field.slice('own:'.length);
        const color = name.startsWith('border') ? style?.border : style?.background;
        return color?.source === 'theme' ? NOTHING_DRAWN[name]
            : styleFieldValue(style, name, fallback, {accent, axis});
    }

    if (!style || field === 'none' || unstyledFields(style).has(FIELD_OWNERS[field]))
        return fallback;

    const {background, border, text} = style;
    const hasBackground = background.source !== 'theme';
    const hasBorder = border.source !== 'theme' && border.width > 0;
    const hasText = text.source !== 'theme';
    const gradientOn = hasBackground && background.gradient.enabled;
    const swapped = axis && gradientOn && gradientAxis(background.gradient.angle).reversed;
    const ends = backgroundEnds(background, accent);
    if (swapped)
        ends.reverse();
    switch (field) {
    case 'assigned':
        return !isShapeOnlyStyle(style) && !isUntouchedStyle(style);
    case 'hasBg':
        return hasBackground;
    case 'customSource':
        return hasBackground && background.source !== 'dominant';
    case 'dominantSource':
        return hasBackground && background.source === 'dominant';
    case 'bgSource':
        return ends[0].source;
    case 'gradientSource':
        return ends[1].source;
    case 'angle':
        return background.gradient.angle;
    case 'midpoint':
        return background.gradient.midpoint;
    case 'bg':
        return hasBackground ? ends[0].color : fallback;
    case 'bgAlpha':
        return hasBackground
            ? withTransparency(partColor(background, accent), background.transparency)
            : fallback;
    case 'dominantOpacity':
        return Math.round((100 - (background.colorTransparency ?? 0)) * (1 - background.transparency / 100));
    case 'hasGradient':
        return gradientOn;
    case 'gradient':
        return gradientOn ? ends[1].color : fallback;
    case 'direction':
        return gradientOn ? gradientAxis(background.gradient.angle).direction : fallback;
    case 'transparency':
        return background.transparency;
    case 'opacity':
        return 100 - background.transparency;
    case 'hasBorder':
        return hasBorder;
    case 'hasBorderColor':
        return border.source !== 'theme';
    case 'themeBorder':
        return unstyledFields(style).has('border');
    case 'borderSource':
        return border.source === 'none' || keepsBorderColor(style) ? 'custom' : border.source;
    case 'border':
        return !hasBorder ? fallback : keepsBorderColor(style) ? border.color : partColor(border, accent);
    case 'borderTransparency':
        return hasBorder ? border.transparency : fallback;
    case 'borderAlpha':
        return hasBorder
            ? withTransparency(partColor(border, accent), border.transparency)
            : fallback;
    case 'borderWidth':
        return border.source === 'theme' ? fallback : border.width;
    case 'hasText':
        return hasText;
    case 'textSource':
        return text.source === 'none' ? 'custom' : text.source;
    case 'themeTextTransparency':
        return hasText ? 0 : text.transparency;
    case 'text':
        if (!hasText)
            return fallback;
        if (text.source === 'none')
            return NO_TEXT_COLOR;
        return withTransparency(partColor(text, accent), text.transparency);
    case 'font':
        return fontDescription(style.font) || fallback;
    case 'textAlign':
        return textAlignText(style.textHalign, style.textValign) || fallback;
    case 'hasFontFace':
        return Boolean(style.font.family || style.font.weight || style.font.italic);
    case 'fontFace':
        return fontDescription({...style.font, size: null}) || fallback;
    case 'hasFontSize':
        return Boolean(style.font.size);
    case 'fontSize':
        return style.font.size ?? fallback;
    case 'blurEnabled':
        return style.blur.enabled;
    case 'blurRadius':
        return style.blur.radius;
    case 'blurMode':
        return style.blur.mode;
    case BLUR_OPACITY_FIELD:
        return Math.round(blurOpacity(style, accent) * 100);
    case 'radius':
        return style.radius ?? fallback;
    case 'barPadding':
        return style.padding ? paddingText(style.padding) : '0 0 0 0';
    case 'padding':
        return style.padding ? paddingText(style.padding) : fallback;
    case 'margin':
        return style.margin ? paddingText(style.margin) : fallback;
    case 'iconSize':
        return style.iconSize ?? fallback;
    case 'shadow':
    case 'glow':
    case 'iconShadow':
    case 'textShadow':
        return style[field] ? effectText(style[field], accent) : fallback;
    case 'highlightEffect':
        return highlightEffectText(style.highlightEffect, backgroundOpacity(style, accent));
    default:
        return fallback;
    }
}

// The transparency keys of a panel: with Dynamic Transparency the style of
// the panel is the look without a touching window, and the style for a
// touching window, or the panel style while it has none, the look with one.
// The Windows 10 theme keeps a taskbar without a style opaque, and the
// Windows XP theme keeps it opaque with any style.
// A touching style whose Background comes from no style keeps the bar's
// transparency, touched or not.
export function panelTransparencyValues(keys, drawnPanelStyle, touchedStyle, dynamic, defaults, opaque,
    lockedOpaque = false) {
    // Options, corners and shadows are no look: a Normal style of only
    // those keeps the theme's level, as without a style (fix list F46).
    const panelStyle = drawnPanelStyle?.background.source === 'theme' && isShapeOnlyStyle(drawnPanelStyle)
        ? null : drawnPanelStyle;
    const level = panelStyle?.background.transparency ?? defaults.level;
    const keepsLevel = unstyledFields(touchedStyle).has('background');
    const touchedLevel = keepsLevel ? level : touchedStyle?.background.transparency ?? level;
    // A Normal without a style keeps the look of the theme while a window
    // touching state has one (fix list F45): the bar's default level, or
    // none where the theme or the default draws it opaque. The default
    // untouched level of dynamic transparency is fully transparent.
    const normalLevel = panelStyle ? level : !opaque && defaults.enabled ? defaults.level : 0;
    return {
        [keys.enabled]: !lockedOpaque &&
            (panelStyle || (touchedStyle && !keepsLevel) ? true : !opaque && defaults.enabled),
        [keys.level]: dynamic ? touchedLevel : level,
        [keys.dynamicLevel]: dynamic ? normalLevel : defaults.dynamicLevel,
    };
}
