// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {
    GLASS_SETTINGS,
    NOON_SETTINGS,
} from './builtinStyleSettings.js';

// Names are translated where they are shown.
const N_ = text => text;

// The sets that come with the extension. Each is plain data, read through
// normalizeSet() of styles.js like a set of the user. Default has no styles
// and no settings, so applying it gives the extension its original look.

function background(source, color, transparency, gradient = null) {
    return {
        source,
        color,
        transparency,
        gradient: gradient
            ? {enabled: true, source: gradient.source ?? 'custom', color: gradient.color,
                direction: gradient.direction ?? 'vertical'}
            : {enabled: false},
    };
}

function border(source, color, transparency, width = 1) {
    return {source, color, width, transparency};
}

function text(source, color = 'rgb(255,255,255)', transparency = 0) {
    return {source, color, transparency};
}

const NO_BORDER = border('theme', 'rgb(255,255,255)', 0);
const THEME_TEXT = text('theme');
const DYNAMIC_BLUR = {enabled: true, radius: 30, mode: 'dynamic'};
const STATIC_BLUR = {enabled: true, radius: 30, mode: 'static'};
const NO_BLUR = {enabled: false, radius: 30, mode: 'static'};

function style(name, fields) {
    return {
        name,
        background: background('theme', 'rgb(0,0,0)', 0),
        blur: NO_BLUR,
        border: NO_BORDER,
        text: THEME_TEXT,
        font: {},
        ...fields,
    };
}

const CLEAR = style(N_('Clear'), {
    background: background('custom', 'rgba(255,255,255,0)', 100),
    border: border('custom', 'rgba(255,255,255,0)', 100, 0),
});

const BADGE = style(N_('Badge'), {
    background: background('custom', '#e01b24', 0, {color: 'rgb(122,0,16)'}),
    text: text('custom', '#ffffff'),
    font: {family: 'Sans', weight: 700},
});

const INDICATOR = style(N_('Indicator'), {
    background: background('dominant', 'rgb(255,255,255)', 0),
});

// Every element a set styles, by the style it uses.
function elements({panel, touched, menu, highlight, hover = highlight, clear, badge, indicator}) {
    return {
        taskbar: panel,
        taskbarTouched: touched,
        dock: panel,
        dockTouched: touched,
        iconHighlight: highlight,
        iconHover: hover,
        iconFocused: highlight,
        defaultPanelIconHighlight: highlight,
        defaultPanelIconHover: hover,
        defaultPanelIconFocused: highlight,
        indicatorFocused: indicator,
        indicatorUnfocused: indicator,
        progressBar: indicator,
        badge,
        startMenu: menu,
        startButtonHighlight: highlight,
        trayMenu: menu,
        trayHighlight: highlight,
        systemMenu: menu,
        systemHighlight: highlight,
        systemButtons: highlight,
        systemButtonsHighlight: hover,
        systemSliders: highlight,
        systemSlidersHighlight: indicator,
        clockMenu: menu,
        clockHighlight: highlight,
        clockWidgets: highlight,
        clockWidgetsHighlight: hover,
        clockNotifications: highlight,
        clockNotificationsHighlight: hover,
        tooltips: menu,
        attention: highlight,
        folderIcon: clear,
        folderPopup: menu,
        folderPopupIconHighlight: highlight,
        folderMenu: menu,
        folderMenuHighlight: highlight,
        previewBox: menu,
        previewHighlight: highlight,
        switcher: menu,
        overflowPopup: menu,
    };
}

// While a window touches the panel, it is drawn opaque, without blur.
function touchedStyle(panel) {
    return {
        ...panel,
        name: N_('Panel (Window Touching)'),
        background: {...panel.background, transparency: 0},
        blur: NO_BLUR,
    };
}

function glassSet(name, settings, {panel, menu, highlight, hover}) {
    return {
        name,
        styles: {
            panel, touched: touchedStyle(panel), menu, highlight, hover,
            clear: CLEAR, badge: BADGE, indicator: INDICATOR,
        },
        order: ['panel', 'touched', 'menu', 'highlight', 'hover', 'clear', 'badge', 'indicator'],
        elements: elements({
            panel: 'panel', touched: 'touched', menu: 'menu', highlight: 'highlight',
            hover: 'hover', clear: 'clear', badge: 'badge', indicator: 'indicator',
        }),
        settings,
    };
}

