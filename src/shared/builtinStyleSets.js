// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The sets that come with the extension: Midnight Glass and Midnight Glass
// Boxes in the dark panel theme and Midday Glass in the light one. Each is
// plain data, read through normalizeSet() of styles.js like a set of the
// user. Midnight Glass is the user's own tuned set; Midday Glass is the same
// set with pure black and pure white swapped in every field that is on.
// Regenerate them from a saved set instead of editing the values by hand.
// Fields a style leaves out take the values of a new style.

// Names are translated where they are shown.
const N_ = text => text;

// The parts revision the styles below are written in (styles.js).
const PARTS_REVISION = 5;

// The settings the sets carry besides their styles, as printed GVariants.
// Keys left out return to their defaults when a set is applied.
const GLASS_SETTINGS = Object.freeze({
    'animate-appicon-hover-animation-travel': "{'simple': 0.29999999999999999, 'ripple': 0.40000000000000002, 'magnify': 0.40000000000000002}",
    'animate-appicon-hover-animation-type': "'magnify'",
    'animate-appicon-hover-animation-zoom': "{'simple': 1.0, 'ripple': 1.25, 'magnify': 2.25}",
    'app-folder-hover-action': "'open-popup'",
    'app-folder-hover-duration': '200',
    'app-folder-left-click-action': "'window-action'",
    'app-folder-middle-click-action': "'kill-processes'",
    'app-folder-popup-animation': "'fade'",
    'app-folder-popup-appicon-hover-animation-extent': "{'ripple': 4, 'magnify': 2}",
    'app-folder-popup-appicon-hover-animation-travel': "{'simple': 0.5, 'ripple': 0.40000000000000002, 'magnify': 0.40000000000000002}",
    'app-folder-popup-appicon-hover-animation-type': "'magnify'",
    'app-folder-popup-appicon-hover-animation-zoom': "{'simple': 2.0, 'ripple': 1.25, 'magnify': 2.25}",
    'app-grid-close-on-empty-click': 'true',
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
    'panel-item-order': "['left-box', 'center-box', 'folder-menu', 'start-button', 'activities', 'focused-app', 'applications', 'tray-overflow', 'right-box', 'system-menu', 'clock', 'show-desktop']",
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
});

