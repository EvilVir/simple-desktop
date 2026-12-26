// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The designs of the built-in sets but the measured Original ones: five
// families, each with a dark and a light set drawn for its own ground, not
// mirrored. tools/generate-builtin-sets.js writes them to
// src/shared/builtinStyleSets.js. The rules of each family and what the user
// approved are in .agents/knowledge/design.md.
//
// Styles are named "<group>-<part>-<state>" (src/shared/styleGroupData.js). A
// state inherits every field it does not name; a Normal state leaves it to the
// theme. Transparency is in percent.

const rgb = color => `rgb(${color.join(',')})`;
// The system accent colour. It fills no surface a text stands on.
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
const acrylic = (blurStrength, luminosity) => ({id: 'acrylic', options: {blurStrength, luminosity, grain: 0}});
const pad = (vertical, horizontal = vertical) =>
    ({top: vertical, right: horizontal, bottom: vertical, left: horizontal});
const bold = {family: 'Sans', weight: 700};

const WHITE = [255, 255, 255], BLACK = [0, 0, 0];
// On, but fully transparent: draws nothing, and keeps the look of the theme
// away.
const NO_FILL = bg(BLACK, 100);
const NO_LINE = line(WHITE, 100);
const FLAT = {shadow: null, glow: null, highlightEffect: null};
const NOTHING = {background: NO_FILL, border: NO_LINE, ...FLAT};
const OFF = {source: 'theme'};
// No border, and the colour of the ring that marks an app that calls while
// animations are off.
const still = color => line(color, 100);

// ------------------------------------------------------------ Every family

// A set changes the size of the icons and of the bars no further than Dark
// Acrylic always did; the rest is padding.
const ICONS = {'icon-size': 34, 'dock-min-icon-size': 24, 'normalize-icon-sizes': true};
const barOptions = theme => ({'panel-height': 45, 'panel-height-follow-icon-size': true,
    'panel-theme-follow-system': false, 'panel-theme': theme});
const dockOptions = theme => ({'dock-panel-theme-follow-system': false, 'dock-panel-theme': theme});
// Folder popups show icons alone.
const FOLDER_POPUP = {'app-folder-popup-columns': 3, 'app-folder-popup-show-app-names': false,
    'app-folder-popup-show-folder-name': false, 'app-folder-popup-normalize-icon-sizes': true};
const TRAY_POPUP = {'tray-overflow-menu-icon-size': 20, 'tray-overflow-menu-normalize-icon-sizes': true};
const previewOptions = (offset, spacing) => ({'window-preview-enhanced-style': true,
    'window-preview-offset-enabled': true, 'window-preview-offset': offset, 'window-preview-spacing': spacing});
const FOLDER_ICON = {'app-folder-icon-padding': 0, 'app-folder-icon-reorder': true};
const FAN = {...FOLDER_ICON, 'app-folder-icon-style': 'fan', 'app-folder-icon-cutout': true, 'app-folder-icon-cutout-width': 1};
const GRID = {...FOLDER_ICON, 'app-folder-icon-style': 'grid', 'app-folder-icon-cutout': false};
const TIGHT_STATUS_ICONS = {'quick-settings-icon-spacing': -1};
const spark = (values, prefix = 'window-attention') => Object.fromEntries(Object.entries({enabled: true, ...values})
    .map(([key, value]) => [`${prefix}-spark-${key}`, value]));

// The main colour of the icon, or color where it has none.
const iconColor = color => ({source: 'dominant', color: rgb(color)});
const iconSpark = color => ({'color-source': 'dominant', color: rgb(color)});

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
const hoverMotion = type => ({'animate-appicon-hover-animation-type': `'${type}'`,
    'app-folder-popup-appicon-hover-animation-type': `'${type}'`});

// ----------------------------------------------------------------- Acrylic
// Smoked glass at night, milk glass by day. Light falls on the top of every
// surface, an accent rim gets stronger towards the focus, and the shadow
// tells how high a thing stands: hovered and focused rise, pressed sinks.

