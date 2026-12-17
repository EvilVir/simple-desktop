// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The sets that come with the extension: Midnight Glass in the dark panel
// theme and Midday Glass in the light one. Each is plain data, read through
// normalizeSet() of styles.js like a set of the user. Their styles are the
// states of the style groups, see styleGroups.js.

// Names are translated where they are shown.
const N_ = text => text;

// The settings the sets carry besides their styles: every carried key whose
// value differs from its default, as a printed GVariant. Keys left out return
// to their defaults when a set is applied.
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
    'app-folder-popup-appicon-hover-animation-travel': "{'simple': 0.5, 'ripple': 0.40000000000000002, 'magnify': 0.0}",
    'app-folder-popup-appicon-hover-animation-zoom': "{'simple': 2.0, 'ripple': 1.25, 'magnify': 1.6000000000000001}",
    'app-folder-popup-columns': '3',
    'app-folder-popup-gap': '-12',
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
    'clear-notifications-on-focus': 'true',
    'clock-style': "'gnome'",
    'dock-min-icon-size': '24',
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
    'icon-spacing': '8',
    'isolate-monitors': 'true',
    'isolate-workspaces': 'true',
    'middle-click-action': "'kill-process'",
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
    'show-desktop-peek-delay': '250',
    'show-pinned-app-separator': 'true',
    'show-progress-bars': 'true',
    'show-start-button-separator': 'true',
    'taskbar-full-width-side-padding': '8',
    'tray-overflow-menu-icon-size': '24',
    'tray-overflow-menu-padding': '14',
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

// The style of each state of a part, by the name of its look below. A state
// left out keeps the look of the original extension.
const GROUP_LOOKS = {
    'taskbar-bar-normal': 'panel',
    'dock-bar-normal': 'panel',
    'appButtons-buttons-hover': 'hover',
    'appButtons-buttons-active': 'highlight',
    'appButtons-folderIcons-normal': 'clear',
    'appButtons-attention-normal': 'attention',
    'otherButtons-buttons-hover': 'hover',
    'otherButtons-buttons-pressed': 'hover',
    'otherButtons-showDesktop-normal': 'clear',
    'appPopups-popups-normal': 'popup',
    'appPopups-items-hover': 'hover',
    'appPopups-items-pressed': 'hover',
    'appPopups-items-active': 'highlight',
    'windowPopups-popups-normal': 'popup',
    'windowPopups-cards-hover': 'highlight',
    'altTab-popups-normal': 'popup',
    'altTab-cards-hover': 'highlight',
    'tooltips-tooltips-normal': 'popup',
    'appButtons-badges-normal': 'badge',
    'appButtons-indicators-running': 'iconColor',
    'appButtons-indicators-active': 'iconColor',
};

// The red badge of GNOME, darkening downwards, with bold text.
const BADGE_LOOK = {
    name: N_('Badge'),
    background: {
        source: 'custom',
        color: 'rgb(224,27,36)',
        transparency: 0,
        gradient: {
            enabled: true,
            source: 'custom',
            color: 'rgb(122,0,16)',
            angle: 180,
            midpoint: 50,
        },
    },
    blur: {enabled: false, radius: 30, mode: 'static'},
    border: {source: 'theme', color: 'rgb(255,255,255)', width: 1, transparency: 0},
    text: {source: 'theme', color: 'rgb(255,255,255)', transparency: 0},
    font: {family: 'Sans', size: null, weight: 700, italic: false},
};

// Running indicators in the color of each icon.
const ICON_COLOR_LOOK = {
    name: N_('Icon color'),
    background: {source: 'dominant', color: 'rgb(255,255,255)', transparency: 0},
};

// The looks both sets share.
const SHARED_LOOKS = {badge: BADGE_LOOK, iconColor: ICON_COLOR_LOOK};

function groupStyles(looks) {
    return Object.fromEntries(Object.entries(GROUP_LOOKS).map(([id, look]) =>
        [id, SHARED_LOOKS[look] ?? looks[look]]));
}

