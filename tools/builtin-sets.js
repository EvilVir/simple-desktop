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
// theme. Transparency is in percent.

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
const acrylic = (blurStrength, luminosity, grain = 0) => ({id: 'acrylic', options: {blurStrength, luminosity, grain}});
const pad = (vertical, horizontal = vertical) =>
    ({top: vertical, right: horizontal, bottom: vertical, left: horizontal});
const bold = {family: 'Sans', weight: 700};

const WHITE = [255, 255, 255], BLACK = [0, 0, 0];
// The main colour of the icon, or color where it has none.
const iconColor = (color, transparency = 0) => ({source: 'dominant', color: rgb(color), transparency});
const semibold = {weight: 600};
const GLASS = acrylic(60, 60);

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
        'taskbar-bar-normal': {...look.bar, highlightEffect: GLASS, radius: 12, padding: {top: 4, right: 0, bottom: 4, left: 16},
            margin: pad(1), options: {'panel-height': 45, 'panel-height-follow-icon-size': true,
                'panel-theme-follow-system': false, 'panel-theme': theme, 'locations-spacing': -1, 'panel-group-spacing': -1}},
        'dock-bar-normal': {...look.dock, highlightEffect: GLASS,
            options: {'dock-panel-theme-follow-system': false, 'dock-panel-theme': theme}},
        'appButtons-buttons-normal': {text, padding: pad(6), iconShadow: look.iconShadow, options: {'icon-size': 32,
            'dock-min-icon-size': 30, 'normalize-icon-sizes': true, 'icon-spacing': 8, 'app-alignment': 'center',
            'show-start-button-separator': true}},
        'appButtons-buttons-running': look.running,
        'appButtons-buttons-hover': {...state.hover, shadow: look.low, highlightEffect: GLASS},
        'appButtons-buttons-pressed': {background: state.pressed},
        'appButtons-buttons-active': {...state.focus, shadow: look.low, highlightEffect: GLASS},
        'appButtons-buttons-open': look.raised,
        'appButtons-buttons-attention': {...look.attention, options: {'app-attention-animation': 'hop', 'window-attention-spark-enabled': true,
            'window-attention-spark-trail': 100, 'window-attention-spark-color-source': 'dominant',
            'window-attention-spark-color': rgb(look.iconless), 'window-attention-border-width': 2}},
        // Only the member icons, no tile.
        'appButtons-folderIcons-normal': {options: {'app-folder-icon-padding': 0, 'app-folder-icon-reorder': true,
            'app-folder-icon-style': 'fan', 'app-folder-icon-cutout': true, 'app-folder-icon-cutout-width': 1}},
        'appButtons-indicators-running': {background: look.indicator.running, options: {'running-indicator-style': 'dots',
            'running-indicator-size': 5, 'running-indicator-offset': 2}},
        'appButtons-indicators-active': {background: look.indicator.focused},
        'appButtons-badges-normal': {background: bg([224, 27, 36], 0, [[122, 0, 16]]), text: ink(WHITE), font: bold, ...look.badge,
            options: {'notification-badge-size': 150, 'notification-badge-offset-x': 6, 'notification-badge-offset-y': -10}},
        'appButtons-progress-normal': {options: {'show-progress-bars': true, ...look.progress}},
        'otherButtons-buttons-normal': {...look.themeText, options: {'quick-settings-icon-spacing': -1}},
        'otherButtons-buttons-hover': {...look.other.hover, shadow: look.low, glow: null, highlightEffect: GLASS},
        'otherButtons-buttons-pressed': {...look.other.pressed, shadow: null},
        'otherButtons-buttons-active': look.other.open,
        'otherButtons-showDesktop-normal': {border: line(look.edge, 100), options: {'show-desktop-button-width': 16}},
        'otherButtons-showDesktop-hover': {background: look.showDesktop.hover},
        'otherButtons-showDesktop-pressed': {background: look.showDesktop.pressed},
        'otherButtons-showDesktop-active': {background: bg(WHITE, 100)},
        'appPopups-popups-normal': {...popup, text, textShadow: look.textShadow, options: {'app-folder-popup-columns': 3,
            'app-folder-popup-show-app-names': false, 'app-folder-popup-show-folder-name': false,
            'app-folder-popup-normalize-icon-sizes': true, 'app-folder-popup-gap': -14}},
        'appPopups-items-normal': {text, iconShadow: look.iconShadow},
        'appPopups-items-hover': {...state.hover, shadow: look.high, glow: null, highlightEffect: GLASS},
        'appPopups-items-active': {...state.focus, ...look.folderFocus, shadow: look.high, glow: null, highlightEffect: GLASS},
        'appPopups-items-attention': {background: iconColor(look.tint, 75), border: look.rim, ...look.attention, highlightEffect: GLASS,
            options: {'folder-item-attention-spark-color': rgb(look.iconless), 'folder-item-attention-spark-color-source': 'dominant',
                'folder-item-attention-spark-enabled': true, 'folder-item-attention-spark-path': 'button'}},
        'trayPopups-popups-normal': {...popup, text, textShadow: look.textShadow, options: {'tray-overflow-menu-icon-size': 20,
            'tray-overflow-menu-normalize-icon-sizes': true, 'tray-overflow-menu-spacing': 2,
            'tray-overflow-menu-spacing-vertical': -1}},
        'trayPopups-trayItems-normal': {text, padding: pad(12)},
        'trayPopups-trayItems-hover': {...look.menuHover, shadow: null, glow: null},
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
        'windowPopups-cards-attention': {border: look.rim, ...look.attention, highlightEffect: acrylic(60, 60, 30)},
        'windowPopups-closeButtons-normal': {...look.closeButton, options: {'window-preview-close-button-offset-x': -6}},
        ...look.closeButtonHover ? {'windowPopups-closeButtons-hover': look.closeButtonHover} : {},
        // The corners of the grid are the theme's.
        'altTab-popups-normal': {...popup, radius: null, text, font: semibold, padding: pad(8)},
        'altTab-titles-normal': cardTitle,
        'altTab-miniatures-normal': {border: look.miniature, radius: 12, padding: {...pad(0), top: 4}},
        'altTab-cards-normal': {text, textHalign: 'left', textValign: 'center', padding: pad(12)},
        'altTab-cards-hover': {...look.selected, shadow: look.high, glow: null, highlightEffect: GLASS},
        'altTab-cards-pressed': look.cardPressed,
        'altTab-closeButtons-normal': {...look.closeButton, options: {'grid-alt-tab-close-button-offset-x': -6,
            'grid-alt-tab-close-button-offset-y': 3, 'grid-alt-tab-close-button-visible': true}},
        ...look.closeButtonHover ? {'altTab-closeButtons-hover': look.closeButtonHover} : {},
        'tooltips-tooltips-normal': {...popup, background: look.tooltip, text, font: semibold},
        'startMenu-popups-normal': {background: look.startMenu, border: look.rim, shadow: look.high, highlightEffect: GLASS,
            radius: null, ...look.themeText},
        'startMenu-apps-normal': {radius: 8, ...look.themeText},
        'startMenu-apps-hover': {...look.menuHover, shadow: look.high},
        'startMenu-apps-pressed': {background: look.menuPressed},
        'startMenu-apps-attention': {background: bg(ACCENT, 75)},
        'startMenu-buttons-normal': {radius: 8, ...look.themeText},
        'startMenu-buttons-hover': {...look.menuHover, shadow: look.high},
        'startMenu-buttons-pressed': {background: look.menuPressed},
    };
}

