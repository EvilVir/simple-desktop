// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The sets that come with the extension: Dark Acrylic in the dark panel
// theme and Light Acrylic in the light one. Each is plain data, read
// through normalizeSet() of styles.js like a set of the user. Dark Acrylic
// is the user's own tuned set with every surface effect turned into
// Acrylic without grain, Acrylic instead of the blur of every place
// that draws a surface effect and the changes of builtinSetUpgrade.js; Light
// Acrylic is Dark Acrylic with the HSL lightness of every colour but the
// shadows' mirrored and text that reaches WCAG 4.5:1 over its
// backgrounds. Regenerate them with tools/generate-builtin-sets.js
// instead of editing the values by hand.
// Fields a style leaves out take the values of a new style.

// Names are translated where they are shown.
const N_ = text => text;

// The parts revision the styles below are written in (styles.js).
const PARTS_REVISION = 10;

// The settings the sets carry besides their styles, as printed GVariants.
// Keys left out return to their defaults when a set is applied.
const ACRYLIC_SETTINGS = Object.freeze({
    'animate-appicon-hover-animation-travel': "{'simple': 0.29999999999999999, 'ripple': 0.40000000000000002, 'magnify': 0.40000000000000002}",
    'animate-appicon-hover-animation-type': "'magnify'",
    'animate-appicon-hover-animation-zoom': "{'simple': 1.0, 'ripple': 1.25, 'magnify': 2.25}",
    'app-folder-hover-action': "'open-popup'",
    'app-folder-hover-duration': '200',
    'app-folder-left-click-action': "'window-action'",
    'app-folder-middle-click-action': "'kill-processes'",
    'app-folder-popup-animation': "'fade'",
    'app-folder-popup-appicon-hover-animation-duration': "{'simple': uint32 140, 'ripple': 130, 'magnify': 163}",
    'app-folder-popup-appicon-hover-animation-travel': "{'simple': 0.5, 'ripple': 0.40000000000000002, 'magnify': 0.40000000000000002}",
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

const DARK_STYLES = {
    'taskbar-bar-normal': {
        name: N_('Panel'),
        background: {
            source: 'custom',
            transparency: 25,
        },
        border: {
            source: 'custom',
            transparency: 85,
        },
        radius: 12,
        padding: {
            top: 4,
            right: 0,
            bottom: 4,
            left: 16,
        },
        margin: {
            top: 1,
            right: 1,
            bottom: 1,
            left: 1,
        },
        options: {
            'panel-height': 45,
            'panel-height-follow-icon-size': true,
            'panel-theme-follow-system': false,
        },
        shadow: {
            color: 'rgb(0,0,0)',
            transparency: 65,
            size: 0,
            spread: 16,
            offset: 0,
            angle: 180,
        },
        highlightEffect: {
            id: 'acrylic',
            options: {
                blurStrength: 60,
                luminosity: 60,
                grain: 0,
            },
        },
    },
    'dock-bar-normal': {
        name: N_('Panel'),
        background: {
            source: 'custom',
            transparency: 25,
        },
        border: {
            source: 'accent',
            width: 0,
        },
        highlightEffect: {
            id: 'acrylic',
            options: {
                blurStrength: 60,
                luminosity: 60,
                grain: 0,
            },
        },
    },
    'appButtons-buttons-normal': {
        padding: {
            top: 4,
            right: 4,
            bottom: 4,
            left: 4,
        },
        options: {
            'dock-min-icon-size': 24,
            'icon-spacing': 8,
            'show-start-button-separator': true,
            'app-alignment': 'center',
            'icon-size': 34,
            'normalize-icon-sizes': true,
        },
    },
    'appButtons-buttons-running': {
        inherit: ['background', 'blur', 'text', 'font', 'textAlign', 'radius', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow'],
    },
    'appButtons-buttons-hover': {
        name: N_('Hovered Highlight'),
        border: {
            source: 'custom',
            transparency: 85,
        },
        highlightEffect: {
            id: 'acrylic',
            options: {
                blurStrength: 60,
                luminosity: 100,
                grain: 0,
            },
        },
        inherit: ['background', 'padding'],
    },
    'appButtons-buttons-pressed': {
        background: {
            source: 'custom',
            transparency: 70,
        },
        inherit: ['blur', 'border', 'padding', 'highlightEffect'],
    },
    'appButtons-buttons-active': {
        name: N_('Highlight'),
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 90,
        },
        border: {
            source: 'custom',
            transparency: 95,
        },
        highlightEffect: {
            id: 'acrylic',
            options: {
                blurStrength: 60,
                luminosity: 100,
                grain: 0,
            },
        },
        inherit: ['padding'],
    },
    'appButtons-buttons-attention': {
        name: N_('Attention'),
        border: {
            source: 'custom',
            transparency: 85,
        },
        options: {
            'window-attention-spark-color': 'rgb(255,255,255)',
            'app-attention-animation': 'hop',
            'window-attention-spark-enabled': true,
            'window-attention-spark-trail': 100,
        },
        inherit: ['background', 'blur', 'padding', 'glow'],
    },
    'appButtons-folderIcons-normal': {
        name: N_('Clear'),
        options: {
            'app-folder-icon-cutout': true,
            'app-folder-icon-cutout-width': 1,
            'app-folder-icon-padding': 0,
            'app-folder-icon-reorder': true,
            'app-folder-icon-style': 'fan',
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
            color: 'rgb(154,153,150)',
        },
        font: {
            family: 'Sans',
            weight: 700,
        },
        options: {
            'notification-badge-size': 150,
            'notification-badge-offset-x': 6,
            'notification-badge-offset-y': -10,
        },
    },
    'appButtons-progress-normal': {
        options: {
            'show-progress-bars': true,
            'progress-bar-fill-border-color': '',
            'progress-bar-track-color': '',
            'progress-bar-corner-radius': -1,
        },
    },
    'otherButtons-buttons-normal': {
        options: {
            'quick-settings-icon-spacing': -1,
        },
    },
    'otherButtons-buttons-hover': {
        name: N_('Hovered Highlight'),
        background: {
            source: 'custom',
            transparency: 85,
        },
        border: {
            source: 'custom',
            transparency: 85,
        },
        highlightEffect: {
            id: 'acrylic',
            options: {
                blurStrength: 60,
                luminosity: 60,
                grain: 0,
            },
        },
        inherit: ['radius', 'padding', 'iconSize', 'shadow', 'glow', 'iconShadow'],
    },
    'otherButtons-buttons-pressed': {
        name: N_('Hovered Highlight'),
        background: {
            source: 'custom',
            transparency: 19,
        },
        inherit: ['blur', 'border', 'font', 'textAlign', 'radius', 'padding', 'iconSize', 'shadow', 'glow', 'iconShadow', 'highlightEffect'],
    },
    'otherButtons-buttons-active': {
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 90,
        },
        inherit: ['blur', 'border', 'text', 'font', 'textAlign', 'radius', 'padding', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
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
    'otherButtons-showDesktop-hover': {
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 90,
        },
        inherit: ['border'],
    },
    'otherButtons-showDesktop-pressed': {
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 85,
        },
        inherit: ['border'],
    },
    'otherButtons-showDesktop-active': {
        background: {
            source: 'custom',
            transparency: 100,
        },
        inherit: ['border'],
    },
    'appPopups-popups-normal': {
        name: N_('Popup'),
        background: {
            source: 'custom',
            transparency: 65,
        },
        border: {
            source: 'custom',
            transparency: 85,
        },
        options: {
            'app-folder-popup-columns': 3,
            'app-folder-popup-gap': -14,
            'app-folder-popup-show-app-names': false,
            'app-folder-popup-show-folder-name': false,
            'app-folder-popup-normalize-icon-sizes': true,
        },
        highlightEffect: {
            id: 'acrylic',
            options: {
                blurStrength: 60,
                luminosity: 60,
                grain: 0,
            },
        },
    },
    'appPopups-items-hover': {
        name: N_('Hovered Highlight'),
        background: {
            source: 'custom',
            transparency: 85,
        },
        border: {
            source: 'custom',
            transparency: 85,
        },
        highlightEffect: {
            id: 'acrylic',
            options: {
                blurStrength: 60,
                luminosity: 60,
                grain: 0,
            },
        },
        inherit: ['radius', 'shadow', 'glow', 'iconShadow'],
    },
    'appPopups-items-pressed': {
        name: N_('Hovered Highlight'),
        background: {
            source: 'custom',
            transparency: 85,
        },
        border: {
            source: 'custom',
            transparency: 85,
        },
        highlightEffect: {
            id: 'acrylic',
            options: {
                blurStrength: 60,
                luminosity: 60,
                grain: 0,
            },
        },
        inherit: ['blur', 'radius'],
    },
    'appPopups-items-active': {
        name: N_('Highlight'),
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 90,
        },
        border: {
            source: 'custom',
            transparency: 95,
        },
        highlightEffect: {
            id: 'acrylic',
            options: {
                blurStrength: 60,
                luminosity: 60,
                grain: 0,
            },
        },
    },
    'trayPopups-popups-normal': {
        name: N_('Popup'),
        background: {
            source: 'custom',
            transparency: 65,
        },
        border: {
            source: 'custom',
            transparency: 85,
        },
        options: {
            'tray-overflow-menu-icon-size': 20,
            'tray-overflow-menu-spacing': 2,
            'tray-overflow-menu-spacing-vertical': -1,
            'tray-overflow-menu-normalize-icon-sizes': true,
        },
        highlightEffect: {
            id: 'acrylic',
            options: {
                blurStrength: 60,
                luminosity: 60,
                grain: 0,
            },
        },
    },
    'trayPopups-trayItems-normal': {
        padding: {
            top: 12,
            right: 12,
            bottom: 12,
            left: 12,
        },
    },
    'trayPopups-trayItems-hover': {
        background: {
            source: 'custom',
            transparency: 75,
        },
        border: {
            source: 'custom',
            transparency: 85,
        },
        inherit: ['padding', 'shadow', 'glow', 'iconShadow'],
    },
    'trayPopups-trayItems-pressed': {
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 75,
        },
        border: {
            source: 'custom',
            transparency: 85,
        },
        inherit: ['radius', 'padding', 'shadow', 'glow', 'iconShadow'],
    },
    'trayPopups-trayItems-active': {
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 75,
        },
        border: {
            source: 'custom',
            transparency: 85,
        },
        inherit: ['radius', 'padding', 'shadow', 'glow', 'iconShadow'],
    },
    'windowPopups-popups-normal': {
        name: N_('Popup'),
        background: {
            source: 'custom',
            transparency: 65,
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
        highlightEffect: {
            id: 'acrylic',
            options: {
                blurStrength: 60,
                luminosity: 60,
                grain: 0,
            },
        },
    },
    'windowPopups-cards-hover': {
        name: N_('Highlight'),
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 90,
        },
        border: {
            source: 'custom',
            transparency: 85,
        },
        highlightEffect: {
            id: 'acrylic',
            options: {
                blurStrength: 60,
                luminosity: 60,
                grain: 0,
            },
        },
        inherit: ['text', 'font', 'textAlign'],
    },
    'windowPopups-cards-pressed': {
        highlightEffect: {
            id: 'acrylic',
            options: {
                blurStrength: 60,
                luminosity: 60,
                grain: 0,
            },
        },
        inherit: ['background', 'blur', 'border', 'text', 'font', 'textAlign', 'radius', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow'],
    },
    'altTab-popups-normal': {
        name: N_('Popup'),
        background: {
            source: 'custom',
            transparency: 65,
        },
        border: {
            source: 'custom',
            transparency: 85,
        },
        highlightEffect: {
            id: 'acrylic',
            options: {
                blurStrength: 60,
                luminosity: 60,
                grain: 0,
            },
        },
    },
    'altTab-miniatures-normal': {
        radius: 12,
    },
    'altTab-cards-normal': {
        textHalign: 'left',
        textValign: 'center',
        padding: {
            top: 12,
            right: 12,
            bottom: 12,
            left: 12,
        },
    },
    'altTab-cards-hover': {
        name: N_('Highlight'),
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 90,
        },
        border: {
            source: 'custom',
            transparency: 85,
        },
        highlightEffect: {
            id: 'acrylic',
            options: {
                blurStrength: 60,
                luminosity: 60,
                grain: 0,
            },
        },
        inherit: ['blur', 'text', 'font', 'textAlign', 'padding'],
    },
    'altTab-cards-pressed': {
        highlightEffect: {
            id: 'acrylic',
            options: {
                blurStrength: 60,
                luminosity: 60,
                grain: 0,
            },
        },
        inherit: ['background', 'blur', 'border', 'text', 'font', 'textAlign', 'radius', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow'],
    },
    'tooltips-tooltips-normal': {
        name: N_('Popup'),
        background: {
            source: 'custom',
            transparency: 65,
        },
        border: {
            source: 'custom',
            transparency: 85,
        },
        radius: 12,
        highlightEffect: {
            id: 'acrylic',
            options: {
                blurStrength: 60,
                luminosity: 60,
                grain: 0,
            },
        },
    },
};