const MIDNIGHT = glassSet(N_('Midnight Glass'), GLASS_SETTINGS, {
    panel: style(N_('Panel'), {
        background: background('custom', 'rgb(0,0,0)', 30),
        blur: DYNAMIC_BLUR,
    }),
    menu: style(N_('Menu'), {
        background: background('custom', 'rgb(0,0,0)', 90),
        blur: DYNAMIC_BLUR,
        border: border('custom', 'rgb(255,255,255)', 85),
        font: {family: 'Cantarell', size: 11},
    }),
    highlight: style(N_('Highlight'), {
        background: background('custom', '#eeeeec', 90),
        blur: STATIC_BLUR,
        text: text('custom', 'rgb(255,255,255)'),
    }),
    hover: style(N_('Hover'), {
        background: background('custom', '#eeeeec', 85),
        blur: STATIC_BLUR,
        text: text('custom', 'rgb(255,255,255)'),
    }),
});

const NOON = glassSet(N_('Noon Glass'), NOON_SETTINGS, {
    panel: style(N_('Panel'), {
        background: background('custom', '#e0e5ee', 30),
        blur: DYNAMIC_BLUR,
        text: text('custom', 'rgb(0,0,0)'),
    }),
    menu: style(N_('Menu'), {
        background: background('custom', 'rgb(255,255,255)', 15),
        blur: DYNAMIC_BLUR,
        border: border('custom', 'rgb(0,0,0)', 88),
        text: text('custom', 'rgb(0,0,0)'),
        font: {family: 'Cantarell', size: 11},
    }),
    highlight: style(N_('Highlight'), {
        background: background('custom', 'rgb(0,0,0)', 91),
        blur: STATIC_BLUR,
        text: text('custom', 'rgb(0,0,0)'),
    }),
    hover: style(N_('Hover'), {
        background: background('custom', 'rgb(0,0,0)', 86),
        blur: STATIC_BLUR,
        text: text('custom', 'rgb(0,0,0)'),
    }),
});

const SOLID_DARK = glassSet(N_('Solid Dark'), GLASS_SETTINGS, {
    panel: style(N_('Panel'), {
        background: background('custom', 'rgb(0,0,0)', 0),
        text: text('custom', 'rgb(255,255,255)'),
    }),
    menu: style(N_('Menu'), {
        background: background('custom', '#1e1e22', 0),
        border: border('custom', 'rgb(255,255,255)', 88),
        text: text('custom', 'rgb(255,255,255)'),
    }),
    highlight: style(N_('Highlight'), {
        background: background('custom', 'rgb(255,255,255)', 88),
        text: text('custom', 'rgb(255,255,255)'),
    }),
    hover: style(N_('Hover'), {
        background: background('custom', 'rgb(255,255,255)', 82),
        text: text('custom', 'rgb(255,255,255)'),
    }),
});

const SOLID_LIGHT = glassSet(N_('Solid Light'), NOON_SETTINGS, {
    panel: style(N_('Panel'), {
        background: background('custom', 'rgb(255,255,255)', 0),
        text: text('custom', 'rgb(0,0,0)'),
    }),
    menu: style(N_('Menu'), {
        background: background('custom', 'rgb(250,250,251)', 0),
        border: border('custom', 'rgb(0,0,0)', 88),
        text: text('custom', 'rgb(0,0,0)'),
    }),
    highlight: style(N_('Highlight'), {
        background: background('custom', 'rgb(0,0,0)', 90),
        text: text('custom', 'rgb(0,0,0)'),
    }),
    hover: style(N_('Hover'), {
        background: background('custom', 'rgb(0,0,0)', 85),
        text: text('custom', 'rgb(0,0,0)'),
    }),
});

export const BUILTIN_SETS = Object.freeze({
    default: {name: N_('Default'), styles: {}, order: [], elements: {}, settings: {}},
    midnight: MIDNIGHT,
    noon: NOON,
    solidDark: SOLID_DARK,
    solidLight: SOLID_LIGHT,
});
