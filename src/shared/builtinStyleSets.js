// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {
    GLASS_SETTINGS,
    NOON_SETTINGS,
} from './builtinStyleSettings.js';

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

const CLEAR = style('Clear', {
    background: background('custom', 'rgba(255,255,255,0)', 100),
    border: border('custom', 'rgba(255,255,255,0)', 100, 0),
});

const BADGE = style('Badge', {
    background: background('custom', '#e01b24', 0, {color: 'rgb(122,0,16)'}),
    text: text('custom', '#ffffff'),
    font: {family: 'Sans', weight: 700},
});

const INDICATOR = style('Indicator', {
    background: background('dominant', 'rgb(255,255,255)', 0),
});

// Every element a set styles, by the style it uses.
function elements({panel, menu, highlight, hover = highlight, clear, badge, indicator}) {
    return {
        taskbar: panel,
        dock: panel,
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
        clockMenu: menu,
        clockHighlight: highlight,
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

function glassSet(name, settings, {panel, menu, highlight, hover}) {
    return {
        name,
        styles: {panel, menu, highlight, hover, clear: CLEAR, badge: BADGE, indicator: INDICATOR},
        order: ['panel', 'menu', 'highlight', 'hover', 'clear', 'badge', 'indicator'],
        elements: elements({
            panel: 'panel', menu: 'menu', highlight: 'highlight', hover: 'hover',
            clear: 'clear', badge: 'badge', indicator: 'indicator',
        }),
        settings,
    };
}

const MIDNIGHT = glassSet('Midnight Glass', GLASS_SETTINGS, {
    panel: style('Panel', {
        background: background('custom', 'rgb(0,0,0)', 30),
        blur: DYNAMIC_BLUR,
    }),
    menu: style('Menu', {
        background: background('custom', 'rgb(0,0,0)', 90),
        blur: DYNAMIC_BLUR,
        border: border('custom', 'rgb(255,255,255)', 85),
        font: {family: 'Cantarell', size: 11},
    }),
    highlight: style('Highlight', {
        background: background('custom', '#eeeeec', 90),
        blur: STATIC_BLUR,
    }),
    hover: style('Hover', {
        background: background('custom', '#eeeeec', 85),
        blur: STATIC_BLUR,
    }),
});

const NOON = glassSet('Noon Glass', NOON_SETTINGS, {
    panel: style('Panel', {
        background: background('custom', '#e0e5ee', 30),
        blur: DYNAMIC_BLUR,
        text: text('custom', 'rgb(0,0,0)'),
    }),
    menu: style('Menu', {
        background: background('custom', 'rgb(255,255,255)', 15),
        blur: DYNAMIC_BLUR,
        border: border('custom', 'rgb(0,0,0)', 88),
        text: text('custom', 'rgb(0,0,0)'),
        font: {family: 'Cantarell', size: 11},
    }),
    highlight: style('Highlight', {
        background: background('custom', 'rgb(0,0,0)', 91),
        blur: STATIC_BLUR,
    }),
    hover: style('Hover', {
        background: background('custom', 'rgb(0,0,0)', 86),
        blur: STATIC_BLUR,
    }),
});

const SOLID_DARK = glassSet('Solid Dark', GLASS_SETTINGS, {
    panel: style('Panel', {
        background: background('custom', 'rgb(0,0,0)', 0),
        text: text('custom', 'rgb(255,255,255)'),
    }),
    menu: style('Menu', {
        background: background('custom', '#1e1e22', 0),
        border: border('custom', 'rgb(255,255,255)', 88),
        text: text('custom', 'rgb(255,255,255)'),
    }),
    highlight: style('Highlight', {
        background: background('custom', 'rgb(255,255,255)', 88),
    }),
    hover: style('Hover', {
        background: background('custom', 'rgb(255,255,255)', 82),
    }),
});

const SOLID_LIGHT = glassSet('Solid Light', NOON_SETTINGS, {
    panel: style('Panel', {
        background: background('custom', 'rgb(255,255,255)', 0),
        text: text('custom', 'rgb(0,0,0)'),
    }),
    menu: style('Menu', {
        background: background('custom', 'rgb(250,250,251)', 0),
        border: border('custom', 'rgb(0,0,0)', 88),
        text: text('custom', 'rgb(0,0,0)'),
    }),
    highlight: style('Highlight', {
        background: background('custom', 'rgb(0,0,0)', 90),
    }),
    hover: style('Hover', {
        background: background('custom', 'rgb(0,0,0)', 85),
    }),
});

export const BUILTIN_SETS = Object.freeze({
    default: {name: 'Default', styles: {}, order: [], elements: {}, settings: {}},
    midnight: MIDNIGHT,
    noon: NOON,
    solidDark: SOLID_DARK,
    solidLight: SOLID_LIGHT,
});
