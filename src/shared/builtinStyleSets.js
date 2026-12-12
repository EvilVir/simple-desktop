// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The settings of the glass sets, besides their styles: every carried key
// whose value differs from its default, as a printed GVariant. Keys left out
// return to their defaults when a set is applied.
const GLASS_SETTINGS = Object.freeze({
    'animate-appicon-hover-animation-travel': "{'simple': 0.29999999999999999, 'ripple': 0.40000000000000002, 'magnify': 0.40000000000000002}",
    'animate-appicon-hover-animation-type': "'magnify'",
    'animate-appicon-hover-animation-zoom': "{'simple': 1.0, 'ripple': 1.25, 'magnify': 2.25}",
    'app-folder-hover-action': "'open-popup'",
    'app-folder-hover-duration': '200',
    'app-folder-icon-cutout': 'true',
    'app-folder-icon-cutout-width': '1.0',
    'app-folder-icon-padding': '0',
    'app-folder-icon-reorder': 'true',
    'app-folder-icon-style': "'fan'",
    'app-folder-left-click-action': "'window-action'",
    'app-folder-middle-click-action': "'kill-processes'",
    'app-folder-popup-animation': "'fade'",
    'app-folder-popup-columns': '3',
    'app-folder-popup-gap': '-12',
    'app-folder-popup-hover-lift': '24',
    'app-folder-popup-hover-lift-enabled': 'true',
    'app-folder-popup-hover-zoom': '200',
    'app-folder-popup-show-app-names': 'false',
    'app-folder-popup-show-folder-name': 'false',
    'app-grid-pinned-apps-mode': "'folders'",
    'app-menu-app-details-enabled': 'false',
    'app-menu-kill-process-enabled': 'true',
    'app-menu-window-management-enabled': 'true',
    'application-click-action': "'toggle-windows'",
    'application-click-animation': "'jump'",
    'classic-highlight-appicon-hover-opacity': '95',
    'classic-highlight-appicon-pressed-opacity': '140',
    'clock-style': "'gnome'",
    'dock-min-icon-size': '24',
    'grid-alt-tab-enabled': 'false',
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
    'icon-edge-padding': '8',
    'icon-spacing': '8',
    'isolate-monitors': 'true',
    'isolate-workspaces': 'true',
    'match-icon-color': 'true',
    'middle-click-action': "'kill-process'",
    'notification-badge-custom-font-enabled': 'true',
    'notification-badge-gradient-angle': '180',
    'notification-badge-gradient-midpoint': '50',
    'notification-badge-gradient-color': "'rgb(122,0,16)'",
    'notification-badge-gradient-enabled': 'true',
    'notification-badge-size': '150',
    'panel-button-padding': '8',
    'panel-height': '45',
    'panel-height-follow-icon-size': 'true',
    'panel-item-order': "['left-box', 'center-box', 'folder-menu', 'start-button', 'activities', 'focused-app', 'applications', 'tray-overflow', 'right-box', 'system-menu', 'clock', 'show-desktop']",
    'panel-show-in-app-grid': 'false',
    'panel-show-in-overview': 'false',
    'panel-theme-follow-system': 'false',
    'peek-mode-opacity': '0',
    'quick-settings-icon-spacing': '0',
    'running-indicator-offset': '2',
    'running-indicator-size': '5',
    'running-indicator-style': "'dots'",
    'scroll-icon-action': "'cycle-windows'",
    'shift-middle-click-action': "'kill-process'",
    'show-desktop-button-invisible': 'true',
    'show-desktop-button-width': '1',
    'show-desktop-peek': 'true',
    'show-desktop-peek-delay': '150',
    'show-pinned-app-separator': 'true',
    'show-progress-bars': 'true',
    'show-start-button-separator': 'true',
    'start-button-follow-app-alignment': 'false',
    'taskbar-full-width-side-padding': '8',
    'window-attention-action': "'mark'",
    'window-attention-animate-highlight': 'false',
    'window-attention-animation-distance': '24',
    'window-attention-animation-zoom': '150',
    'window-attention-highlight-effect': "'border'",
    'window-preview-enhanced-style': 'true',
    'window-preview-media-controls-enabled': 'true',
    'window-preview-offset': '-16',
    'window-preview-offset-enabled': 'true',
    'windows-start-menu-enabled': 'false',
});

// Names are translated where they are shown.
const N_ = text => text;

// The sets that come with the extension. Each is plain data, read through
// normalizeSet() of styles.js like a set of the user.

const WHITE = 'rgb(255,255,255)';
const BLACK = 'rgb(0,0,0)';

function background(source, color, transparency) {
    return {source, color, transparency, gradient: {enabled: false}};
}

function border(color, transparency, width = 1) {
    return {source: 'custom', color, width, transparency};
}