function acrylicStyles(look) {
    return {
        'taskbar-bar-normal': {...look.bar, radius: 12, padding: {top: 4, right: 0, bottom: 4, left: 16}, margin: pad(1),
            options: barOptions(look.theme)},
        'dock-bar-normal': {...look.bar, shadow: look.dockShadow, options: dockOptions(look.theme)},
        'appButtons-buttons-normal': {text: look.text, padding: pad(4), iconShadow: look.iconShadow,
            options: {...ICONS, 'icon-spacing': 8, 'app-alignment': 'center', 'show-start-button-separator': true}},
        'appButtons-buttons-running': {border: OFF, highlightEffect: null},
        'appButtons-buttons-hover': look.button.hover,
        'appButtons-buttons-pressed': look.button.pressed,
        'appButtons-buttons-active': look.button.focus,
        'appButtons-buttons-focusedHover': look.button.focusHover,
        'appButtons-buttons-open': look.button.open,
        'appButtons-buttons-attention': {...look.button.call, options: {'app-attention-animation': 'hop',
            ...spark({trail: 100, ...look.spark}), 'window-attention-border-width': look.sparkWidth}},
        'appButtons-folderIcons-normal': {options: FAN},
        'appButtons-indicators-running': {background: look.indicator.running,
            options: {'running-indicator-style': 'dots', 'running-indicator-size': 5, 'running-indicator-offset': 2}},
        'appButtons-indicators-active': {background: look.indicator.focused},
        'appButtons-badges-normal': {...look.badge, font: bold, options: {'notification-badge-size': 150,
            'notification-badge-offset-x': 6, 'notification-badge-offset-y': -10}},
        'appButtons-progress-normal': {options: {'show-progress-bars': true, ...look.progress}},
        'otherButtons-buttons-normal': {text: look.text, options: TIGHT_STATUS_ICONS},
        'otherButtons-buttons-hover': look.other.hover,
        'otherButtons-buttons-pressed': look.other.pressed,
        'otherButtons-buttons-active': look.other.open,
        'otherButtons-showDesktop-normal': {border: line(look.ink, 100), options: {'show-desktop-button-width': 16}},
        'otherButtons-showDesktop-hover': {background: look.showDesktop.hover},
        'otherButtons-showDesktop-pressed': {background: look.showDesktop.pressed},
        'otherButtons-showDesktop-active': {background: bg(WHITE, 100)},
        'appPopups-popups-normal': {...look.popup, options: {...FOLDER_POPUP, 'app-folder-popup-gap': -14}},
        'appPopups-items-normal': {text: look.text, iconShadow: look.iconShadow},
        'appPopups-items-hover': look.item.hover,
        'appPopups-items-pressed': look.item.pressed,
        'appPopups-items-active': look.item.focus,
        'appPopups-items-focusedHover': look.item.focusHover,
        'trayPopups-popups-normal': {...look.popup, options: {...TRAY_POPUP, 'tray-overflow-menu-spacing': 2,
            'tray-overflow-menu-spacing-vertical': -1}},
        'trayPopups-trayItems-normal': {text: look.text, padding: pad(12)},
        'trayPopups-trayItems-hover': look.tray.hover,
        'trayPopups-trayItems-pressed': look.tray.pressed,
        'trayPopups-trayItems-active': look.tray.open,
        'windowPopups-popups-normal': {...look.popup, options: previewOptions(-16, 33)},
        'windowPopups-cards-hover': look.card.hover,
        'windowPopups-cards-pressed': look.card.pressed,
        ...look.close,
        'altTab-popups-normal': look.popup,
        'altTab-miniatures-normal': {radius: 12},
        'altTab-cards-normal': {text: look.text, textHalign: 'left', textValign: 'center', padding: pad(12)},
        'altTab-cards-hover': look.switchCard.hover,
        'altTab-cards-pressed': look.switchCard.pressed,
        'tooltips-tooltips-normal': {...look.tooltip, radius: 12},
    };
}

const TOP_LIGHT = [66, 74, 90];
const RIM_LIGHT = shade(WHITE, 82, 2, {size: 1});
const SMOKE = {
    raised: {shadow: shade(BLACK, 42, 12, {offset: 4}), glow: RIM_LIGHT},
    // A solid dark line round the rim, then the fade: on it every accent
    // keeps 3:1.
    focus: {shadow: shade(BLACK, 6, 16, {size: 2, offset: 1}), glow: shade(WHITE, 74, 3, {size: 2})},
    focusHover: {background: bg(WHITE, 80), border: line(ACCENT, 0, 2), highlightEffect: acrylic(60, 100),
        shadow: shade(BLACK, 4, 22, {size: 2, offset: 1}), glow: shade(WHITE, 62, 4, {size: 2})},
    sunk: {shadow: null, glow: shade(BLACK, 25, 9, {size: 1})},
};
const smokePopup = {
    background: bg(TOP_LIGHT, 65, [BLACK, 5]), border: line(ACCENT, 40), text: ink(WHITE), highlightEffect: acrylic(60, 60),
    glow: RIM_LIGHT, shadow: shade(BLACK, 38, 38, {offset: 12}), textShadow: shade(BLACK, 40, 4, {size: 1}),
};
const darkAcrylicLook = {
    theme: 'dark', ink: BLACK, text: ink(WHITE), iconShadow: shade(BLACK, 45, 7, {offset: 2}),
    spark: iconSpark(WHITE), sparkWidth: 2,
    bar: {background: bg(TOP_LIGHT, 25, [BLACK, 5]), border: line(ACCENT, 50), highlightEffect: acrylic(60, 60),
        glow: shade(WHITE, 86, 1, {size: 1}), shadow: shade(BLACK, 35, 30, {offset: 3, angle: 0})},
    dockShadow: shade(BLACK, 35, 30, {offset: 3, angle: 0}),
    button: {
        hover: {border: line(ACCENT, 30), highlightEffect: acrylic(60, 100), ...SMOKE.raised},
        pressed: {background: bg(BLACK, 70), border: line(ACCENT, 45), ...SMOKE.sunk},
        focus: {background: bg(WHITE, 83), border: line(ACCENT, 0, 2), highlightEffect: acrylic(60, 100), ...SMOKE.focus},
        focusHover: SMOKE.focusHover,
        open: SMOKE.raised,
        call: {border: line(ACCENT, 30), shadow: SMOKE.raised.shadow, glow: shade(WHITE, 86, 6)},
    },
    indicator: {running: iconColor(WHITE), focused: iconColor(WHITE)},
    badge: {background: bg([224, 27, 36], 0, [[122, 0, 16]]), border: line([154, 153, 150]), text: ink(WHITE),
        shadow: shade(BLACK, 40, 5, {offset: 2})},
    progress: {'progress-bar-fill-border-color': '', 'progress-bar-track-color': '', 'progress-bar-corner-radius': -1},
    other: {
        hover: {background: bg(BLACK, 85), border: line(ACCENT, 30), highlightEffect: acrylic(60, 60), ...SMOKE.raised},
        pressed: {background: bg(BLACK, 55), border: line(ACCENT, 45), ...SMOKE.sunk},
        open: {background: bg(WHITE, 90), border: line(ACCENT), ...SMOKE.raised},
    },
    showDesktop: {hover: bg(WHITE, 90), pressed: bg(WHITE, 85)},
    popup: smokePopup,
    item: {
        hover: {background: bg(BLACK, 85), border: line(ACCENT, 30), highlightEffect: acrylic(60, 60), ...SMOKE.raised},
        pressed: {background: bg(BLACK, 70), border: line(ACCENT, 45), ...SMOKE.sunk},
        focus: {background: bg(WHITE, 83), border: line(ACCENT, 0, 2), highlightEffect: acrylic(60, 60), ...SMOKE.focus},
        focusHover: SMOKE.focusHover,
    },
    tray: {
        hover: {background: bg(BLACK, 75), border: line(ACCENT, 30), ...SMOKE.raised},
        pressed: {background: bg(BLACK, 55), border: line(ACCENT, 45), ...SMOKE.sunk},
        open: {background: bg(WHITE, 75), border: line(ACCENT), ...SMOKE.raised},
    },
    card: {
        hover: {background: bg(WHITE, 90), border: line(ACCENT, 20), highlightEffect: acrylic(60, 60), ...SMOKE.raised},
        pressed: SMOKE.sunk,
    },
    close: {},
    switchCard: {
        hover: {background: bg(WHITE, 90), border: line(ACCENT, 0, 2), highlightEffect: acrylic(60, 60), ...SMOKE.focus},
        pressed: SMOKE.sunk,
    },
    tooltip: {...smokePopup, shadow: shade(BLACK, 45, 14, {offset: 4})},
};