// ---------------------------------------------------------- Dark Acrylic
// The look of the user on 2026-12-28, copied 1:1, with every border the same
// white hairline, as they asked that day: change a value only when the user
// does. Smoked glass; the focused app is
// tinted with the colour of its icon.

const RIM = line(WHITE, 80);
// Values of a gradient, background or border that is off stay as the user's
// set holds them, or that set would count as changed.
const smoke = (transparency, enabled = false) => ({...bg(BLACK, transparency),
    gradient: {enabled, source: 'custom', color: rgb(BLACK), angle: 180, midpoint: 5}});
const inset = {shadow: null, glow: shade(BLACK, 25, 9, {size: 1})};
const raised = {shadow: shade(BLACK, 42, 12, {offset: 4}), glow: shade(WHITE, 82, 2, {size: 1})};
const high = shade(BLACK, 75, 8);
const darkAcrylic = acrylicStyles({
    theme: 'dark', text: ink(WHITE), themeText: {}, iconless: WHITE, tint: BLACK, edge: BLACK, rim: RIM,
    low: shade(BLACK, 80, 4), high, raised, iconShadow: shade(BLACK, 80, 4), textShadow: shade(BLACK, 40, 4, {size: 1}),
    bar: {background: smoke(20), border: RIM, shadow: shade(BLACK, 80, 16)},
    dock: {background: bg([66, 74, 90], 25, [BLACK, 5]), border: RIM,
        glow: shade(WHITE, 86, 1, {size: 1}), shadow: shade(BLACK, 35, 30, {offset: 3, angle: 0})},
    state: {
        hover: {background: bg(BLACK, 60), border: RIM},
        pressed: bg(BLACK, 60),
        focus: {background: iconColor(WHITE, 75), border: RIM},
    },
    running: {background: {source: 'theme', color: rgb(WHITE)}, border: {...RIM, source: 'theme'}},
    folderFocus: {},
    miniature: RIM,
    trayFocus: {background: iconColor(WHITE, 75)},
    indicator: {running: iconColor(WHITE), focused: iconColor(WHITE)},
    badge: {border: RIM, shadow: shade(BLACK, 40, 5, {offset: 2})},
    progress: {'progress-bar-fill-border-color': '', 'progress-bar-track-color': '', 'progress-bar-corner-radius': -1},
    other: {
        hover: {background: bg(BLACK, 77), border: RIM},
        pressed: {background: bg(BLACK, 55), border: RIM, ...inset},
        open: {background: bg(WHITE, 90), border: RIM, ...raised},
    },
    showDesktop: {hover: bg(WHITE, 90), pressed: bg(WHITE, 85)},
    popup: {background: smoke(40), border: RIM, radius: 12, highlightEffect: GLASS, shadow: high},
    tooltip: smoke(75, true),
    cardHover: {background: bg(WHITE, 90), border: RIM},
    selected: {background: bg(WHITE, 90), border: RIM},
    cardPressed: inset,
    startMenu: bg(BLACK, 40), menuHover: {background: bg(BLACK, 75), border: RIM}, menuPressed: bg(WHITE, 75),
});

