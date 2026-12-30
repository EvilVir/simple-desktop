// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The designs of the built-in sets but the measured Original ones: Dark
// Acrylic, the user's own look value by value, and Light Acrylic, the same
// shapes in the colours of a light ground. tools/generate-builtin-sets.js
// writes them to src/shared/builtinStyleSets.js. What the user decided is in
// .agents/knowledge/design.md.
//
// Styles are named "<group>-<part>-<state>" (src/shared/styleGroupData.js). A
// state inherits every field it does not name; a Normal state leaves it to the
// theme. Transparency is in percent; that of a background is the transparency
// of its colour alone, which the generator puts into the colour where an effect
// or a blur draws below it (styles.js:takeWholeBackgrounds); a style listed
// in keepBackgrounds holds its background as it is stored.

const rgb = color => `rgb(${color.join(',')})`;
// The system accent colour.
const ACCENT = 'accent';
const paint = color => color === ACCENT ? {source: ACCENT} : {source: 'custom', color: rgb(color)};

// Background: colour, transparency, optional gradient [end colour, midpoint],
// always from the top down.
const bg = (color, transparency = 0, gradient = null) => ({...paint(color), transparency,
    ...gradient ? {gradient: {enabled: true, ...paint(gradient[0]), angle: 180, midpoint: gradient[1] ?? 50}} : {}});
const line = (color, transparency = 0, width = 1) => ({...paint(color), transparency, width});
const ink = color => ({source: 'custom', color: rgb(color), transparency: 0});
// A shadow, glow, icon or text shadow: a solid outline of size pixels, then
// spread pixels of fade. A glow is the same on all sides.
const shade = (color, transparency, spread, {size = 0, offset = 0, angle = 180} = {}) =>
    ({...color === ACCENT ? {source: ACCENT} : {color: rgb(color)}, transparency, size, spread, offset, angle});
const acrylic = (blurStrength, saturation, grain = 0) => ({id: 'acrylic', options: {blurStrength, saturation, grain}});
const pad = (vertical, horizontal = vertical) =>
    ({top: vertical, right: horizontal, bottom: vertical, left: horizontal});
const bold = {family: 'Sans', weight: 700};

const WHITE = [255, 255, 255], BLACK = [0, 0, 0];
// The main colour of the icon, or color where it has none.
const iconColor = (color, transparency = 0) => ({source: 'dominant', color: rgb(color), transparency});
const semibold = {weight: 600};
// All Acrylic keeps the full color of what is behind (user decision 2026-12-30).
const GLASS = acrylic(60, 100);
// The one shadow of both sets, wherever a style draws one: on a surface, an
// icon or a text (user decision 2026-12-29).
const SHADOW = shade(BLACK, 75, 4);