const INK = [24, 32, 48], NAVY = [38, 58, 104], COOL = [224, 234, 250], SLATE = [56, 70, 98], PRESS = [64, 92, 146];
const milkPopup = {
    background: bg(WHITE, 24, [COOL]), border: line(ACCENT, 45), text: ink(INK), highlightEffect: acrylic(60, 15),
    shadow: shade(NAVY, 80, 36, {offset: 10}),
};
const milkHover = {background: bg(WHITE, 48), border: line(ACCENT, 40), highlightEffect: acrylic(60, 0),
    shadow: shade(NAVY, 74, 10, {offset: 3})};
const milkPressed = {background: bg(PRESS, 74), border: line(ACCENT, 40), shadow: null, glow: shade(NAVY, 60, 9, {size: 1})};
// On white every accent keeps 3:1, so the tile of the focus is pure white.
const milkFocus = (transparency, spread, offset, width = 2) => ({background: bg(WHITE), border: line(ACCENT, 0, width),
    glow: null, shadow: shade(NAVY, transparency, spread, {offset})});
const lightAcrylicLook = {
    theme: 'light', ink: NAVY, text: ink(INK), iconShadow: shade(NAVY, 62, 5, {offset: 1}),
    spark: {...iconSpark(SLATE), size: 7, glow: 0}, sparkWidth: 3,
    bar: {background: bg(WHITE, 32, [COOL]), border: line(ACCENT, 50), text: ink(INK), highlightEffect: acrylic(60, 15),
        shadow: shade(NAVY, 82, 26, {offset: 2, angle: 0})},
    dockShadow: shade(NAVY, 72, 18, {offset: 2, angle: 0}),
    button: {
        hover: milkHover,
        pressed: milkPressed,
        focus: {...milkFocus(62, 12, 4), highlightEffect: acrylic(60, 0)},
        focusHover: milkFocus(48, 16, 6),
        open: {},
        // As high as its neighbours: no halo.
        call: {background: bg(WHITE, 10), border: line(ACCENT, 40), highlightEffect: acrylic(60, 0),
            shadow: shade(NAVY, 66, 12, {offset: 4})},
    },
    indicator: {running: bg(SLATE), focused: bg(ACCENT)},
    badge: {background: bg([208, 22, 34], 0, [[156, 0, 30]]), border: line(WHITE), text: ink(WHITE),
        shadow: shade(NAVY, 65, 4, {offset: 1})},
    progress: {'progress-bar-follow-indicator-colors': true, 'progress-bar-track-color': rgb(WHITE),
        'progress-bar-track-border-color': rgb([82, 96, 122]), 'progress-bar-track-border-width': 1},
    other: {hover: milkHover, pressed: milkPressed, open: milkFocus(66, 10, 3, 1)},
    showDesktop: {hover: bg(WHITE, 48), pressed: bg(PRESS, 74)},
    popup: milkPopup,
    item: {
        hover: {background: bg(WHITE, 35), border: line(ACCENT, 40), shadow: milkHover.shadow},
        pressed: milkPressed,
        focus: milkFocus(62, 12, 4),
        focusHover: milkFocus(48, 16, 6),
    },
    tray: {
        hover: {background: bg(WHITE, 30), border: line(ACCENT, 40), shadow: milkHover.shadow},
        pressed: milkPressed,
        open: milkFocus(66, 10, 3, 1),
    },
    card: {
        hover: {background: bg(WHITE, 30), border: line(ACCENT, 20), shadow: shade(NAVY, 74, 12, {offset: 3})},
        pressed: {background: bg(PRESS, 78)},
    },
    close: {
        'windowPopups-closeButtons-normal': {background: bg(WHITE, 10), border: line(NAVY, 80), text: ink(INK)},
        'windowPopups-closeButtons-hover': {background: bg([200, 24, 36]), text: ink(WHITE)},
    },
    switchCard: {hover: milkFocus(68, 20, 6), pressed: {background: bg(PRESS, 74)}},
    tooltip: {...milkPopup, background: bg(WHITE, 14, [COOL]), shadow: shade(NAVY, 70, 12, {offset: 3})},
};

// --------------------------------------------------------------------- Air
// Acrylic without what an icon can do without. The pointer shows as size and
// lift, a press as a squeeze, a running app as its dots: only the focused app
// has a tile. The spark runs along the icon.