const MIDNIGHT_LOOKS = {
    panel: {
        name: N_('Panel'),
        background: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 25,
            gradient: {
                enabled: false,
                source: 'custom',
                color: 'rgb(255,255,255)',
                angle: 180,
                midpoint: 50,
            },
        },
        blur: {enabled: true, radius: 30, mode: 'dynamic'},
        border: {source: 'accent', color: 'rgb(255,255,255)', width: 0, transparency: 0},
        text: {source: 'theme', color: 'rgb(192,97,203)', transparency: 0},
        font: {family: null, size: null, weight: null, italic: false},
    },
    popup: {
        name: N_('Popup'),
        background: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 65,
            gradient: {
                enabled: false,
                source: 'custom',
                color: 'rgb(255,255,255)',
                angle: 180,
                midpoint: 50,
            },
        },
        blur: {enabled: true, radius: 30, mode: 'dynamic'},
        border: {source: 'custom', color: 'rgb(255,255,255)', width: 1, transparency: 85},
        text: {source: 'theme', color: 'rgb(255,255,255)', transparency: 0},
        font: {family: null, size: null, weight: null, italic: false},
    },
    highlight: {
        name: N_('Highlight'),
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 90,
            gradient: {
                enabled: false,
                source: 'custom',
                color: 'rgb(255,255,255)',
                angle: 180,
                midpoint: 50,
            },
        },
        blur: {enabled: true, radius: 30, mode: 'dynamic'},
        border: {source: 'custom', color: 'rgb(255,255,255)', width: 1, transparency: 95},
        text: {source: 'theme', color: 'rgb(255,255,255)', transparency: 0},
        font: {family: null, size: null, weight: null, italic: false},
    },
    hover: {
        name: N_('Hovered Highlight'),
        background: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 85,
            gradient: {enabled: false, source: 'custom', color: 'rgb(0,0,0)', angle: 180, midpoint: 50},
        },
        blur: {enabled: true, radius: 30, mode: 'dynamic'},
        border: {source: 'custom', color: 'rgb(255,255,255)', width: 1, transparency: 85},
        text: {source: 'theme', color: 'rgb(255,255,255)', transparency: 0},
        font: {family: null, size: null, weight: null, italic: false},
    },
    clear: {
        name: N_('Clear'),
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 100,
            gradient: {
                enabled: false,
                source: 'custom',
                color: 'rgb(255,255,255)',
                angle: 180,
                midpoint: 50,
            },
        },
        blur: {enabled: false, radius: 30, mode: 'static'},
        border: {source: 'custom', color: 'rgb(255,255,255)', width: 1, transparency: 100},
        text: {source: 'theme', color: 'rgb(255,255,255)', transparency: 0},
        font: {family: null, size: null, weight: null, italic: false},
    },
    attention: {
        name: N_('Attention'),
        background: {
            source: 'dominant',
            color: 'rgb(255,255,255)',
            transparency: 70,
            gradient: {
                enabled: false,
                source: 'dominant',
                color: 'rgb(255,255,255)',
                angle: 180,
                midpoint: 50,
            },
        },
        blur: {enabled: true, radius: 30, mode: 'dynamic'},
        border: {source: 'dominant', color: 'rgb(255,255,255)', width: 1, transparency: 80},
        text: {source: 'theme', color: 'rgb(255,255,255)', transparency: 0},
        font: {family: null, size: null, weight: null, italic: false},
    },
};

const MIDNIGHT = {
    name: N_('Midnight Glass'),
    styles: groupStyles(MIDNIGHT_LOOKS),
    settings: GLASS_SETTINGS,
};

const MIDDAY_LOOKS = {
    panel: {
        name: N_('Panel'),
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 75,
            gradient: {
                enabled: false,
                source: 'custom',
                color: 'rgb(255,255,255)',
                angle: 180,
                midpoint: 50,
            },
        },
        blur: {enabled: true, radius: 30, mode: 'dynamic'},
        border: {source: 'accent', color: 'rgb(255,255,255)', width: 0, transparency: 0},
        text: {source: 'custom', color: 'rgb(0,0,0)', transparency: 0},
        font: {family: null, size: null, weight: null, italic: false},
    },
    popup: {
        name: N_('Popup'),
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 65,
            gradient: {
                enabled: false,
                source: 'custom',
                color: 'rgb(255,255,255)',
                angle: 180,
                midpoint: 50,
            },
        },
        blur: {enabled: true, radius: 30, mode: 'dynamic'},
        border: {source: 'custom', color: 'rgb(255,255,255)', width: 1, transparency: 85},
        text: {source: 'theme', color: 'rgb(255,255,255)', transparency: 0},
        font: {family: null, size: null, weight: null, italic: false},
    },
    highlight: {
        name: N_('Highlight'),
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 70,
            gradient: {
                enabled: false,
                source: 'custom',
                color: 'rgb(255,255,255)',
                angle: 180,
                midpoint: 50,
            },
        },
        blur: {enabled: true, radius: 30, mode: 'dynamic'},
        border: {source: 'custom', color: 'rgb(255,255,255)', width: 1, transparency: 75},
        text: {source: 'theme', color: 'rgb(255,255,255)', transparency: 0},
        font: {family: null, size: null, weight: null, italic: false},
    },
    hover: {
        name: N_('Hovered Highlight'),
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 70,
            gradient: {
                enabled: false,
                source: 'custom',
                color: 'rgb(255,255,255)',
                angle: 180,
                midpoint: 50,
            },
        },
        blur: {enabled: true, radius: 30, mode: 'dynamic'},
        border: {source: 'custom', color: 'rgb(255,255,255)', width: 1, transparency: 60},
        text: {source: 'theme', color: 'rgb(255,255,255)', transparency: 0},
        font: {family: null, size: null, weight: null, italic: false},
    },
    clear: {
        name: N_('Clear'),
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 100,
            gradient: {
                enabled: false,
                source: 'custom',
                color: 'rgb(255,255,255)',
                angle: 180,
                midpoint: 50,
            },
        },
        blur: {enabled: false, radius: 30, mode: 'static'},
        border: {source: 'custom', color: 'rgb(255,255,255)', width: 1, transparency: 100},
        text: {source: 'theme', color: 'rgb(255,255,255)', transparency: 0},
        font: {family: null, size: null, weight: null, italic: false},
    },
    attention: {
        name: N_('Attention'),
        background: {
            source: 'dominant',
            color: 'rgb(97,53,131)',
            transparency: 0,
            gradient: {
                enabled: false,
                source: 'dominant',
                color: 'rgb(255,255,255)',
                angle: 180,
                midpoint: 50,
            },
        },
        blur: {enabled: true, radius: 30, mode: 'dynamic'},
        border: {source: 'theme', color: 'rgb(255,255,255)', width: 1, transparency: 80},
        text: {source: 'theme', color: 'rgb(255,255,255)', transparency: 0},
        font: {family: null, size: null, weight: null, italic: false},
    },
};

const MIDDAY = {
    name: N_('Midday Glass'),
    styles: groupStyles(MIDDAY_LOOKS),
    settings: {...GLASS_SETTINGS, 'panel-theme': "'light'"},
};

export const BUILTIN_SETS = Object.freeze({
    midnight: MIDNIGHT,
    midday: MIDDAY,
});