// What every set does besides its look, the behaviour of the user's set the
// Acrylic sets were made of.
const BEHAVIOUR = {
    'animate-appicon-hover-animation-travel': "{'simple': 0.3, 'ripple': 0.4, 'magnify': 0.4}",
    'animate-appicon-hover-animation-type': "'magnify'",
    'animate-appicon-hover-animation-zoom': "{'simple': 1.0, 'ripple': 1.25, 'magnify': 2.25}",
    'app-folder-hover-action': "'open-popup'",
    'app-folder-hover-duration': '200',
    'app-folder-left-click-action': "'window-action'",
    'app-folder-middle-click-action': "'kill-processes'",
    'app-folder-popup-animation': "'fade'",
    'app-folder-popup-appicon-hover-animation-duration': "{'simple': 140, 'ripple': 130, 'magnify': 163}",
    'app-folder-popup-appicon-hover-animation-travel': "{'simple': 0.5, 'ripple': 0.4, 'magnify': 0.4}",
    'app-folder-popup-appicon-hover-animation-type': "'magnify'",
    'app-folder-popup-appicon-hover-animation-zoom': "{'simple': 2.0, 'ripple': 1.25, 'magnify': 2.25}",
    'app-grid-close-on-empty-click': 'true',
    'app-grid-horizontal-scroll': 'true',
    'app-grid-pinned-apps-mode': "'folders'",
    'app-menu-app-details-enabled': 'false',
    'app-menu-kill-process-enabled': 'true',
    'app-menu-window-management-enabled': 'true',
    'application-click-action': "'toggle-windows'",
    'application-click-animation': "'jump'",
    'clear-notifications-on-focus': 'true',
    'clock-style': "'gnome'",
    'grid-alt-tab-isolate-monitors': 'true',
    'grid-alt-tab-isolate-workspaces': 'true',
    'grid-alt-tab-show-on-primary-monitor': 'true',
    'hide-activities-secondary-monitors': 'true',
    'hide-center-box-secondary-monitors': 'true',
    'hide-clock-secondary-monitors': 'true',
    'hide-focused-app-secondary-monitors': 'true',
    'hide-folder-menu-secondary-monitors': 'true',
    'hide-left-box-secondary-monitors': 'true',
    'hide-pinned-secondary-monitors': 'true',
    'hide-right-box-secondary-monitors': 'true',
    'hide-start-button-secondary-monitors': 'true',
    'hide-system-menu-secondary-monitors': 'true',
    'highlight-transition-duration': '250',
    'icon-edge-padding': '8',
    'isolate-monitors': 'true',
    'isolate-workspaces': 'true',
    'middle-click-action': "'kill-process'",
    'panel-button-padding': '8',
    'panel-item-order': "['left-box', 'center-box', 'folder-menu', 'start-button', 'activities', 'focused-app', " +
        "'applications', 'tray-overflow', 'right-box', 'system-menu', 'clock', 'show-desktop']",
    'panel-show-in-app-grid': 'false',
    'panel-show-in-overview': 'false',
    'peek-mode-opacity': '0',
    'scroll-icon-action': "'cycle-windows'",
    'shift-middle-click-action': "'kill-process'",
    'show-desktop-peek': 'true',
    'show-desktop-peek-delay': '250',
    'show-pinned-app-separator': 'true',
    'super-e-file-manager-enabled': 'false',
    'taskbar-full-width-side-padding': '8',
    'tray-overflow-menu-padding': '14',
    'window-attention-action': "'mark'",
    'window-attention-animate-highlight': 'false',
    'window-attention-animation-distance': '24',
    'window-attention-animation-zoom': '150',
    'window-preview-media-controls-enabled': 'true',
    'windows-start-menu-enabled': 'false',
};
// ------------------------------------------------------------ Both sets
// Everything that is no colour: sizes, corners, spacing, effects, options.
// A look names the colours, and what else a state needs to read on its
// ground.