function airStyles(look, {tint, tile, folderTile, popup, bar, stillRing, spark: sparkValues}) {
    const lift = {iconShadow: shade(tint, 40, 14, {offset: 6})};
    const press = {iconShadow: shade(tint, 35, 3, {offset: 1})};
    // An app that called keeps a bloom of the accent round its icon. The
    // Attention state draws no icon shadow of its own, so the mark behind the
    // icon blooms to both sides of its round edge, without a fill.
    const call = {...NOTHING, radius: 24, shadow: shade(ACCENT, 38, 14), glow: shade(ACCENT, 38, 24)};
    const base = acrylicStyles({...look, popup: {...look.popup, ...popup}, tooltip: {...look.tooltip, ...popup}});
    const bars = ['taskbar-bar-normal', 'dock-bar-normal'].map(id =>
        [id, {...base[id], background: {...base[id].background, ...bar}}]);
    return {
        ...base,
        ...Object.fromEntries(bars),
        'appButtons-buttons-running': NOTHING,
        'appButtons-buttons-hover': {...NOTHING, ...lift, options: {'classic-highlight-appicon-hover': false}},
        'appButtons-buttons-pressed': {...NOTHING, ...press},
        'appButtons-buttons-active': {...tile, iconShadow: null},
        'appButtons-buttons-focusedHover': {...tile, ...lift},
        'appButtons-buttons-open': NOTHING,
        'appButtons-buttons-attention': {...call, border: still(stillRing), options: {'app-attention-animation': 'hop',
            ...spark({trail: 100, ...look.spark, path: 'icon', ...sparkValues}),
            'window-attention-border-width': look.sparkWidth}},
        'appButtons-folderIcons-normal': {options: {...FAN, 'app-folder-keep-icon-highlight': false}},
        'appPopups-popups-normal': {...NOTHING, options: {...FOLDER_POPUP, 'app-folder-popup-gap': 2,
            'app-folder-popup-spacing': 8, 'app-folder-popup-spacing-vertical': 6}},
        'appPopups-items-normal': {text: look.text, iconShadow: shade(tint, 40, 10, {offset: 4})},
        'appPopups-items-running': NOTHING,
        'appPopups-items-hover': {...NOTHING, iconShadow: shade(tint, 25, 16, {offset: 7})},
        'appPopups-items-pressed': {...NOTHING, ...press},
        'appPopups-items-active': {...folderTile, iconShadow: null},
        'appPopups-items-focusedHover': {...folderTile, ...lift},
        'appPopups-items-attention': {...call, options: {'folder-item-attention-animation': 'hop',
            ...spark({'color-source': 'dominant', color: look.spark.color, path: 'icon'}, 'folder-item-attention')}},
    };
}

const smokeTile = {border: line(ACCENT, 0, 2), highlightEffect: acrylic(60, 100), ...SMOKE.focus};
const darkAir = airStyles(darkAcrylicLook, {
    tint: BLACK,
    tile: {...smokeTile, background: bg(WHITE, 86)},
    // Over a bright wallpaper the focused tile in a folder needs a dark
    // ground.
    folderTile: {...smokeTile, background: bg(BLACK, 30)},
    // Denser than Acrylic, so the marks in the colour of the icon read on it.
    popup: {background: bg(TOP_LIGHT, 34, [BLACK, 5])},
    bar: {transparency: 14},
    stillRing: WHITE,
    spark: {size: 6},
});
const lightAir = airStyles(lightAcrylicLook, {
    tint: NAVY,
    tile: {...milkFocus(62, 12, 4), highlightEffect: acrylic(60, 0)},
    folderTile: {...milkFocus(50, 14, 4), highlightEffect: acrylic(60, 0)},
    popup: {},
    bar: {},
    stillRing: SLATE,
    spark: {},
});

// ------------------------------------------------------------------ Signal
// An enamel road sign: flat plates edge to edge, square corners, one colour,
// the accent. It always meets near-black or pure white, where all nine accents
// keep 3:1. The one text that can stand on it, the name of an app where the
// user shows names, is white with a solid dark outline. Apps start at the left.

const PLATE = [20, 22, 24], STEEL = [112, 119, 126], LIT_PLATE = [38, 41, 44];
const SIGN_TEXT = {text: ink(WHITE), textShadow: shade(PLATE, 0, 0, {size: 1})};