const MIDNIGHT_STYLES = {
    'taskbar-bar-normal': {
        name: N_('Panel'),
        background: {
            source: 'custom',
            transparency: 25,
        },
        blur: {
            enabled: true,
            mode: 'dynamic',
        },
        border: {
            source: 'accent',
            width: 0,
        },
        padding: {
            top: 4,
            right: 0,
            bottom: 4,
            left: 16,
        },
        options: {
            'panel-height': 45,
            'panel-height-follow-icon-size': true,
            'panel-theme-follow-system': false,
        },
    },
    'appButtons-buttons-hover': {
        name: N_('Hovered Highlight'),
        background: {
            source: 'custom',
            transparency: 85,
        },
        blur: {
            enabled: true,
            mode: 'dynamic',
        },
        border: {
            source: 'custom',
            transparency: 85,
        },
    },
    'appButtons-buttons-active': {
        name: N_('Highlight'),
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 90,
        },
        blur: {
            enabled: true,
            mode: 'dynamic',
        },
        border: {
            source: 'custom',
            transparency: 95,
        },
    },
    'appButtons-folderIcons-normal': {
        name: N_('Clear'),
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 100,
        },
        border: {
            source: 'custom',
            transparency: 100,
        },
        options: {
            'app-folder-icon-cutout': true,
            'app-folder-icon-cutout-width': 1,
            'app-folder-icon-padding': 0,
            'app-folder-icon-reorder': true,
            'app-folder-icon-style': 'fan',
        },
    },
    'otherButtons-buttons-hover': {
        name: N_('Hovered Highlight'),
        background: {
            source: 'custom',
            transparency: 85,
        },
        blur: {
            enabled: true,
            mode: 'dynamic',
        },
        border: {
            source: 'custom',
            transparency: 85,
        },
    },
    'otherButtons-buttons-pressed': {
        name: N_('Hovered Highlight'),
        background: {
            source: 'custom',
            transparency: 75,
        },
        blur: {
            enabled: true,
            mode: 'dynamic',
        },
        border: {
            source: 'custom',
            transparency: 85,
        },
    },
    'appPopups-popups-normal': {
        name: N_('Popup'),
        background: {
            source: 'custom',
            transparency: 65,
        },
        blur: {
            enabled: true,
            mode: 'dynamic',
        },
        border: {
            source: 'custom',
            transparency: 85,
        },
        options: {
            'app-folder-popup-columns': 3,
            'app-folder-popup-gap': -12,
            'app-folder-popup-show-app-names': false,
            'app-folder-popup-show-folder-name': false,
        },
    },
    'appPopups-items-hover': {
        name: N_('Hovered Highlight'),
        background: {
            source: 'custom',
            transparency: 85,
        },
        blur: {
            enabled: true,
            mode: 'dynamic',
        },
        border: {
            source: 'custom',
            transparency: 85,
        },
    },
    'appPopups-items-pressed': {
        name: N_('Hovered Highlight'),
        background: {
            source: 'custom',
            transparency: 85,
        },
        blur: {
            enabled: true,
            mode: 'dynamic',
        },
        border: {
            source: 'custom',
            transparency: 85,
        },
    },
    'appPopups-items-active': {
        name: N_('Highlight'),
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 90,
        },
        blur: {
            enabled: true,
            mode: 'dynamic',
        },
        border: {
            source: 'custom',
            transparency: 95,
        },
    },
    'windowPopups-popups-normal': {
        name: N_('Popup'),
        background: {
            source: 'custom',
            transparency: 65,
        },
        blur: {
            enabled: true,
            mode: 'dynamic',
        },
        border: {
            source: 'custom',
            transparency: 85,
        },
        options: {
            'window-preview-enhanced-style': true,
            'window-preview-offset': -16,
            'window-preview-offset-enabled': true,
            'window-preview-spacing': 33,
        },
    },
    'windowPopups-cards-hover': {
        name: N_('Highlight'),
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 90,
        },
        blur: {
            enabled: true,
            mode: 'dynamic',
        },
        border: {
            source: 'custom',
            transparency: 95,
        },
    },
    'tooltips-tooltips-normal': {
        name: N_('Popup'),
        background: {
            source: 'custom',
            transparency: 65,
        },
        blur: {
            enabled: true,
            mode: 'dynamic',
        },
        border: {
            source: 'custom',
            transparency: 85,
        },
        radius: 12,
    },
    'appButtons-badges-normal': {
        name: N_('Badge'),
        background: {
            source: 'custom',
            color: 'rgb(224,27,36)',
            gradient: {
                enabled: true,
                color: 'rgb(122,0,16)',
            },
        },
        border: {
            source: 'custom',
        },
        font: {
            family: 'Sans',
            weight: 700,
        },
        options: {
            'notification-badge-size': 150,
        },
    },
    'appButtons-indicators-running': {
        name: N_('Icon color'),
        background: {
            source: 'dominant',
            color: 'rgb(255,255,255)',
        },
        options: {
            'running-indicator-offset': 2,
            'running-indicator-size': 5,
            'running-indicator-style': 'dots',
        },
    },
    'appButtons-indicators-active': {
        name: N_('Icon color'),
        background: {
            source: 'dominant',
            color: 'rgb(255,255,255)',
        },
    },
    'appButtons-buttons-normal': {
        options: {
            'classic-highlight-appicon-hover-opacity': 95,
            'classic-highlight-appicon-pressed-opacity': 140,
            'dock-min-icon-size': 24,
            'icon-spacing': 8,
            'show-start-button-separator': true,
            'glass-focus-highlight-opacity': 100,
            'taskbar-highlight-style': 'none',
        },
    },
    'otherButtons-buttons-normal': {
        options: {
            'quick-settings-icon-spacing': -1,
        },
    },
    'appButtons-progress-normal': {
        options: {
            'show-progress-bars': true,
            'progress-bar-fill-border-color': '',
        },
    },
    'otherButtons-showDesktop-normal': {
        name: N_('Clear'),
        border: {
            source: 'custom',
            transparency: 100,
        },
        options: {
            'show-desktop-button-width': 16,
        },
    },
    'altTab-popups-normal': {
        name: N_('Popup'),
        background: {
            source: 'custom',
            transparency: 65,
        },
        blur: {
            enabled: true,
            mode: 'dynamic',
        },
        border: {
            source: 'custom',
            transparency: 85,
        },
    },
    'altTab-cards-hover': {
        name: N_('Highlight'),
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 90,
        },
        blur: {
            enabled: true,
            mode: 'dynamic',
        },
        border: {
            source: 'custom',
            transparency: 85,
        },
    },
    'dock-bar-normal': {
        name: N_('Panel'),
        background: {
            source: 'custom',
            transparency: 25,
        },
        blur: {
            enabled: true,
            mode: 'dynamic',
        },
        border: {
            source: 'accent',
            width: 0,
        },
    },
    'otherButtons-showDesktop-hover': {
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 90,
        },
    },
    'otherButtons-showDesktop-pressed': {
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 85,
        },
    },
    'otherButtons-showDesktop-active': {
        background: {
            source: 'custom',
            transparency: 100,
        },
    },
    'appButtons-buttons-pressed': {
        background: {
            source: 'custom',
            transparency: 70,
        },
    },
    'otherButtons-buttons-active': {
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 90,
        },
        blur: {
            enabled: true,
        },
        border: {
            source: 'custom',
            transparency: 85,
        },
    },
    'appButtons-buttons-attention': {
        name: N_('Attention'),
        background: {
            source: 'dominant',
            color: 'rgb(255,255,255)',
            transparency: 70,
        },
        blur: {
            enabled: true,
            mode: 'dynamic',
        },
        border: {
            source: 'dominant',
            transparency: 80,
        },
        options: {
            'window-attention-spark-color': '',
        },
        glow: {
            color: 'rgb(255,255,255)',
            transparency: 40,
            size: 1,
            spread: 12,
            offset: 0,
            angle: 180,
        },
    },
    'trayPopups-trayItems-normal': {
        padding: {
            top: 8,
            right: 8,
            bottom: 8,
            left: 8,
        },
    },
    'trayPopups-trayItems-hover': {
        background: {
            source: 'custom',
            transparency: 74,
        },
        border: {
            source: 'custom',
            transparency: 85,
        },
    },
    'trayPopups-trayItems-active': {},
    'trayPopups-trayItems-pressed': {
        background: {
            source: 'custom',
            transparency: 75,
        },
        border: {
            source: 'custom',
            transparency: 85,
        },
    },
    'trayPopups-popups-normal': {
        name: N_('Popup'),
        background: {
            source: 'custom',
            transparency: 65,
        },
        blur: {
            enabled: true,
            mode: 'dynamic',
        },
        border: {
            source: 'custom',
            transparency: 85,
        },
        options: {
            'tray-overflow-menu-icon-size': 16,
            'tray-overflow-menu-spacing': 2,
            'tray-overflow-menu-spacing-vertical': -1,
        },
    },
    'altTab-titles-normal': {
        font: {
            weight: 200,
        },
    },
    'altTab-titles-hover': {
        font: {
            weight: 200,
        },
        inherit: ['background', 'blur', 'border', 'text', 'textAlign', 'radius', 'padding', 'margin', 'shadow', 'glow', 'iconShadow', 'textShadow'],
    },
    'altTab-titles-pressed': {
        font: {
            weight: 200,
        },
        inherit: ['background', 'blur', 'border', 'text', 'textAlign', 'radius', 'padding', 'margin', 'shadow', 'glow', 'iconShadow', 'textShadow'],
    },
    'altTab-titles-attention': {
        font: {
            weight: 200,
        },
        inherit: ['background', 'blur', 'border', 'text', 'textAlign', 'radius', 'padding', 'margin', 'shadow', 'glow', 'iconShadow', 'textShadow'],
    },
};