function acrylicStyles(look) {
    const {theme, text, state, popup} = look;
    const cardTitle = {font: semibold, textHalign: 'left'};
    return {
        'taskbar-bar-normal': {highlightEffect: GLASS, ...look.bar, shadow: SHADOW, radius: 12, padding: {top: 4, right: 0, bottom: 4, left: 16},
            margin: pad(1), options: {'panel-height': 45, 'panel-height-follow-icon-size': true,
                'panel-theme-follow-system': false, 'panel-theme': theme, 'locations-spacing': -1, 'panel-group-spacing': -1}},
        'dock-bar-normal': {...look.dock, shadow: SHADOW, highlightEffect: GLASS,
            options: {'dock-panel-theme-follow-system': false, 'dock-panel-theme': theme}},
        'appButtons-buttons-normal': {text, padding: pad(6), iconShadow: SHADOW, options: {'icon-size': 32,
            'dock-min-icon-size': 30, 'normalize-icon-sizes': true, 'icon-spacing': 8, 'app-alignment': 'center',
            'show-start-button-separator': true}},
        'appButtons-buttons-running': look.running,
        'appButtons-buttons-hover': {...state.hover, ...look.hoverBlur, shadow: SHADOW, highlightEffect: look.appGlass ?? GLASS},
        'appButtons-buttons-pressed': {background: state.pressed},
        'appButtons-buttons-active': {...state.focus, ...look.appFocus, shadow: SHADOW, highlightEffect: look.appGlass ?? GLASS},
        'appButtons-buttons-attention': {...look.attention, ...look.appAttention, options: {'app-attention-animation': 'hop', 'window-attention-spark-enabled': true,
            'window-attention-spark-trail': 100, 'window-attention-spark-color-source': 'dominant',
            'window-attention-spark-color': rgb(look.iconless), 'window-attention-border-width': 2}},
        // Only the member icons, no tile.
        'appButtons-folderIcons-normal': {options: {'app-folder-icon-padding': 0, 'app-folder-icon-reorder': true,
            'app-folder-icon-style': 'fan', 'app-folder-icon-cutout': true, 'app-folder-icon-cutout-width': 1}},
        'appButtons-indicators-running': {background: look.indicator.running, options: {'running-indicator-style': 'dots',
            'running-indicator-size': 5, 'running-indicator-offset': 2}},
        'appButtons-indicators-active': {background: look.indicator.focused},
        'appButtons-badges-normal': {background: bg([224, 27, 36], 0, [[122, 0, 16]]), text: ink(WHITE), font: bold, border: RIM, shadow: SHADOW,
            options: {'notification-badge-size': 150, 'notification-badge-offset-x': 6, 'notification-badge-offset-y': -10}},
        'appButtons-progress-normal': {options: {'show-progress-bars': true, ...look.progress}},
        'otherButtons-buttons-normal': {...look.themeText, options: {'quick-settings-icon-spacing': -1}},
        'otherButtons-buttons-hover': {...look.other.hover, shadow: SHADOW, glow: null, highlightEffect: GLASS},
        'otherButtons-buttons-pressed': look.other.pressed,
        'otherButtons-buttons-active': look.other.open,
        ...look.showDesktop,
        'appPopups-popups-normal': {...popup, ...look.folderPopup, text, textShadow: look.textShadow, options: {'app-folder-popup-columns': 3,
            'app-folder-popup-show-app-names': false, 'app-folder-popup-show-folder-name': false,
            'app-folder-popup-normalize-icon-sizes': true, 'app-folder-popup-gap': -14}},
        'appPopups-items-normal': {text, iconShadow: SHADOW},
        'appPopups-items-hover': {...state.hover, shadow: SHADOW, glow: null, highlightEffect: GLASS},
        'appPopups-items-active': {...state.focus, ...look.folderFocus, shadow: SHADOW, glow: null, highlightEffect: GLASS},
        'appPopups-items-attention': {background: iconColor(look.tint, 75), border: look.rim, ...look.attention, highlightEffect: GLASS,
            options: {'folder-item-attention-spark-color': rgb(look.iconless), 'folder-item-attention-spark-color-source': 'dominant',
                'folder-item-attention-spark-enabled': true, 'folder-item-attention-spark-path': 'button'}},
        'trayPopups-popups-normal': {...popup, text, textShadow: look.textShadow, padding: pad(8), options: {'tray-overflow-menu-icon-size': look.trayIconSize,
            'tray-overflow-menu-normalize-icon-sizes': true, 'tray-overflow-menu-spacing': 12,
            'tray-overflow-menu-spacing-vertical': -1}},
        'trayPopups-trayItems-normal': {text, padding: pad(6), iconShadow: look.trayShadow},
        'trayPopups-trayItems-hover': {...look.menuHover, shadow: look.trayShadow, glow: null},
        'trayPopups-trayItems-active': look.trayFocus,
        'windowPopups-popups-normal': {...popup, text, padding: pad(8), options: {'window-preview-enhanced-style': true,
            'window-preview-offset-enabled': true, 'window-preview-offset': -16, 'window-preview-spacing': 32}},
        'windowPopups-titles-normal': {text, ...cardTitle, padding: {top: 0, right: 12, bottom: 0, left: 8}},
        'windowPopups-icons-normal': {options: {'window-preview-icon-visible': true}},
        'windowPopups-miniatures-normal': {padding: {...pad(0), top: 4}, options: {'window-preview-miniature-max-height': 400,
            'window-preview-miniature-max-width': 400}},
        'windowPopups-cards-normal': {padding: pad(4)},
        'windowPopups-cards-hover': {...look.cardHover, radius: 8, shadow: null, glow: null, highlightEffect: GLASS},
        'windowPopups-cards-pressed': look.cardPressed,
        'windowPopups-cards-attention': {border: look.rim, ...look.attention, highlightEffect: GLASS},
        'windowPopups-closeButtons-normal': {...look.closeButton, options: {'window-preview-close-button-offset-x': -6}},
        ...look.closeButtonHover ? {'windowPopups-closeButtons-hover': look.closeButtonHover} : {},
        // The corners of the grid are the theme's.
        'altTab-popups-normal': {...popup, radius: null, text, font: semibold, padding: pad(8)},
        'altTab-titles-normal': cardTitle,
        'altTab-miniatures-normal': {border: look.rim, radius: 12, padding: {...pad(0), top: 4}},
        'altTab-cards-normal': {text, textHalign: 'left', textValign: 'center', padding: pad(12)},
        'altTab-cards-hover': {...look.selected, shadow: SHADOW, glow: null, highlightEffect: GLASS},
        'altTab-cards-pressed': look.cardPressed,
        'altTab-closeButtons-normal': {...look.closeButton, options: {'grid-alt-tab-close-button-offset-x': -6,
            'grid-alt-tab-close-button-offset-y': 3, 'grid-alt-tab-close-button-visible': true}},
        ...look.closeButtonHover ? {'altTab-closeButtons-hover': look.closeButtonHover} : {},
        'tooltips-tooltips-normal': {...popup, background: look.tooltip, text, font: semibold},
        'startMenu-popups-normal': {background: look.startMenu, border: look.rim, shadow: SHADOW, highlightEffect: GLASS,
            radius: null, ...look.themeText},
        'startMenu-apps-normal': {radius: 8, ...look.themeText},
        'startMenu-apps-hover': {...look.menuHover, shadow: SHADOW},
        'startMenu-apps-pressed': {background: look.menuPressed},
        'startMenu-apps-attention': {background: bg(ACCENT, 75)},
        'startMenu-buttons-normal': {radius: 8, ...look.themeText},
        'startMenu-buttons-hover': {...look.menuHover, shadow: SHADOW},
        'startMenu-buttons-pressed': {background: look.menuPressed},
    };
}