function signalStyles(look) {
    const plate = (background, border = NO_LINE) => ({...FLAT, background, border});
    const surface = {...look.popup, text: ink(look.text), radius: 0, highlightEffect: null, shadow: null};
    const bar = {background: bg(look.bar), border: line(look.bar, 0, 0), text: ink(look.text), radius: 0, shadow: look.rule};
    const {focus, focusHover, textFocus, hover, pressed} = look.plates;
    return {
        'taskbar-bar-normal': {...bar, padding: pad(0), margin: pad(0), options: barOptions(look.theme)},
        'dock-bar-normal': {...bar, options: dockOptions(look.theme)},
        // The plates fill the bar: a highlight thicker than any bar.
        'appButtons-buttons-normal': {text: ink(look.text), radius: 0, padding: pad(7, 10), options: {...ICONS,
            'icon-spacing': 0, 'app-alignment': 'left', 'show-start-button-separator': false,
            'taskbar-highlight-size-enabled': true, 'taskbar-highlight-size': 352}},
        'appButtons-buttons-hover': plate(bg(hover)),
        'appButtons-buttons-pressed': plate(bg(pressed)),
        'appButtons-buttons-active': {...plate(...focus), ...look.focusText},
        'appButtons-buttons-focusedHover': {...plate(...focusHover), ...look.focusText},
        'appButtons-buttons-open': plate(bg(hover)),
        'appButtons-buttons-attention': {...plate(bg(look.call), still(look.callEdge)), ...SIGN_TEXT, options: {
            'app-attention-animation': 'none', ...spark({...look.spark, size: 3, trail: 60, glow: 0}), 'window-attention-border-width': 3}},
        'appButtons-folderIcons-normal': {options: GRID},
        'appButtons-indicators-running': {background: bg(look.indicator.running), options: {'running-indicator-style': 'solid',
            'running-indicator-position': 'top', 'running-indicator-size': 3, 'running-indicator-offset': 0,
            'running-indicator-full-length': true}},
        'appButtons-indicators-active': {background: bg(look.indicator.focused)},
        'appButtons-badges-normal': {background: bg(look.badge.fill), border: line(look.badge.edge), text: ink(look.badge.edge),
            font: bold, options: {'notification-badge-size': 140, 'notification-badge-offset-x': 6,
                'notification-badge-offset-y': -4}},
        'appButtons-progress-normal': {options: {'show-progress-bars': true, 'progress-bar-follow-indicator-colors': false,
            'progress-bar-color': rgb(look.progress.fill), 'progress-bar-track-color': rgb(look.progress.track),
            'progress-bar-track-border-width': 0, 'progress-bar-automatic-thickness': false, 'progress-bar-thickness': 4,
            'progress-bar-length': 100, 'progress-bar-corner-radius': 0, 'progress-bar-offset-y': 6}},
        'otherButtons-buttons-normal': {text: ink(look.text), radius: 0, options: TIGHT_STATUS_ICONS},
        'otherButtons-buttons-hover': plate(bg(hover)),
        'otherButtons-buttons-pressed': plate(bg(pressed)),
        'otherButtons-buttons-active': plate(...textFocus),
        'otherButtons-showDesktop-normal': {border: line(look.indicator.running), options: {'show-desktop-button-width': 12}},
        'otherButtons-showDesktop-hover': {background: bg(hover)},
        'otherButtons-showDesktop-pressed': {background: bg(pressed)},
        'appPopups-popups-normal': {...surface, padding: pad(6), options: {...FOLDER_POPUP, 'app-folder-popup-gap': 0,
            'app-folder-popup-spacing': 0, 'app-folder-popup-spacing-vertical': 0}},
        'appPopups-titles-normal': {text: ink(look.text), font: {weight: 700}, textHalign: 'left'},
        'appPopups-items-normal': {text: ink(look.text), radius: 0},
        'appPopups-items-hover': plate(bg(hover)),
        'appPopups-items-pressed': plate(bg(pressed)),
        'appPopups-items-active': plate(...focus),
        'appPopups-items-focusedHover': plate(...focusHover),
        'trayPopups-popups-normal': {...surface, options: {...TRAY_POPUP, 'tray-overflow-menu-spacing': 0,
            'tray-overflow-menu-spacing-vertical': 0}},
        'trayPopups-trayItems-normal': {text: ink(look.text), radius: 0, padding: pad(13)},
        'trayPopups-trayItems-hover': plate(bg(hover)),
        'trayPopups-trayItems-pressed': plate(bg(pressed)),
        'trayPopups-trayItems-active': plate(...textFocus),
        'windowPopups-popups-normal': {...surface, options: previewOptions(9, 12)},
        'windowPopups-miniatures-normal': {radius: 0},
        'windowPopups-cards-normal': {radius: 0},
        'windowPopups-cards-hover': plate(bg(hover)),
        'windowPopups-cards-pressed': plate(bg(pressed)),
        'windowPopups-closeButtons-normal': {background: bg(look.close), border: NO_LINE, text: ink(WHITE)},
        'windowPopups-closeButtons-hover': {background: bg([200, 38, 20])},
        'altTab-popups-normal': surface,
        'altTab-miniatures-normal': {radius: 0},
        'altTab-cards-normal': {text: ink(look.text), textHalign: 'left', textValign: 'center', padding: pad(12), radius: 0},
        'altTab-cards-hover': {...plate(...look.plates.select), shadow: look.selectRule},
        'altTab-cards-pressed': plate(bg(pressed)),
        'tooltips-tooltips-normal': {background: bg(PLATE), border: line(ACCENT, 0, 2), text: ink(WHITE), radius: 0,
            font: {weight: 600}},
    };
}

// At night the accent is a frame, and an app that calls lights up as a plate.
const darkSignal = signalStyles({
    theme: 'dark', bar: PLATE, text: WHITE, rule: shade(STEEL, 0, 0, {size: 2}),
    popup: {background: bg(PLATE), border: line(STEEL, 0, 2)},
    plates: {hover: [50, 54, 58], pressed: BLACK, focus: [bg(LIT_PLATE), line(ACCENT, 0, 4)],
        focusHover: [bg([64, 69, 74]), line(ACCENT, 0, 4)], textFocus: [bg(LIT_PLATE), line(ACCENT, 0, 2)],
        select: [bg(LIT_PLATE), line(ACCENT, 0, 4)]},
    selectRule: null,
    badge: {fill: WHITE, edge: PLATE}, indicator: {running: [150, 157, 164], focused: ACCENT},
    progress: {fill: WHITE, track: [92, 98, 104]}, close: [66, 71, 76],
    call: ACCENT, callEdge: BLACK, spark: {'color-source': 'custom', color: rgb(BLACK)},
});
// By day it is the enamel itself: the focused plate is filled and ruled in
// black, and an app that calls turns black.
const lightSignal = signalStyles({
    theme: 'light', bar: WHITE, text: PLATE, rule: shade(PLATE, 0, 0, {size: 2}),
    popup: {background: bg(WHITE), border: line(PLATE, 0, 2)},
    plates: {hover: [224, 227, 229], pressed: [196, 201, 205], focus: [bg(ACCENT)],
        focusHover: [bg(ACCENT), line(PLATE, 0, 2)], textFocus: [bg(WHITE), line(ACCENT, 0, 3)],
        select: [bg(WHITE), line(ACCENT, 0, 5)]},
    selectRule: shade(PLATE, 0, 0, {size: 2}), focusText: SIGN_TEXT,
    badge: {fill: PLATE, edge: WHITE}, indicator: {running: STEEL, focused: PLATE},
    progress: {fill: PLATE, track: [190, 195, 199]}, close: PLATE,
    call: PLATE, callEdge: ACCENT, spark: {'color-source': 'accent'},
});