const THEME_BORDER = {source: 'theme', color: WHITE, width: 1, transparency: 0};
const THEME_TEXT = {source: 'theme', color: WHITE, transparency: 0};
const NO_BLUR = {enabled: false, radius: 30, mode: 'static'};
const GLASS_BLUR = {enabled: true, radius: 30, mode: 'dynamic'};

function style(name, fields) {
    return {
        name,
        background: background('theme', BLACK, 0),
        blur: NO_BLUR,
        border: THEME_BORDER,
        text: THEME_TEXT,
        font: {},
        ...fields,
    };
}

function set(name, styles, elements, settings) {
    return {name, styles, order: Object.keys(styles), elements, settings};
}

// The look of a fresh install, in the dark or the light panel theme. Only
// the elements whose original look a style can hold use one.
function defaultSet(name, theme) {
    const dark = theme === 'dark';
    const panel = style(N_('Panel'), {background: background('theme', BLACK, 20)});
    const styles = {
        panel,
        // The Dock has a border in the dark theme.
        dock: dark ? {...panel, name: N_('Dock'), border: border(WHITE, 80)} : panel,
        highlight: style(N_('Highlight'), {
            background: background('theme', BLACK, dark ? 90 : 91),
            blur: {...NO_BLUR, radius: 12},
        }),
        plain: style(N_('Plain'), {}),
    };
    if (!dark)
        delete styles.dock;
    return set(name, styles, {
        taskbar: 'panel',
        dock: dark ? 'dock' : 'panel',
        highlight: 'highlight',
        defaultPanelHighlight: 'highlight',
        appLabels: 'plain',
        defaultPanelAppLabels: 'plain',
        attention: 'plain',
        showDesktop: 'plain',
    }, {
        'panel-theme-follow-system': 'false',
        'panel-theme': `'${theme}'`,
        'dock-panel-theme': `'${theme}'`,
    });
}

// A glass set: blurred panels and popups, see-through highlights and clear
// icon backgrounds. The system and clock menus keep the look of the system.
function glassSet(name, {surface, text, theme}) {
    const textStyle = text ? {source: 'custom', color: text, transparency: 0} : THEME_TEXT;
    const styles = {
        panel: style(N_('Panel'), {
            background: background('custom', surface, 30),
            blur: GLASS_BLUR,
            text: textStyle,
        }),
        popup: style(N_('Popup'), {
            background: background('custom', surface, 90),
            blur: GLASS_BLUR,
            border: border(WHITE, 85),
            text: textStyle,
        }),
        highlight: style(N_('Highlight'), {
            background: background('custom', WHITE, 90),
            blur: GLASS_BLUR,
            border: border(WHITE, 85),
            text: textStyle,
        }),
        hover: style(N_('Hovered Highlight'), {
            background: background('custom', WHITE, 85),
            blur: GLASS_BLUR,
            border: border(WHITE, 80),
            text: textStyle,
        }),
        clear: style(N_('Clear'), {
            background: background('custom', WHITE, 100),
            border: border(WHITE, 100),
        }),
        ...text ? {text: style(N_('Text'), {text: textStyle})} : {},
    };
    const elements = {
        taskbar: 'panel',
        dock: 'panel',
        highlight: 'highlight',
        highlightHover: 'hover',
        defaultPanelHighlight: 'highlight',
        defaultPanelHighlightHover: 'hover',
        previewHighlight: 'highlight',
        gridAltTabHighlight: 'highlight',
        startButtonHighlight: 'highlight',
        startButtonHighlightHover: 'hover',
        trayHighlight: 'highlight',
        trayHighlightHover: 'hover',
        folderPopupHighlight: 'highlight',
        folderPopupHighlightHover: 'hover',
        trayItemHover: 'hover',
        trayItemPressed: 'hover',
        trayItemOpenHover: 'hover',
        trayItemOpenPressed: 'hover',
        folderMenuHighlight: 'highlight',
        folderMenuHighlightHover: 'hover',
        folderPopupPopup: 'popup',
        trayPopup: 'popup',
        previewPopup: 'popup',
        tooltipPopup: 'popup',
        gridAltTabPopup: 'popup',
        folderIcon: 'clear',
    };
    if (text) {
        elements.appLabels = 'text';
        elements.defaultPanelAppLabels = 'text';
    }
    return set(name, styles, elements, {
        ...GLASS_SETTINGS,
        'panel-theme': `'${theme}'`,
        'dock-panel-theme': `'${theme}'`,
    });
}

export const BUILTIN_SETS = Object.freeze({
    defaultLight: defaultSet(N_('Default Light'), 'light'),
    defaultDark: defaultSet(N_('Default Dark'), 'dark'),
    midnight: glassSet(N_('Midnight Glass'), {surface: BLACK, text: null, theme: 'dark'}),
    noon: glassSet(N_('Noon Glass'), {surface: WHITE, text: BLACK, theme: 'light'}),
});