const MIDDAY_STYLES = {
    'taskbar-bar-normal': {
        name: N_('Panel'),
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 25,
        },
        blur: {
            enabled: true,
            mode: 'dynamic',
        },
        border: {
            source: 'accent',
            width: 0,
        },
        padding: {
            top: 4,
            right: 0,
            bottom: 4,
            left: 16,
        },
        options: {
            'panel-height': 45,
            'panel-height-follow-icon-size': true,
            'panel-theme-follow-system': false,
            'panel-theme': 'light',
        },
    },
    'appButtons-buttons-hover': {
        name: N_('Hovered Highlight'),
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 85,
        },
        blur: {
            enabled: true,
            mode: 'dynamic',
        },
        border: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 85,
        },
    },
    'appButtons-buttons-active': {
        name: N_('Highlight'),
        background: {
            source: 'custom',
            transparency: 90,
        },
        blur: {
            enabled: true,
            mode: 'dynamic',
        },
        border: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 95,
        },
    },
    'appButtons-folderIcons-normal': {
        name: N_('Clear'),
        background: {
            source: 'custom',
            transparency: 100,
        },
        border: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 100,
        },
        options: {
            'app-folder-icon-cutout': true,
            'app-folder-icon-cutout-width': 1,
            'app-folder-icon-padding': 0,
            'app-folder-icon-reorder': true,
            'app-folder-icon-style': 'fan',
        },
    },
    'otherButtons-buttons-hover': {
        name: N_('Hovered Highlight'),
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 85,
        },
        blur: {
            enabled: true,
            mode: 'dynamic',
        },
        border: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 85,
        },
    },
    'otherButtons-buttons-pressed': {
        name: N_('Hovered Highlight'),
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 75,
        },
        blur: {
            enabled: true,
            mode: 'dynamic',
        },
        border: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 85,
        },
    },
    'appPopups-popups-normal': {
        name: N_('Popup'),
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 65,
        },
        blur: {
            enabled: true,
            mode: 'dynamic',
        },
        border: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 85,
        },
        options: {
            'app-folder-popup-columns': 3,
            'app-folder-popup-gap': -12,
            'app-folder-popup-show-app-names': false,
            'app-folder-popup-show-folder-name': false,
        },
    },
    'appPopups-items-hover': {
        name: N_('Hovered Highlight'),
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 85,
        },
        blur: {
            enabled: true,
            mode: 'dynamic',
        },
        border: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 85,
        },
    },
    'appPopups-items-pressed': {
        name: N_('Hovered Highlight'),
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 85,
        },
        blur: {
            enabled: true,
            mode: 'dynamic',
        },
        border: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 85,
        },
    },
    'appPopups-items-active': {
        name: N_('Highlight'),
        background: {
            source: 'custom',
            transparency: 90,
        },
        blur: {
            enabled: true,
            mode: 'dynamic',
        },
        border: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 95,
        },
    },
    'windowPopups-popups-normal': {
        name: N_('Popup'),
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 65,
        },
        blur: {
            enabled: true,
            mode: 'dynamic',
        },
        border: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 85,
        },
        options: {
            'window-preview-enhanced-style': true,
            'window-preview-offset': -16,
            'window-preview-offset-enabled': true,
            'window-preview-spacing': 33,
        },
    },
    'windowPopups-cards-hover': {
        name: N_('Highlight'),
        background: {
            source: 'custom',
            transparency: 90,
        },
        blur: {
            enabled: true,
            mode: 'dynamic',
        },
        border: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 95,
        },
    },
    'tooltips-tooltips-normal': {
        name: N_('Popup'),
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 65,
        },
        blur: {
            enabled: true,
            mode: 'dynamic',
        },
        border: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 85,
        },
        radius: 12,
    },
    'appButtons-badges-normal': {
        name: N_('Badge'),
        background: {
            source: 'custom',
            color: 'rgb(224,27,36)',
            gradient: {
                enabled: true,
                color: 'rgb(122,0,16)',
            },
        },
        border: {
            source: 'custom',
            color: 'rgb(0,0,0)',
        },
        font: {
            family: 'Sans',
            weight: 700,
        },
        options: {
            'notification-badge-size': 150,
        },
    },
    'appButtons-indicators-running': {
        name: N_('Icon color'),
        background: {
            source: 'dominant',
            color: 'rgb(255,255,255)',
        },
        options: {
            'running-indicator-offset': 2,
            'running-indicator-size': 5,
            'running-indicator-style': 'dots',
        },
    },
    'appButtons-indicators-active': {
        name: N_('Icon color'),
        background: {
            source: 'dominant',
            color: 'rgb(255,255,255)',
        },
    },
    'appButtons-buttons-normal': {
        options: {
            'classic-highlight-appicon-hover-opacity': 95,
            'classic-highlight-appicon-pressed-opacity': 140,
            'dock-min-icon-size': 24,
            'icon-spacing': 8,
            'show-start-button-separator': true,
            'glass-focus-highlight-opacity': 100,
            'taskbar-highlight-style': 'none',
        },
    },
    'otherButtons-buttons-normal': {
        options: {
            'quick-settings-icon-spacing': -1,
        },
    },
    'appButtons-progress-normal': {
        options: {
            'show-progress-bars': true,
            'progress-bar-fill-border-color': '',
        },
    },
    'otherButtons-showDesktop-normal': {
        name: N_('Clear'),
        border: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 100,
        },
        options: {
            'show-desktop-button-width': 16,
        },
    },
    'altTab-popups-normal': {
        name: N_('Popup'),
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 65,
        },
        blur: {
            enabled: true,
            mode: 'dynamic',
        },
        border: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 85,
        },
    },
    'altTab-cards-hover': {
        name: N_('Highlight'),
        background: {
            source: 'custom',
            transparency: 90,
        },
        blur: {
            enabled: true,
            mode: 'dynamic',
        },
        border: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 85,
        },
    },
    'dock-bar-normal': {
        name: N_('Panel'),
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 25,
        },
        blur: {
            enabled: true,
            mode: 'dynamic',
        },
        border: {
            source: 'accent',
            width: 0,
        },
        options: {
            'dock-panel-theme': 'light',
            'dock-panel-theme-follow-system': false,
        },
    },
    'otherButtons-showDesktop-hover': {
        background: {
            source: 'custom',
            transparency: 90,
        },
    },
    'otherButtons-showDesktop-pressed': {
        background: {
            source: 'custom',
            transparency: 85,
        },
    },
    'otherButtons-showDesktop-active': {
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 100,
        },
    },
    'appButtons-buttons-pressed': {
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 70,
        },
    },
    'otherButtons-buttons-active': {
        background: {
            source: 'custom',
            transparency: 90,
        },
        blur: {
            enabled: true,
        },
        border: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 85,
        },
    },
    'appButtons-buttons-attention': {
        name: N_('Attention'),
        background: {
            source: 'dominant',
            color: 'rgb(255,255,255)',
            transparency: 70,
        },
        blur: {
            enabled: true,
            mode: 'dynamic',
        },
        border: {
            source: 'dominant',
            transparency: 80,
        },
        options: {
            'window-attention-spark-color': '',
        },
        glow: {
            color: 'rgb(0,0,0)',
            transparency: 40,
            size: 1,
            spread: 12,
            offset: 0,
            angle: 180,
        },
    },
    'trayPopups-trayItems-normal': {
        padding: {
            top: 8,
            right: 8,
            bottom: 8,
            left: 8,
        },
    },
    'trayPopups-trayItems-hover': {
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 74,
        },
        border: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 85,
        },
    },
    'trayPopups-trayItems-active': {},
    'trayPopups-trayItems-pressed': {
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 75,
        },
        border: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 85,
        },
    },
    'trayPopups-popups-normal': {
        name: N_('Popup'),
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 65,
        },
        blur: {
            enabled: true,
            mode: 'dynamic',
        },
        border: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 85,
        },
        options: {
            'tray-overflow-menu-icon-size': 16,
            'tray-overflow-menu-spacing': 2,
            'tray-overflow-menu-spacing-vertical': -1,
        },
    },
    'altTab-titles-normal': {
        font: {
            weight: 200,
        },
    },
    'altTab-titles-hover': {
        font: {
            weight: 200,
        },
        inherit: ['background', 'blur', 'border', 'text', 'textAlign', 'radius', 'padding', 'margin', 'shadow', 'glow', 'iconShadow', 'textShadow'],
    },
    'altTab-titles-pressed': {
        font: {
            weight: 200,
        },
        inherit: ['background', 'blur', 'border', 'text', 'textAlign', 'radius', 'padding', 'margin', 'shadow', 'glow', 'iconShadow', 'textShadow'],
    },
    'altTab-titles-attention': {
        font: {
            weight: 200,
        },
        inherit: ['background', 'blur', 'border', 'text', 'textAlign', 'radius', 'padding', 'margin', 'shadow', 'glow', 'iconShadow', 'textShadow'],
    },
};

const MIDNIGHT = {
    name: N_('Midnight Glass'),
    partsRevision: PARTS_REVISION,
    styles: MIDNIGHT_STYLES,
    settings: GLASS_SETTINGS,
};

const MIDNIGHT_BOXES = {
    ...MIDNIGHT,
    name: N_('Midnight Glass Boxes'),
};

const MIDDAY = {
    name: N_('Midday Glass'),
    partsRevision: PARTS_REVISION,
    styles: MIDDAY_STYLES,
    settings: GLASS_SETTINGS,
};

export const BUILTIN_SETS = Object.freeze({
    midnight: MIDNIGHT,
    midnightBoxes: MIDNIGHT_BOXES,
    midday: MIDDAY,
});