// ----------------------------------------------------------------- Outline
// An instrument drawn in ink: hairline circles with clear air round the icon.
// Every running app has a ring, the focused one is an accent disc with a
// double stroke; nothing stands beneath, so the bar does not show the number
// of windows. The bar floats.

function outlineStyles({theme, stroke, paper}) {
    // The ring clears the corners of a square icon. Along the bar's thickness
    // the extension adds 5 px for the indicators, so 15 of the 20 are left.
    const air = 10, buttonAir = {top: 7, right: air, bottom: 8, left: air};
    const ring = {...FLAT, background: NO_FILL, border: line(stroke)};
    const wash = {...ring, background: bg(stroke, 88)};
    const press = {...ring, background: bg(stroke, 72)};
    const focus = {...FLAT, background: bg(ACCENT, 70), border: line(ACCENT, 0, 2)};
    const focusHover = {...focus, background: bg(ACCENT, 50)};
    const textFocus = {...focus, background: NO_FILL};
    // An app that called stays filled, twice as dense as the focused one and
    // without its ring; the name still reads on it with every accent.
    const call = {...ring, background: bg(ACCENT, 40)};
    // The spark runs along the ring, in ink: the accent would not show on the
    // fill.
    const callSpark = {'color-source': 'custom', color: rgb(stroke), size: 4, trail: 85, glow: 0};
    const surface = {...FLAT, background: bg(paper), border: line(stroke), text: ink(stroke)};
    const track = paper.map((value, index) => Math.round(value + (stroke[index] - value) * 0.3));
    return {
        'taskbar-bar-normal': {...surface, radius: 29, padding: {top: 2, right: 10, bottom: 2, left: 14},
            margin: {top: 6, right: 10, bottom: 8, left: 10}, options: barOptions(theme)},
        'dock-bar-normal': {...surface, radius: 29, options: dockOptions(theme)},
        'appButtons-buttons-normal': {text: ink(stroke), radius: 27, padding: buttonAir, options: {...ICONS, 'icon-spacing': 8,
            'taskbar-highlight-size-follow-icon': true, 'app-alignment': 'center', 'show-start-button-separator': false}},
        'appButtons-buttons-running': ring,
        'appButtons-buttons-hover': wash,
        'appButtons-buttons-pressed': press,
        'appButtons-buttons-active': focus,
        'appButtons-buttons-focusedHover': focusHover,
        'appButtons-buttons-open': wash,
        'appButtons-buttons-attention': {...call, options: {'app-attention-animation': 'wiggle',
            ...spark(callSpark), 'window-attention-border-width': 2}},
        'appButtons-folderIcons-normal': {options: GRID},
        // An indicator cannot be switched off, and one without any colour is
        // drawn in grey: a dot of 1 px at 99 % transparency is not seen.
        'appButtons-indicators-running': {background: bg(stroke, 99), options: {'running-indicator-style': 'dots',
            'running-indicator-size': 1, 'running-indicator-offset': 0}},
        'appButtons-indicators-active': {background: bg(ACCENT, 99)},
        // A solid bead on the ring, with a clear gap round it.
        'appButtons-badges-normal': {background: bg(stroke), border: NO_LINE, text: ink(paper), font: bold,
            shadow: shade(paper, 0, 0, {size: 2}), options: {'notification-badge-size': 165,
                'notification-badge-offset-x': 10, 'notification-badge-offset-y': -10}},
        // Inside the ring, under the icon.
        'appButtons-progress-normal': {options: {'show-progress-bars': true, 'progress-bar-follow-indicator-colors': false,
            'progress-bar-color': rgb(stroke), 'progress-bar-track-color': rgb(track), 'progress-bar-track-border-width': 0,
            'progress-bar-automatic-thickness': false, 'progress-bar-thickness': 3, 'progress-bar-length': 72,
            'progress-bar-offset-y': 7}},
        'otherButtons-buttons-normal': {text: ink(stroke), radius: 20, options: TIGHT_STATUS_ICONS},
        'otherButtons-buttons-hover': wash,
        'otherButtons-buttons-pressed': press,
        'otherButtons-buttons-active': textFocus,
        'otherButtons-showDesktop-normal': {border: line(stroke, 100), options: {'show-desktop-button-width': 12}},
        'otherButtons-showDesktop-hover': {background: bg(stroke, 88)},
        'appPopups-popups-normal': {...surface, radius: 38, padding: pad(10), options: {...FOLDER_POPUP,
            'app-folder-popup-gap': 10, 'app-folder-popup-spacing': 0, 'app-folder-popup-spacing-vertical': 0}},
        'appPopups-items-normal': {text: ink(stroke), radius: 27, padding: pad(air)},
        'appPopups-items-running': ring,
        'appPopups-items-hover': wash,
        'appPopups-items-pressed': press,
        'appPopups-items-active': focus,
        'appPopups-items-focusedHover': focusHover,
        'appPopups-items-attention': {...call, options: {'folder-item-attention-animation': 'wiggle',
            ...spark(callSpark, 'folder-item-attention')}},
        'trayPopups-popups-normal': {...surface, radius: 35, options: {...TRAY_POPUP, 'tray-overflow-menu-spacing': 4,
            'tray-overflow-menu-spacing-vertical': 4}},
        'trayPopups-trayItems-normal': {text: ink(stroke), radius: 22, padding: pad(12)},
        'trayPopups-trayItems-hover': wash,
        'trayPopups-trayItems-pressed': press,
        'trayPopups-trayItems-active': textFocus,
        'windowPopups-popups-normal': {...surface, radius: 24, options: previewOptions(20, 16)},
        'windowPopups-miniatures-normal': {radius: 10},
        'windowPopups-cards-hover': wash,
        'windowPopups-closeButtons-normal': {background: bg(paper), border: line(stroke), text: ink(stroke)},
        'windowPopups-closeButtons-hover': {background: bg(stroke), text: ink(paper)},
        'altTab-popups-normal': {...surface, radius: 32},
        'altTab-miniatures-normal': {radius: 10, border: line(stroke, 60)},
        'altTab-cards-normal': {text: ink(stroke), textHalign: 'left', textValign: 'center', padding: pad(14), radius: 18},
        'altTab-cards-hover': {...focus, background: bg(ACCENT, 88)},
        'altTab-cards-pressed': press,
        'tooltips-tooltips-normal': {...surface, radius: 17},
    };
}