// ---------------------------------------------------------- Dark Acrylic
// The look of the user on 2026-12-30, copied 1:1 but for the shadows and the
// luminosity, with every border the same white hairline, as they asked, but
// that of an app button asking for attention: change a value only when the
// user does. Smoked glass; the focused app is tinted
// with the colour of its icon.

const RIM = line(WHITE, 80);
// Values of a gradient, background or border that is off stay as the user's
// set holds them, or that set would count as changed.
const smoke = (transparency, enabled = false) => ({...bg(BLACK, transparency),
    gradient: {enabled, source: 'custom', color: rgb(BLACK), angle: 180, midpoint: 5}});
// The bar and the app buttons blur more than the rest.
const APP_GLASS = acrylic(100, 100);
const iconTint = {source: 'dominant', color: rgb(WHITE), colorTransparency: 83, transparency: 0};
const inset = {shadow: null, glow: shade(BLACK, 25, 9, {size: 1})};
const darkAcrylic = acrylicStyles({
    theme: 'dark', text: ink(WHITE), themeText: {}, iconless: WHITE, tint: BLACK, rim: RIM,
    textShadow: SHADOW, trayShadow: null,
    bar: {background: {...smoke(20), gradient: {...smoke(20).gradient, color: 'rgba(0,0,0,0.651)'}}, border: RIM,
        highlightEffect: APP_GLASS},
    appGlass: APP_GLASS, trayIconSize: 18,
    dock: {background: bg([66, 74, 90], 25, [BLACK, 5]), border: RIM,
        glow: shade(WHITE, 86, 1, {size: 1})},
    state: {
        hover: {background: bg(BLACK, 60), border: RIM},
        pressed: bg(BLACK, 60),
        focus: {background: iconColor(WHITE, 75), border: RIM},
    },
    hoverBlur: {blur: {enabled: false, radius: 30, mode: 'dynamic'}},
    running: {background: {source: 'theme', color: rgb(WHITE)}, border: {...RIM, source: 'theme'}},
    folderFocus: {},
    // White text on the tint of a white icon reaches 4.5:1 over a bright
    // wallpaper only with this little of it (the user's wish, 2026-12-29).
    appFocus: {background: iconColor(WHITE, 83)},
    appAttention: {background: iconTint, border: {...iconTint, colorTransparency: 40, width: 1}, highlightEffect: APP_GLASS},
    trayFocus: {background: iconColor(WHITE, 90)},
    indicator: {running: iconColor(WHITE), focused: iconColor(WHITE)},
    progress: {'progress-bar-fill-border-color': '', 'progress-bar-track-color': '', 'progress-bar-corner-radius': -1},
    other: {
        hover: {background: bg(BLACK, 77), border: RIM},
        pressed: {background: bg(BLACK, 55), border: RIM},
        open: {background: bg(WHITE, 90), border: RIM},
    },
    // A strip of one pixel that shows nothing in any state.
    showDesktop: {'otherButtons-showDesktop-normal': {background: bg(BLACK, 100),
        border: {...line(BLACK, 100), source: 'theme'}, options: {'show-desktop-button-width': 1}}},
    popup: {background: smoke(40), border: RIM, radius: 12, highlightEffect: GLASS, shadow: SHADOW},
    tooltip: smoke(75, true),
    cardHover: {background: bg(WHITE, 90), border: RIM},
    selected: {background: bg(WHITE, 90), border: RIM},
    cardPressed: inset,
    startMenu: bg(BLACK, 40), menuHover: {background: bg(BLACK, 75), border: RIM}, menuPressed: bg(WHITE, 75),
});