const LIGHT_STYLES = {
    'taskbar-bar-normal': {
        name: N_('Panel'),
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 25,
        },
        border: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 85,
        },
        text: {
            source: 'custom',
            color: 'rgb(36,31,49)',
        },
        radius: 12,
        padding: {
            top: 4,
            right: 0,
            bottom: 4,
            left: 16,
        },
        margin: {
            top: 1,
            right: 1,
            bottom: 1,
            left: 1,
        },
        options: {
            'panel-height': 45,
            'panel-height-follow-icon-size': true,
            'panel-theme-follow-system': false,
            'panel-theme': 'light',
        },
        shadow: {
            color: 'rgb(0,0,0)',
            transparency: 65,
            size: 0,
            spread: 16,
            offset: 0,
            angle: 180,
        },
        highlightEffect: {
            id: 'acrylic',
            options: {
                blurStrength: 60,
                luminosity: 60,
                grain: 0,
            },
        },
    },
    'dock-bar-normal': {
        name: N_('Panel'),
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 25,
        },
        border: {
            source: 'accent',
            width: 0,
        },
        text: {
            source: 'custom',
            color: 'rgb(36,31,49)',
        },
        options: {
            'dock-panel-theme': 'light',
            'dock-panel-theme-follow-system': false,
        },
        highlightEffect: {
            id: 'acrylic',
            options: {
                blurStrength: 60,
                luminosity: 60,
                grain: 0,
            },
        },
    },
    'appButtons-buttons-normal': {
        text: {
            source: 'custom',
            color: 'rgb(36,31,49)',
        },
        padding: {
            top: 4,
            right: 4,
            bottom: 4,
            left: 4,
        },
        options: {
            'dock-min-icon-size': 24,
            'icon-spacing': 8,
            'show-start-button-separator': true,
            'app-alignment': 'center',
            'icon-size': 34,
            'normalize-icon-sizes': true,
        },
    },
    'appButtons-buttons-running': {
        inherit: ['background', 'blur', 'text', 'font', 'textAlign', 'radius', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow'],
    },
    'appButtons-buttons-hover': {
        name: N_('Hovered Highlight'),
        border: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 85,
        },
        text: {
            source: 'custom',
            color: 'rgb(36,31,49)',
        },
        highlightEffect: {
            id: 'acrylic',
            options: {
                blurStrength: 60,
                luminosity: 100,
                grain: 0,
            },
        },
        inherit: ['background', 'padding'],
    },
    'appButtons-buttons-pressed': {
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 70,
        },
        text: {
            source: 'custom',
            color: 'rgb(36,31,49)',
        },
        inherit: ['blur', 'border', 'padding', 'highlightEffect'],
    },
    'appButtons-buttons-active': {
        name: N_('Highlight'),
        background: {
            source: 'custom',
            transparency: 90,
        },
        border: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 95,
        },
        text: {
            source: 'custom',
            color: 'rgb(36,31,49)',
        },
        highlightEffect: {
            id: 'acrylic',
            options: {
                blurStrength: 60,
                luminosity: 100,
                grain: 0,
            },
        },
        inherit: ['padding'],
    },
    'appButtons-buttons-attention': {
        name: N_('Attention'),
        border: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 85,
        },
        text: {
            source: 'custom',
            color: 'rgb(36,31,49)',
        },
        options: {
            'window-attention-spark-color': 'rgb(0,0,0)',
            'app-attention-animation': 'hop',
            'window-attention-spark-enabled': true,
            'window-attention-spark-trail': 100,
        },
        inherit: ['background', 'blur', 'padding', 'glow'],
    },
    'appButtons-folderIcons-normal': {
        name: N_('Clear'),
        options: {
            'app-folder-icon-cutout': true,
            'app-folder-icon-cutout-width': 1,
            'app-folder-icon-padding': 0,
            'app-folder-icon-reorder': true,
            'app-folder-icon-style': 'fan',
        },
    },
    'appButtons-indicators-running': {
        name: N_('Icon color'),
        background: {
            source: 'dominant',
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
        },
    },
    'appButtons-badges-normal': {
        name: N_('Badge'),
        background: {
            source: 'custom',
            color: 'rgb(228,31,40)',
            gradient: {
                enabled: true,
                color: 'rgb(255,133,149)',
            },
        },
        border: {
            source: 'custom',
            color: 'rgb(105,104,101)',
        },
        text: {
            source: 'custom',
            color: 'rgb(0,0,0)',
        },
        font: {
            family: 'Sans',
            weight: 700,
        },
        options: {
            'notification-badge-size': 150,
            'notification-badge-offset-x': 6,
            'notification-badge-offset-y': -10,
        },
    },
    'appButtons-progress-normal': {
        options: {
            'show-progress-bars': true,
            'progress-bar-fill-border-color': '',
            'progress-bar-track-color': '',
            'progress-bar-corner-radius': -1,
        },
    },
    'otherButtons-buttons-normal': {
        text: {
            source: 'custom',
            color: 'rgb(36,31,49)',
        },
        options: {
            'quick-settings-icon-spacing': -1,
        },
    },
    'otherButtons-buttons-hover': {
        name: N_('Hovered Highlight'),
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 85,
        },
        border: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 85,
        },
        text: {
            source: 'custom',
            color: 'rgb(36,31,49)',
        },
        highlightEffect: {
            id: 'acrylic',
            options: {
                blurStrength: 60,
                luminosity: 60,
                grain: 0,
            },
        },
        inherit: ['radius', 'padding', 'iconSize', 'shadow', 'glow', 'iconShadow'],
    },
    'otherButtons-buttons-pressed': {
        name: N_('Hovered Highlight'),
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 19,
        },
        text: {
            source: 'custom',
            color: 'rgb(36,31,49)',
        },
        inherit: ['blur', 'border', 'font', 'textAlign', 'radius', 'padding', 'iconSize', 'shadow', 'glow', 'iconShadow', 'highlightEffect'],
    },
    'otherButtons-buttons-active': {
        background: {
            source: 'custom',
            transparency: 90,
        },
        inherit: ['blur', 'border', 'text', 'font', 'textAlign', 'radius', 'padding', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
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
    'otherButtons-showDesktop-hover': {
        background: {
            source: 'custom',
            transparency: 90,
        },
        inherit: ['border'],
    },
    'otherButtons-showDesktop-pressed': {
        background: {
            source: 'custom',
            transparency: 85,
        },
        inherit: ['border'],
    },
    'otherButtons-showDesktop-active': {
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 100,
        },
        inherit: ['border'],
    },
    'appPopups-popups-normal': {
        name: N_('Popup'),
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 65,
        },
        border: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 85,
        },
        text: {
            source: 'custom',
            color: 'rgb(36,31,49)',
        },
        options: {
            'app-folder-popup-columns': 3,
            'app-folder-popup-gap': -14,
            'app-folder-popup-show-app-names': false,
            'app-folder-popup-show-folder-name': false,
            'app-folder-popup-normalize-icon-sizes': true,
        },
        highlightEffect: {
            id: 'acrylic',
            options: {
                blurStrength: 60,
                luminosity: 60,
                grain: 0,
            },
        },
    },
    'appPopups-items-hover': {
        name: N_('Hovered Highlight'),
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 85,
        },
        border: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 85,
        },
        text: {
            source: 'custom',
            color: 'rgb(36,31,49)',
        },
        highlightEffect: {
            id: 'acrylic',
            options: {
                blurStrength: 60,
                luminosity: 60,
                grain: 0,
            },
        },
        inherit: ['radius', 'shadow', 'glow', 'iconShadow'],
    },
    'appPopups-items-pressed': {
        name: N_('Hovered Highlight'),
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 85,
        },
        border: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 85,
        },
        text: {
            source: 'custom',
            color: 'rgb(36,31,49)',
        },
        highlightEffect: {
            id: 'acrylic',
            options: {
                blurStrength: 60,
                luminosity: 60,
                grain: 0,
            },
        },
        inherit: ['blur', 'radius'],
    },
    'appPopups-items-active': {
        name: N_('Highlight'),
        background: {
            source: 'custom',
            transparency: 90,
        },
        border: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 95,
        },
        text: {
            source: 'custom',
            color: 'rgb(36,31,49)',
        },
        highlightEffect: {
            id: 'acrylic',
            options: {
                blurStrength: 60,
                luminosity: 60,
                grain: 0,
            },
        },
    },
    'trayPopups-popups-normal': {
        name: N_('Popup'),
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 65,
        },
        border: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 85,
        },
        text: {
            source: 'custom',
            color: 'rgb(36,31,49)',
        },
        options: {
            'tray-overflow-menu-icon-size': 20,
            'tray-overflow-menu-spacing': 2,
            'tray-overflow-menu-spacing-vertical': -1,
            'tray-overflow-menu-normalize-icon-sizes': true,
        },
        highlightEffect: {
            id: 'acrylic',
            options: {
                blurStrength: 60,
                luminosity: 60,
                grain: 0,
            },
        },
    },
    'trayPopups-trayItems-normal': {
        text: {
            source: 'custom',
            color: 'rgb(36,31,49)',
        },
        padding: {
            top: 12,
            right: 12,
            bottom: 12,
            left: 12,
        },
    },
    'trayPopups-trayItems-hover': {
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
        text: {
            source: 'custom',
            color: 'rgb(36,31,49)',
        },
        inherit: ['padding', 'shadow', 'glow', 'iconShadow'],
    },
    'trayPopups-trayItems-pressed': {
        background: {
            source: 'custom',
            transparency: 75,
        },
        border: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 85,
        },
        text: {
            source: 'custom',
            color: 'rgb(36,31,49)',
        },
        inherit: ['radius', 'padding', 'shadow', 'glow', 'iconShadow'],
    },
    'trayPopups-trayItems-active': {
        background: {
            source: 'custom',
            transparency: 75,
        },
        border: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 85,
        },
        text: {
            source: 'custom',
            color: 'rgb(36,31,49)',
        },
        inherit: ['radius', 'padding', 'shadow', 'glow', 'iconShadow'],
    },
    'windowPopups-popups-normal': {
        name: N_('Popup'),
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 65,
        },
        border: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 85,
        },
        text: {
            source: 'custom',
            color: 'rgb(36,31,49)',
        },
        options: {
            'window-preview-enhanced-style': true,
            'window-preview-offset': -16,
            'window-preview-offset-enabled': true,
            'window-preview-spacing': 33,
        },
        highlightEffect: {
            id: 'acrylic',
            options: {
                blurStrength: 60,
                luminosity: 60,
                grain: 0,
            },
        },
    },
    'windowPopups-cards-hover': {
        name: N_('Highlight'),
        background: {
            source: 'custom',
            transparency: 90,
        },
        border: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 85,
        },
        text: {
            source: 'custom',
            color: 'rgb(36,31,49)',
        },
        highlightEffect: {
            id: 'acrylic',
            options: {
                blurStrength: 60,
                luminosity: 60,
                grain: 0,
            },
        },
        inherit: ['font', 'textAlign'],
    },
    'windowPopups-cards-pressed': {
        highlightEffect: {
            id: 'acrylic',
            options: {
                blurStrength: 60,
                luminosity: 60,
                grain: 0,
            },
        },
        inherit: ['background', 'blur', 'border', 'text', 'font', 'textAlign', 'radius', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow'],
    },
    'altTab-popups-normal': {
        name: N_('Popup'),
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 65,
        },
        border: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 85,
        },
        text: {
            source: 'custom',
            color: 'rgb(36,31,49)',
        },
        highlightEffect: {
            id: 'acrylic',
            options: {
                blurStrength: 60,
                luminosity: 60,
                grain: 0,
            },
        },
    },
    'altTab-miniatures-normal': {
        radius: 12,
    },
    'altTab-cards-normal': {
        text: {
            source: 'custom',
            color: 'rgb(36,31,49)',
        },
        textHalign: 'left',
        textValign: 'center',
        padding: {
            top: 12,
            right: 12,
            bottom: 12,
            left: 12,
        },
    },
    'altTab-cards-hover': {
        name: N_('Highlight'),
        background: {
            source: 'custom',
            transparency: 90,
        },
        border: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 85,
        },
        highlightEffect: {
            id: 'acrylic',
            options: {
                blurStrength: 60,
                luminosity: 60,
                grain: 0,
            },
        },
        inherit: ['blur', 'text', 'font', 'textAlign', 'padding'],
    },
    'altTab-cards-pressed': {
        highlightEffect: {
            id: 'acrylic',
            options: {
                blurStrength: 60,
                luminosity: 60,
                grain: 0,
            },
        },
        inherit: ['background', 'blur', 'border', 'text', 'font', 'textAlign', 'radius', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow'],
    },
    'tooltips-tooltips-normal': {
        name: N_('Popup'),
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 65,
        },
        border: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 85,
        },
        text: {
            source: 'custom',
            color: 'rgb(36,31,49)',
        },
        radius: 12,
        highlightEffect: {
            id: 'acrylic',
            options: {
                blurStrength: 60,
                luminosity: 60,
                grain: 0,
            },
        },
    },
};

const DARK_ACRYLIC = {
    name: N_('Dark Acrylic'),
    partsRevision: PARTS_REVISION,
    styles: DARK_STYLES,
    settings: ACRYLIC_SETTINGS,
};

const LIGHT_ACRYLIC = {
    name: N_('Light Acrylic'),
    partsRevision: PARTS_REVISION,
    styles: LIGHT_STYLES,
    settings: ACRYLIC_SETTINGS,
};

export const BUILTIN_SETS = Object.freeze({
    darkAcrylic: DARK_ACRYLIC,
    lightAcrylic: LIGHT_ACRYLIC,
});