const darkOutline = outlineStyles({theme: 'dark', stroke: [214, 230, 222], paper: [16, 24, 22]});
const lightOutline = outlineStyles({theme: 'light', stroke: [36, 42, 56], paper: WHITE});

// ----------------------------------------------------------------- Horizon
// The bar is the lit edge of the sky and the accent is the light: it stands
// along the top edge, fades into a calm neutral and blooms into the
// wallpaper. The focused app is the brightest point.

function horizonStyles(look) {
    const {hover, pressed, focus, focusHover, call} = look.tiles;
    const surface = {...look.popup, text: ink(look.text), radius: 18, highlightEffect: acrylic(80, 20)};
    const bar = {...look.bar, text: ink(look.text), highlightEffect: acrylic(80, 20)};
    return {
        'taskbar-bar-normal': {...bar, radius: 0, padding: {top: 3, right: 0, bottom: 3, left: 16}, margin: pad(0),
            options: barOptions(look.theme)},
        'dock-bar-normal': {...bar, radius: 18, options: dockOptions(look.theme)},
        'appButtons-buttons-normal': {text: ink(look.text), radius: 13, padding: pad(5), options: {...ICONS, 'icon-spacing': 6,
            'taskbar-highlight-size-follow-icon': true, 'app-alignment': 'center', 'show-start-button-separator': true}},
        'appButtons-buttons-hover': hover,
        'appButtons-buttons-pressed': pressed,
        'appButtons-buttons-active': focus,
        'appButtons-buttons-focusedHover': focusHover,
        'appButtons-buttons-open': hover,
        'appButtons-buttons-attention': {...call, options: {'app-attention-animation': 'heartbeat',
            ...spark({'color-source': 'accent', size: 9, trail: 80, glow: look.sparkGlow}),
            'window-attention-border-width': 2}},
        'appButtons-folderIcons-normal': {options: {...FAN, 'app-folder-icon-hover-motion': 'fan-out'}},
        'appButtons-indicators-running': {background: bg(look.indicator.running), options: {
            'running-indicator-style': 'rounded', 'running-indicator-size': 4, 'running-indicator-offset': 2}},
        'appButtons-indicators-active': {background: bg(look.indicator.focused)},
        'appButtons-badges-normal': {...look.badge, border: NO_LINE, font: bold, options: {'notification-badge-size': 150,
            'notification-badge-offset-x': 6, 'notification-badge-offset-y': -6}},
        'appButtons-progress-normal': {options: {'show-progress-bars': true, 'progress-bar-follow-indicator-colors': true,
            'progress-bar-track-color': rgb(look.track), 'progress-bar-automatic-thickness': false,
            'progress-bar-thickness': 4, 'progress-bar-length': 90, 'progress-bar-offset-y': 2}},
        'otherButtons-buttons-normal': {text: ink(look.text), radius: 13, options: TIGHT_STATUS_ICONS},
        'otherButtons-buttons-hover': hover,
        'otherButtons-buttons-pressed': pressed,
        'otherButtons-buttons-active': hover,
        'otherButtons-showDesktop-normal': {border: NO_LINE, options: {'show-desktop-button-width': 14}},
        'otherButtons-showDesktop-hover': {background: hover.background},
        'appPopups-popups-normal': {...surface, options: {...FOLDER_POPUP, 'app-folder-popup-gap': 12,
            'app-folder-popup-spacing': 4, 'app-folder-popup-spacing-vertical': 4}},
        'appPopups-items-normal': {text: ink(look.text), radius: 13},
        'appPopups-items-hover': hover,
        'appPopups-items-pressed': pressed,
        'appPopups-items-active': focus,
        'appPopups-items-focusedHover': focusHover,
        'trayPopups-popups-normal': {...surface, options: {...TRAY_POPUP, 'tray-overflow-menu-spacing': 2,
            'tray-overflow-menu-spacing-vertical': 2}},
        'trayPopups-trayItems-normal': {text: ink(look.text), radius: 13, padding: pad(12)},
        'trayPopups-trayItems-hover': hover,
        'trayPopups-trayItems-pressed': pressed,
        'trayPopups-trayItems-active': focus,
        'windowPopups-popups-normal': {...surface, options: previewOptions(12, 20)},
        'windowPopups-miniatures-normal': {radius: 12},
        'windowPopups-cards-hover': look.card,
        'windowPopups-closeButtons-normal': {background: bg(look.close), border: NO_LINE, text: ink(look.text)},
        'windowPopups-closeButtons-hover': {background: bg([188, 34, 40]), text: ink(WHITE)},
        'altTab-popups-normal': {...surface, radius: 22},
        'altTab-miniatures-normal': {radius: 12},
        'altTab-cards-normal': {text: ink(look.text), textHalign: 'left', textValign: 'center', padding: pad(12), radius: 16},
        'altTab-cards-hover': look.select,
        'tooltips-tooltips-normal': {...surface, glow: null, shadow: shade(ACCENT, 72, 14, {offset: 3}), radius: 12},
    };
}