// --------------------------------------------------------- Light Acrylic
// Milk glass: denser than the smoke, so ink reads on it over a black
// wallpaper too. Every border is the white hairline of the dark set, as the
// user asked, except on what asks for attention. So a state is told by its
// fill: a tint of ink, which shows on white; the shadows are the black ones
// of the dark set, in place of navy ones (user decision 2026-12-29).
// No glow: it would only show on dark.

const INK = [24, 32, 48], NAVY = [38, 58, 104], SLATE = [56, 70, 98], COOL = [224, 234, 250];
// A magnified button stands half on the wallpaper, where a tint of ink would
// turn black over a dark one: its tile is frosted glass of its own.
const FROST = [188, 200, 226], FROST_PRESSED = [160, 174, 206];
// The edge of what asks for attention: shows on the glass and on a dark
// wallpaper, and is no focus edge.
const ALERT = [186, 50, 12];
const lightAcrylic = acrylicStyles({
    theme: 'light', text: ink(INK), themeText: {text: ink(INK)}, iconless: SLATE, tint: SLATE, rim: RIM,
    textShadow: null, trayShadow: SHADOW, trayIconSize: 20,
    bar: {background: bg(WHITE, 20), border: RIM},
    dock: {background: bg(WHITE, 20, [COOL]), border: RIM, glow: null},
    state: {
        hover: {background: bg(FROST, 25), border: RIM},
        pressed: bg(FROST_PRESSED, 20),
        focus: {background: iconColor(SLATE, 75), border: RIM},
    },
    running: {background: {source: 'theme'}, border: {source: 'theme'}},
    folderFocus: {},
    attention: {border: line(ALERT)},
    trayFocus: {background: iconColor(SLATE, 75), border: RIM},
    // The colour of an icon can be as light as the bar: ink reads on every
    // ground.
    indicator: {running: bg(SLATE), focused: bg(INK)},
    progress: {'progress-bar-follow-indicator-colors': true, 'progress-bar-track-color': rgb(WHITE),
        'progress-bar-track-border-color': rgb([82, 96, 122]), 'progress-bar-track-border-width': 1,
        'progress-bar-corner-radius': -1},
    other: {
        hover: {background: bg(NAVY, 90), border: RIM},
        pressed: {background: bg(NAVY, 78), border: RIM, shadow: SHADOW, glow: null},
        open: {background: bg(WHITE), border: RIM, glow: null},
    },
    showDesktop: {
        'otherButtons-showDesktop-normal': {border: line(NAVY, 100), options: {'show-desktop-button-width': 16}},
        'otherButtons-showDesktop-hover': {background: bg(NAVY, 85)},
        'otherButtons-showDesktop-pressed': {background: bg(NAVY, 75)},
        'otherButtons-showDesktop-active': {background: bg(WHITE, 100)},
    },
    popup: {background: bg(WHITE, 22), border: RIM, radius: 12, highlightEffect: GLASS, shadow: SHADOW},
    folderPopup: {background: bg(WHITE, 25)},
    tooltip: bg(WHITE, 12),
    cardHover: {background: bg(NAVY, 91), border: RIM},
    selected: {background: bg(NAVY, 90), border: RIM},
    cardPressed: {background: bg(NAVY, 80), shadow: null, glow: null},
    closeButton: {background: bg(WHITE, 10), border: RIM, text: ink(INK)},
    closeButtonHover: {background: bg([200, 24, 36]), text: ink(WHITE)},
    startMenu: bg(WHITE, 18), menuHover: {background: bg(NAVY, 90), border: RIM}, menuPressed: bg(NAVY, 78),
});

// In the order the preferences list them.
export const DESIGNS = Object.freeze({
    darkAcrylic: {name: 'Dark Acrylic', styles: darkAcrylic, settings: BEHAVIOUR, keepBackgrounds: ['taskbar-bar-normal']},
    lightAcrylic: {name: 'Light Acrylic', styles: lightAcrylic, settings: BEHAVIOUR},
});