// --------------------------------------------------------- Light Acrylic
// Milk glass: denser than the smoke, so ink reads on it over a black
// wallpaper too. What was a white hairline is an ink one, and a state is a
// tint of ink, which shows on white; the shadows are navy and soft. No glow:
// it would only show on dark.

const INK = [24, 32, 48], NAVY = [38, 58, 104], SLATE = [56, 70, 98], COOL = [224, 234, 250];
const HAIRLINE = line(NAVY, 78);
// The mark of the focused app and the selected window: 3:1 on the glass.
const FOCUS_LINE = line(SLATE, 15);
// A magnified button stands half on the wallpaper, where a tint of ink would
// turn black over a dark one: its tile is frosted glass of its own.
const FROST = [188, 200, 226], FROST_PRESSED = [160, 174, 206];
// Shows on the glass and on a dark wallpaper, and is no focus edge.
const ALERT = [186, 50, 12];
const softHigh = shade(NAVY, 72, 8);
const lightRaised = {shadow: shade(NAVY, 70, 12, {offset: 4}), glow: null};
const lightAcrylic = acrylicStyles({
    theme: 'light', text: ink(INK), themeText: {text: ink(INK)}, iconless: SLATE, tint: SLATE, edge: NAVY, rim: HAIRLINE,
    low: shade(NAVY, 78, 4), high: softHigh, raised: lightRaised, iconShadow: shade(NAVY, 72, 4), textShadow: null,
    bar: {background: bg(WHITE, 20), border: HAIRLINE, shadow: shade(NAVY, 78, 16)},
    dock: {background: bg(WHITE, 20, [COOL]), border: line(ACCENT, 50), glow: null,
        shadow: shade(NAVY, 65, 30, {offset: 3, angle: 0})},
    state: {
        hover: {background: bg(FROST, 25), border: line(NAVY, 65)},
        pressed: bg(FROST_PRESSED, 20),
        focus: {background: iconColor(SLATE, 75), border: FOCUS_LINE},
    },
    running: {background: {source: 'theme'}, border: {source: 'theme'}},
    folderFocus: {},
    miniature: {...iconColor(SLATE, 50), width: 1},
    attention: {border: line(ALERT)},
    trayFocus: {background: iconColor(SLATE, 75), border: FOCUS_LINE},
    // The colour of an icon can be as light as the bar: ink reads on every
    // ground.
    indicator: {running: bg(SLATE), focused: bg(INK)},
    badge: {border: line(WHITE), shadow: shade(NAVY, 55, 5, {offset: 2})},
    progress: {'progress-bar-follow-indicator-colors': true, 'progress-bar-track-color': rgb(WHITE),
        'progress-bar-track-border-color': rgb([82, 96, 122]), 'progress-bar-track-border-width': 1,
        'progress-bar-corner-radius': -1},
    other: {
        hover: {background: bg(NAVY, 90), border: line(NAVY, 65)},
        pressed: {background: bg(NAVY, 78), border: line(ACCENT, 45), glow: null},
        open: {background: bg(WHITE), border: line(ACCENT), ...lightRaised},
    },
    showDesktop: {hover: bg(NAVY, 85), pressed: bg(NAVY, 75)},
    popup: {background: bg(WHITE, 22), border: HAIRLINE, radius: 12, highlightEffect: GLASS, shadow: softHigh},
    tooltip: bg(WHITE, 12),
    cardHover: {background: bg(NAVY, 91), border: line(NAVY, 65)},
    selected: {background: bg(NAVY, 90), border: FOCUS_LINE},
    cardPressed: {background: bg(NAVY, 80), shadow: null, glow: null},
    closeButton: {background: bg(WHITE, 10), border: line(NAVY, 65), text: ink(INK)},
    closeButtonHover: {background: bg([200, 24, 36]), text: ink(WHITE)},
    startMenu: bg(WHITE, 18), menuHover: {background: bg(NAVY, 90), border: line(NAVY, 65)}, menuPressed: bg(NAVY, 78),
});

// In the order the preferences list them.
export const DESIGNS = Object.freeze({
    darkAcrylic: {name: 'Dark Acrylic', styles: darkAcrylic, settings: BEHAVIOUR},
    lightAcrylic: {name: 'Light Acrylic', styles: lightAcrylic, settings: BEHAVIOUR},
});