const NIGHT = [12, 15, 21], HIGH_NIGHT = [30, 35, 46], MIST = [248, 250, 252], DAWN = [18, 30, 42];
const darkHorizon = horizonStyles({
    theme: 'dark', text: [244, 247, 250],
    bar: {background: bg(ACCENT, 6, [NIGHT, 3]), border: line(ACCENT), glow: shade(WHITE, 72, 3, {size: 1}),
        shadow: shade(ACCENT, 38, 50)},
    popup: {background: bg(HIGH_NIGHT, 8, [NIGHT]), border: line(ACCENT, 30), glow: shade(ACCENT, 80, 26),
        shadow: shade(ACCENT, 72, 36, {offset: 12})},
    tiles: {
        hover: {background: bg(WHITE, 88), border: line(ACCENT, 45), shadow: null, glow: shade(WHITE, 86, 3, {size: 1})},
        pressed: {background: bg(BLACK, 45), border: line(ACCENT, 45), shadow: null, glow: shade(ACCENT, 40, 14)},
        focus: {background: bg(NIGHT), border: line(ACCENT, 0, 2), shadow: shade(ACCENT, 8, 18),
            glow: shade(WHITE, 50, 4, {size: 2})},
        focusHover: {background: bg([24, 28, 36]), border: line(ACCENT, 0, 2), shadow: shade(ACCENT, 0, 24),
            glow: shade(WHITE, 40, 5, {size: 2})},
        call: {background: bg(NIGHT, 10), border: line(ACCENT, 45), shadow: shade(ACCENT, 45, 12), glow: null},
    },
    indicator: {running: [166, 175, 188], focused: WHITE}, track: [14, 16, 22], sparkGlow: 90,
    badge: {background: bg(MIST), text: ink(NIGHT), shadow: shade(BLACK, 40, 5, {offset: 2})},
    select: {background: bg(HIGH_NIGHT, 10, [NIGHT]), border: line(ACCENT, 0, 2), shadow: shade(ACCENT, 35, 20),
        glow: shade(WHITE, 55, 4, {size: 2})},
    card: {background: bg(WHITE, 90), border: line(ACCENT, 30)}, close: [48, 54, 68],
});
const lightHorizon = horizonStyles({
    theme: 'light', text: DAWN,
    bar: {background: bg(ACCENT, 5, [MIST, 1]), border: line(ACCENT), shadow: shade(ACCENT, 45, 46)},
    popup: {background: bg(WHITE, 5, [[236, 241, 246]]), border: line(ACCENT, 35), shadow: shade(ACCENT, 72, 36, {offset: 12})},
    tiles: {
        hover: {background: bg(WHITE, 30), border: line(ACCENT, 40), shadow: shade(DAWN, 80, 8, {offset: 2}), glow: null},
        pressed: {background: bg(WHITE, 55), border: line(ACCENT, 20), shadow: null, glow: shade(ACCENT, 45, 12)},
        focus: {background: bg(WHITE), border: line(ACCENT, 0, 2), shadow: shade(ACCENT, 15, 17), glow: null},
        focusHover: {background: bg(WHITE), border: line(ACCENT, 0, 2), shadow: shade(ACCENT, 0, 23), glow: null},
        call: {background: bg(WHITE), border: line(ACCENT, 40), shadow: shade(ACCENT, 50, 12), glow: null},
    },
    indicator: {running: [78, 90, 106], focused: DAWN}, track: WHITE, sparkGlow: 0,
    badge: {background: bg(DAWN), text: ink(WHITE), shadow: shade(DAWN, 70, 5, {offset: 2})},
    select: {background: bg(WHITE), border: line(ACCENT, 0, 2), shadow: shade(ACCENT, 45, 20)},
    card: {background: bg(WHITE, 25), border: line(ACCENT, 20), shadow: shade(DAWN, 80, 10, {offset: 2})}, close: WHITE,
});

// ---------------------------------------------------------------- The sets

const FAMILY_SETTINGS = {
    air: {'application-click-animation': "'squish'"},
    signal: {...hoverMotion('none'), 'application-click-animation': "'none'", 'app-folder-popup-animation': "'none'",
        'highlight-transition-duration': '90', 'taskbar-full-width-side-padding': '0',
        'tray-overflow-menu-padding': '6'},
    outline: {...hoverMotion('none'), 'application-click-animation': "'squeeze'", 'highlight-transition-duration': '180',
        'taskbar-floating': 'true',
        // A calling icon stays inside its ring.
        'window-attention-animation-zoom': '115', 'window-attention-animation-distance': '8'},
    horizon: {...hoverMotion('ripple'), 'application-click-animation': "'heartbeat'", 'highlight-transition-duration': '300',
        // The tile stays: the icon grows inside it.
        'window-attention-animation-zoom': '125',
        ...Object.fromEntries(['animate', 'app-folder-popup'].flatMap(prefix => Object.entries({
            zoom: "{'simple': 1, 'ripple': 1.15, 'magnify': 2.25}",
            travel: "{'simple': 0.3, 'ripple': 0.05, 'magnify': 0.4}",
            rotation: "{'simple': 0, 'ripple': 0, 'magnify': 0}",
            extent: "{'ripple': 3, 'magnify': 7}",
        }).map(([name, value]) => [`${prefix}-appicon-hover-animation-${name}`, value])))},
};

const set = (name, styles, family = null) => ({name, styles, settings: {...BEHAVIOUR, ...FAMILY_SETTINGS[family]}});

// In the order the preferences list them.
export const DESIGNS = Object.freeze({
    darkAcrylic: set('Dark Acrylic', acrylicStyles(darkAcrylicLook)),
    lightAcrylic: set('Light Acrylic', acrylicStyles(lightAcrylicLook)),
    airDark: set('Air Dark', darkAir, 'air'),
    airLight: set('Air Light', lightAir, 'air'),
    signalDark: set('Signal Dark', darkSignal, 'signal'),
    signalLight: set('Signal Light', lightSignal, 'signal'),
    outlineDark: set('Outline Dark', darkOutline, 'outline'),
    outlineLight: set('Outline Light', lightOutline, 'outline'),
    horizonDark: set('Horizon Dark', darkHorizon, 'horizon'),
    horizonLight: set('Horizon Light', lightHorizon, 'horizon'),
});
