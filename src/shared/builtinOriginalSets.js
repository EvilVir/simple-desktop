// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// Original Dark and Original Light: built-in sets that look like a fresh
// install of the extension under the dark and the light system theme. The
// values were measured from the stock look in a running Shell (theme nodes
// and screenshots) and checked pixel by pixel against a fresh install.
//
// Alphas such as 0.1569 are chosen so that St reads the stock 8-bit alpha
// both where a colour is printed as given and where surfaceStyle.js
// settingsColor truncates it to 8 bits first. The Active highlight is
// written before the 1.75 times scale the custom highlight applies to the
// focused state (highlightSettings.js:HIGHLIGHT_STATE_SCALE).
//
// Focused hover and Open draw as they are, unscaled.
//
// Parts a style cannot draw like the stock look stay unstyled and keep the
// theme: the bars (any bar style switches on full-height highlights), the
// other panel buttons apart from their Open highlight (a style of their
// other states changes their borders), tooltips (one style
// for the taskbar and the Start menu tooltips, which differ), the Alt-Tab
// cards (the style draws the accent border inside the card's own border),
// the Start menu buttons and footer, and progress bars (off by default).
// Original Light leaves the running indicators unstyled too: the light theme
// draws them darker on the panel than in the folder popup.
// The folder icon differs from a fresh install on purpose: it draws no tile
// behind its member icons (user decision 2026-12-21).
// Original Light draws every text black (user decision 2026-12-22): each
// part with text gives black at its root state, Normal (with a transparent
// background where the stock look has none: app buttons, folder items, tray
// items), and the other states inherit it. The unstyled parts keep the
// theme's text, and close buttons colour an icon, not text.
// Every state with a parent inherits each field it does not set itself, as
// the editor stores a new state, so a change of Normal reaches it. Kept own,
// as inheriting would change the look: the Open radius of application
// buttons and the border and margin of the Show desktop Hover.
// The sets carry no settings, so applying one returns every carried setting
// to its default. Each names its theme (styles.js:applySetTheme), so the
// panel, the Dock and the Start menu are drawn in it whatever the system
// theme; a fresh install follows the system theme, which gives the same
// look under the system theme the set was measured in.

// Names are translated where they are shown.
const N_ = text => text;

// The parts revision the styles below are written in (styles.js).
const PARTS_REVISION = 9;

const ORIGINAL_DARK_STYLES = {
    'appButtons-buttons-hover': {
        background: {
            source: 'custom',
            color: 'rgba(255,255,255,0.1569)',
            transparency: 0,
            gradient: {
                enabled: true,
                source: 'custom',
                color: 'rgba(255,255,255,0.0902)',
            },
        },
        border: {
            source: 'custom',
            color: 'rgba(255,255,255,0.1177)',
            width: 1,
            transparency: 0,
        },
        radius: 8,
        inherit: ['blur', 'text', 'font', 'textAlign', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'appButtons-buttons-pressed': {
        background: {
            source: 'custom',
            color: 'rgba(255,255,255,0.1569)',
            transparency: 0,
            gradient: {
                enabled: true,
                source: 'custom',
                color: 'rgba(255,255,255,0.0902)',
            },
        },
        border: {
            source: 'custom',
            color: 'rgba(255,255,255,0.1177)',
            width: 1,
            transparency: 0,
        },
        radius: 8,
        inherit: ['blur', 'text', 'font', 'textAlign', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'appButtons-buttons-attention': {
        background: {
            source: 'custom',
            color: 'rgba(255,255,255,0.1569)',
            transparency: 0,
            gradient: {
                enabled: true,
                source: 'custom',
                color: 'rgba(255,255,255,0.0902)',
            },
        },
        border: {
            source: 'custom',
            color: 'rgba(255,255,255,0.1177)',
            width: 1,
            transparency: 0,
        },
        radius: 8,
        inherit: ['blur', 'text', 'font', 'textAlign', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'appButtons-buttons-active': {
        background: {
            source: 'custom',
            color: 'rgba(255,255,255,0.1667)',
            transparency: 3,
            gradient: {
                enabled: true,
                source: 'custom',
                color: 'rgba(255,255,255,0.0725)',
            },
        },
        border: {
            source: 'custom',
            color: 'rgba(255,255,255,0.1275)',
            width: 1,
            transparency: 0,
        },
        radius: 8,
        inherit: ['blur', 'text', 'font', 'textAlign', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'appButtons-buttons-focusedHover': {
        background: {
            source: 'custom',
            color: 'rgba(255,255,255,0.3412)',
            transparency: 0,
            gradient: {
                enabled: true,
                source: 'custom',
                color: 'rgba(255,255,255,0.1804)',
            },
        },
        border: {
            source: 'custom',
            color: 'rgba(255,255,255,0.2785)',
            width: 1,
            transparency: 0,
        },
        radius: 8,
        inherit: ['blur', 'text', 'font', 'textAlign', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'appButtons-buttons-open': {
        background: {
            source: 'custom',
            color: 'rgba(255,255,255,0.2785)',
            transparency: 0,
            gradient: {
                enabled: true,
                source: 'custom',
                color: 'rgba(255,255,255,0.1177)',
            },
        },
        border: {
            source: 'custom',
            color: 'rgba(255,255,255,0.2197)',
            width: 1,
            transparency: 0,
        },
        inherit: ['blur', 'text', 'font', 'textAlign', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'appButtons-indicators-running': {
        background: {
            source: 'custom',
            color: 'rgb(141,141,141)',
            transparency: 0,
        },
    },
    'appButtons-indicators-active': {
        background: {
            source: 'custom',
            color: 'rgb(96,174,247)',
            transparency: 0,
        },
        inherit: ['blur', 'border', 'text', 'font', 'textAlign', 'radius', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'appButtons-badges-normal': {
        background: {
            source: 'custom',
            color: 'rgb(224,27,36)',
            transparency: 0,
        },
        text: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 0,
        },
    },
    'otherButtons-buttons-open': {
        background: {
            source: 'custom',
            color: 'rgba(255,255,255,0.2785)',
            transparency: 0,
            gradient: {
                enabled: true,
                source: 'custom',
                color: 'rgba(255,255,255,0.1177)',
            },
        },
        border: {
            source: 'custom',
            color: 'rgba(255,255,255,0.2197)',
            width: 1,
            transparency: 0,
        },
        inherit: ['blur', 'text', 'font', 'textAlign', 'radius', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'otherButtons-showDesktop-normal': {
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 100,
        },
        border: {
            source: 'custom',
            color: 'rgba(255,255,255,0.2785)',
            width: 1,
            transparency: 0,
        },
        margin: {
            top: 0,
            right: 0,
            bottom: 0,
            left: 5,
        },
    },
    'otherButtons-showDesktop-hover': {
        background: {
            source: 'custom',
            color: 'rgba(255,255,255,0.2942)',
            transparency: 0,
        },
        inherit: ['blur', 'text', 'font', 'textAlign', 'radius', 'padding', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'otherButtons-showDesktop-pressed': {
        background: {
            source: 'custom',
            color: 'rgba(255,255,255,0.4197)',
            transparency: 0,
        },
        inherit: ['blur', 'border', 'text', 'font', 'textAlign', 'radius', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'otherButtons-showDesktop-active': {
        background: {
            source: 'custom',
            color: 'rgba(192,223,252,0.4589)',
            transparency: 0,
        },
        inherit: ['blur', 'border', 'text', 'font', 'textAlign', 'radius', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'windowPopups-popups-normal': {
        background: {
            source: 'custom',
            color: 'rgba(42,42,47,0.9804)',
            transparency: 0,
            gradient: {
                enabled: true,
                source: 'custom',
                color: 'rgba(30,30,34,0.9804)',
            },
        },
    },
    'windowPopups-titles-normal': {
        text: {
            source: 'custom',
            color: 'rgb(244,244,244)',
            transparency: 0,
        },
    },
    'windowPopups-cards-normal': {
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 100,
        },
    },
    'windowPopups-cards-hover': {
        background: {
            source: 'custom',
            color: 'rgba(255,255,255,0.1177)',
            transparency: 0,
        },
        inherit: ['blur', 'border', 'text', 'font', 'textAlign', 'radius', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'windowPopups-cards-pressed': {
        background: {
            source: 'custom',
            color: 'rgba(255,255,255,0.1177)',
            transparency: 0,
        },
        inherit: ['blur', 'border', 'text', 'font', 'textAlign', 'radius', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'windowPopups-closeButtons-normal': {
        background: {
            source: 'custom',
            color: 'rgba(20,20,22,0.7216)',
            transparency: 0,
        },
        text: {
            source: 'custom',
            color: 'rgb(244,244,244)',
            transparency: 0,
        },
        radius: 9,
    },
    'windowPopups-closeButtons-hover': {
        background: {
            source: 'custom',
            color: 'rgba(225,56,62,0.9177)',
            transparency: 0,
        },
        text: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 0,
        },
        radius: 9,
        inherit: ['blur', 'border', 'font', 'textAlign', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'altTab-popups-normal': {
        background: {
            source: 'custom',
            color: 'rgba(42,42,47,0.9804)',
            transparency: 0,
            gradient: {
                enabled: true,
                source: 'custom',
                color: 'rgba(30,30,34,0.9804)',
            },
        },
        border: {
            source: 'custom',
            color: 'rgba(255,255,255,0.1569)',
            width: 1,
            transparency: 0,
        },
        radius: 12,
    },
    'altTab-titles-normal': {
        text: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 0,
        },
    },
    'startMenu-popups-normal': {
        background: {
            source: 'custom',
            color: 'rgba(42,42,47,0.9804)',
            transparency: 0,
            gradient: {
                enabled: true,
                source: 'custom',
                color: 'rgba(30,30,34,0.9804)',
            },
        },
        border: {
            source: 'custom',
            color: 'rgba(255,255,255,0.1569)',
            width: 1,
            transparency: 0,
        },
    },
    'startMenu-apps-normal': {
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 100,
        },
    },
    'startMenu-apps-running': {
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 100,
        },
        inherit: ['blur', 'border', 'text', 'font', 'textAlign', 'radius', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'startMenu-apps-active': {
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 100,
        },
        inherit: ['blur', 'border', 'text', 'font', 'textAlign', 'radius', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'startMenu-apps-hover': {
        background: {
            source: 'custom',
            color: 'rgba(255,255,255,0.1177)',
            transparency: 0,
        },
        radius: 7,
        inherit: ['blur', 'border', 'text', 'font', 'textAlign', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'startMenu-apps-pressed': {
        background: {
            source: 'custom',
            color: 'rgba(255,255,255,0.1177)',
            transparency: 0,
        },
        radius: 7,
        inherit: ['blur', 'border', 'text', 'font', 'textAlign', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'startMenu-search-normal': {
        background: {
            source: 'custom',
            color: 'rgba(18,18,21,0.7608)',
            transparency: 0,
        },
        border: {
            source: 'custom',
            color: 'rgba(255,255,255,0.1373)',
            width: 1,
            transparency: 0,
        },
        radius: null,
        text: {
            source: 'custom',
            color: 'rgb(246,246,246)',
            transparency: 0,
        },
    },
    'startMenu-search-active': {
        background: {
            source: 'custom',
            color: 'rgba(18,18,21,0.7608)',
            transparency: 0,
        },
        border: {
            source: 'custom',
            color: 'rgba(96,174,247,0.7804)',
            width: 1,
            transparency: 0,
        },
        radius: null,
        text: {
            source: 'custom',
            color: 'rgb(246,246,246)',
            transparency: 0,
        },
        inherit: ['blur', 'font', 'textAlign', 'radius', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'startMenu-headings-normal': {
        text: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 0,
        },
    },
    // No tile behind the member icons (user decision 2026-12-21), unlike
    // a fresh install: Background and Border are switched off, keeping the
    // stock colours as the editor does, so switching them on again gives the
    // stock tile.
    'appButtons-folderIcons-normal': {
        background: {
            source: 'theme',
            color: 'rgba(255,255,255,0.1177)',
            transparency: 0,
        },
        border: {
            source: 'theme',
            color: 'rgba(255,255,255,0.1804)',
            width: 1,
            transparency: 0,
        },
    },
    'appPopups-popups-normal': {
        background: {
            source: 'custom',
            color: 'rgba(42,42,47,0.851)',
            transparency: 0,
            gradient: {
                enabled: true,
                source: 'custom',
                color: 'rgba(30,30,34,0.851)',
            },
        },
        border: {
            source: 'custom',
            color: 'rgba(255,255,255,0.0981)',
            width: 1,
            transparency: 0,
        },
    },
    'appPopups-titles-normal': {
        text: {
            source: 'custom',
            color: 'rgb(244,244,244)',
            transparency: 0,
        },
    },
    'appPopups-items-hover': {
        background: {
            source: 'custom',
            color: 'rgba(255,255,255,0.1569)',
            transparency: 0,
            gradient: {
                enabled: true,
                source: 'custom',
                color: 'rgba(255,255,255,0.0902)',
            },
        },
        border: {
            source: 'custom',
            color: 'rgba(255,255,255,0.1177)',
            width: 1,
            transparency: 0,
        },
        radius: 8,
        inherit: ['blur', 'text', 'font', 'textAlign', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'appPopups-items-pressed': {
        background: {
            source: 'custom',
            color: 'rgba(255,255,255,0.1569)',
            transparency: 0,
            gradient: {
                enabled: true,
                source: 'custom',
                color: 'rgba(255,255,255,0.0902)',
            },
        },
        border: {
            source: 'custom',
            color: 'rgba(255,255,255,0.1177)',
            width: 1,
            transparency: 0,
        },
        radius: 8,
        inherit: ['blur', 'text', 'font', 'textAlign', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'appPopups-items-attention': {
        background: {
            source: 'custom',
            color: 'rgba(255,255,255,0.1569)',
            transparency: 0,
            gradient: {
                enabled: true,
                source: 'custom',
                color: 'rgba(255,255,255,0.0902)',
            },
        },
        border: {
            source: 'custom',
            color: 'rgba(255,255,255,0.1177)',
            width: 1,
            transparency: 0,
        },
        radius: 8,
        inherit: ['blur', 'text', 'font', 'textAlign', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'appPopups-items-active': {
        background: {
            source: 'custom',
            color: 'rgba(255,255,255,0.1667)',
            transparency: 3,
            gradient: {
                enabled: true,
                source: 'custom',
                color: 'rgba(255,255,255,0.0725)',
            },
        },
        border: {
            source: 'custom',
            color: 'rgba(255,255,255,0.1275)',
            width: 1,
            transparency: 0,
        },
        radius: 8,
        inherit: ['blur', 'text', 'font', 'textAlign', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'appPopups-items-focusedHover': {
        background: {
            source: 'custom',
            color: 'rgba(255,255,255,0.3412)',
            transparency: 0,
            gradient: {
                enabled: true,
                source: 'custom',
                color: 'rgba(255,255,255,0.1804)',
            },
        },
        border: {
            source: 'custom',
            color: 'rgba(255,255,255,0.2785)',
            width: 1,
            transparency: 0,
        },
        radius: 8,
        inherit: ['blur', 'text', 'font', 'textAlign', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'trayPopups-popups-normal': {
        background: {
            source: 'custom',
            color: 'rgb(54,54,58)',
            transparency: 0,
        },
        border: {
            source: 'custom',
            color: 'rgb(66,66,71)',
            width: 1,
            transparency: 0,
        },
    },
    'trayPopups-trayItems-hover': {
        background: {
            source: 'custom',
            color: 'rgba(255,255,255,0.1177)',
            transparency: 0,
        },
        radius: 6,
        inherit: ['blur', 'border', 'text', 'font', 'textAlign', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'trayPopups-trayItems-pressed': {
        background: {
            source: 'custom',
            color: 'rgba(255,255,255,0.1177)',
            transparency: 0,
        },
        radius: 6,
        inherit: ['blur', 'border', 'text', 'font', 'textAlign', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'trayPopups-trayItems-active': {
        background: {
            source: 'custom',
            color: 'rgba(255,255,255,0.1177)',
            transparency: 0,
        },
        radius: 6,
        inherit: ['blur', 'border', 'text', 'font', 'textAlign', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
};

const ORIGINAL_LIGHT_STYLES = {
    'appButtons-buttons-normal': {
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 100,
        },
        text: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 0,
        },
    },
    'appButtons-buttons-hover': {
        background: {
            source: 'custom',
            color: 'rgba(0,0,0,0.0902)',
            transparency: 0,
            gradient: {
                enabled: true,
                source: 'custom',
                color: 'rgba(0,0,0,0.0902)',
            },
        },
        border: {
            source: 'custom',
            color: 'rgba(0,0,0,0.0902)',
            width: 1,
            transparency: 0,
        },
        radius: 8,
        inherit: ['blur', 'text', 'font', 'textAlign', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'appButtons-buttons-pressed': {
        background: {
            source: 'custom',
            color: 'rgba(0,0,0,0.0902)',
            transparency: 0,
            gradient: {
                enabled: true,
                source: 'custom',
                color: 'rgba(0,0,0,0.0902)',
            },
        },
        border: {
            source: 'custom',
            color: 'rgba(0,0,0,0.0902)',
            width: 1,
            transparency: 0,
        },
        radius: 8,
        inherit: ['blur', 'text', 'font', 'textAlign', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'appButtons-buttons-attention': {
        background: {
            source: 'custom',
            color: 'rgba(0,0,0,0.0902)',
            transparency: 0,
            gradient: {
                enabled: true,
                source: 'custom',
                color: 'rgba(0,0,0,0.0902)',
            },
        },
        border: {
            source: 'custom',
            color: 'rgba(0,0,0,0.0902)',
            width: 1,
            transparency: 0,
        },
        radius: 8,
        inherit: ['blur', 'text', 'font', 'textAlign', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'appButtons-buttons-active': {
        background: {
            source: 'custom',
            color: 'rgba(255,255,255,0.402)',
            transparency: 0,
            gradient: {
                enabled: true,
                source: 'custom',
                color: 'rgba(255,255,255,0.402)',
            },
        },
        border: {
            source: 'custom',
            color: 'rgba(255,255,255,0.402)',
            width: 1,
            transparency: 0,
        },
        radius: 8,
        inherit: ['blur', 'text', 'font', 'textAlign', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'appButtons-buttons-focusedHover': {
        background: {
            source: 'custom',
            color: 'rgba(249,249,249,0.502)',
            transparency: 0,
            gradient: {
                enabled: true,
                source: 'custom',
                color: 'rgba(249,249,249,0.502)',
            },
        },
        border: {
            source: 'custom',
            color: 'rgba(249,249,249,0.502)',
            width: 1,
            transparency: 0,
        },
        radius: 8,
        inherit: ['blur', 'text', 'font', 'textAlign', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'appButtons-buttons-open': {
        background: {
            source: 'custom',
            color: 'rgba(255,255,255,0.702)',
            transparency: 0,
            gradient: {
                enabled: true,
                source: 'custom',
                color: 'rgba(255,255,255,0.702)',
            },
        },
        border: {
            source: 'custom',
            color: 'rgba(255,255,255,0.702)',
            width: 1,
            transparency: 0,
        },
        inherit: ['blur', 'text', 'font', 'textAlign', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'appButtons-badges-normal': {
        background: {
            source: 'custom',
            color: 'rgb(224,27,36)',
            transparency: 0,
        },
        text: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 0,
        },
    },
    'otherButtons-buttons-open': {
        background: {
            source: 'custom',
            color: 'rgba(255,255,255,0.702)',
            transparency: 0,
            gradient: {
                enabled: true,
                source: 'custom',
                color: 'rgba(255,255,255,0.702)',
            },
        },
        border: {
            source: 'custom',
            color: 'rgba(255,255,255,0.702)',
            width: 1,
            transparency: 0,
        },
        inherit: ['blur', 'text', 'font', 'textAlign', 'radius', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    // No tile behind the member icons (user decision 2026-12-21), unlike
    // a fresh install: Background and Border are switched off, keeping the
    // stock colours as the editor does, so switching them on again gives the
    // stock tile.
    'appButtons-folderIcons-normal': {
        background: {
            source: 'theme',
            color: 'rgba(255,255,255,0.1177)',
            transparency: 0,
        },
        border: {
            source: 'theme',
            color: 'rgba(255,255,255,0.1804)',
            width: 1,
            transparency: 0,
        },
    },
    'otherButtons-showDesktop-normal': {
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 100,
        },
        border: {
            source: 'custom',
            color: 'rgba(0,0,0,0.2589)',
            width: 1,
            transparency: 0,
        },
        margin: {
            top: 0,
            right: 0,
            bottom: 0,
            left: 5,
        },
    },
    'otherButtons-showDesktop-hover': {
        background: {
            source: 'custom',
            color: 'rgba(22,21,26,0.2353)',
            transparency: 0,
        },
        inherit: ['blur', 'text', 'font', 'textAlign', 'radius', 'padding', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'otherButtons-showDesktop-pressed': {
        background: {
            source: 'custom',
            color: 'rgba(28,30,36,0.3648)',
            transparency: 0,
        },
        inherit: ['blur', 'border', 'text', 'font', 'textAlign', 'radius', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'otherButtons-showDesktop-active': {
        background: {
            source: 'custom',
            color: 'rgba(39,73,105,0.3922)',
            transparency: 0,
        },
        inherit: ['blur', 'border', 'text', 'font', 'textAlign', 'radius', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'windowPopups-popups-normal': {
        background: {
            source: 'custom',
            color: 'rgba(249,250,253,0.9804)',
            transparency: 0,
            gradient: {
                enabled: true,
                source: 'custom',
                color: 'rgba(230,234,242,0.9804)',
            },
        },
        text: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 0,
        },
    },
    'windowPopups-titles-normal': {
        text: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 0,
        },
    },
    'windowPopups-cards-normal': {
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 100,
        },
        text: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 0,
        },
    },
    'windowPopups-cards-hover': {
        background: {
            source: 'custom',
            color: 'rgba(26,36,52,0.0902)',
            transparency: 0,
        },
        inherit: ['blur', 'border', 'text', 'font', 'textAlign', 'radius', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'windowPopups-cards-pressed': {
        background: {
            source: 'custom',
            color: 'rgba(26,36,52,0.0902)',
            transparency: 0,
        },
        inherit: ['blur', 'border', 'text', 'font', 'textAlign', 'radius', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'windowPopups-closeButtons-normal': {
        background: {
            source: 'custom',
            color: 'rgba(20,28,42,0.0981)',
            transparency: 0,
        },
        text: {
            source: 'custom',
            color: 'rgb(32,33,36)',
            transparency: 0,
        },
        radius: 9,
    },
    'windowPopups-closeButtons-hover': {
        background: {
            source: 'custom',
            color: 'rgba(225,56,62,0.9177)',
            transparency: 0,
        },
        text: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 0,
        },
        radius: 9,
        inherit: ['blur', 'border', 'font', 'textAlign', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'altTab-popups-normal': {
        background: {
            source: 'custom',
            color: 'rgba(249,250,253,0.9804)',
            transparency: 0,
            gradient: {
                enabled: true,
                source: 'custom',
                color: 'rgba(230,234,242,0.9804)',
            },
        },
        border: {
            source: 'custom',
            color: 'rgba(20,28,42,0.1804)',
            width: 1,
            transparency: 0,
        },
        radius: 12,
        text: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 0,
        },
    },
    'altTab-titles-normal': {
        text: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 0,
        },
    },
    'startMenu-popups-normal': {
        background: {
            source: 'custom',
            color: 'rgba(249,250,253,0.9804)',
            transparency: 0,
            gradient: {
                enabled: true,
                source: 'custom',
                color: 'rgba(230,234,242,0.9804)',
            },
        },
        border: {
            source: 'custom',
            color: 'rgba(20,28,42,0.1804)',
            width: 1,
            transparency: 0,
        },
        text: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 0,
        },
    },
    'startMenu-apps-normal': {
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 100,
        },
        text: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 0,
        },
    },
    'startMenu-apps-running': {
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 100,
        },
        inherit: ['blur', 'border', 'text', 'font', 'textAlign', 'radius', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'startMenu-apps-active': {
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 100,
        },
        inherit: ['blur', 'border', 'text', 'font', 'textAlign', 'radius', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'startMenu-apps-hover': {
        background: {
            source: 'custom',
            color: 'rgba(26,36,52,0.0902)',
            transparency: 0,
        },
        radius: 7,
        inherit: ['blur', 'border', 'text', 'font', 'textAlign', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'startMenu-apps-pressed': {
        background: {
            source: 'custom',
            color: 'rgba(26,36,52,0.0902)',
            transparency: 0,
        },
        radius: 7,
        inherit: ['blur', 'border', 'text', 'font', 'textAlign', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'startMenu-search-normal': {
        background: {
            source: 'custom',
            color: 'rgba(255,255,255,0.8197)',
            transparency: 0,
        },
        border: {
            source: 'custom',
            color: 'rgba(30,40,56,0.1804)',
            width: 1,
            transparency: 0,
        },
        radius: null,
        text: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 0,
        },
    },
    'startMenu-search-active': {
        background: {
            source: 'custom',
            color: 'rgba(255,255,255,0.8197)',
            transparency: 0,
        },
        border: {
            source: 'custom',
            color: 'rgba(24,119,201,0.7216)',
            width: 1,
            transparency: 0,
        },
        radius: null,
        inherit: ['blur', 'text', 'font', 'textAlign', 'radius', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'startMenu-headings-normal': {
        text: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 0,
        },
    },
    'appPopups-popups-normal': {
        background: {
            source: 'custom',
            color: 'rgba(249,250,253,0.851)',
            transparency: 0,
            gradient: {
                enabled: true,
                source: 'custom',
                color: 'rgba(230,234,242,0.851)',
            },
        },
        border: {
            source: 'custom',
            color: 'rgba(0,0,0,0.1177)',
            width: 1,
            transparency: 0,
        },
        text: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 0,
        },
    },
    'appPopups-titles-normal': {
        text: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 0,
        },
    },
    'appPopups-items-normal': {
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 100,
        },
        text: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 0,
        },
    },
    'appPopups-items-hover': {
        background: {
            source: 'custom',
            color: 'rgba(0,0,0,0.0902)',
            transparency: 0,
            gradient: {
                enabled: true,
                source: 'custom',
                color: 'rgba(0,0,0,0.0902)',
            },
        },
        border: {
            source: 'custom',
            color: 'rgba(0,0,0,0.0902)',
            width: 1,
            transparency: 0,
        },
        radius: 8,
        inherit: ['blur', 'text', 'font', 'textAlign', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'appPopups-items-pressed': {
        background: {
            source: 'custom',
            color: 'rgba(0,0,0,0.0902)',
            transparency: 0,
            gradient: {
                enabled: true,
                source: 'custom',
                color: 'rgba(0,0,0,0.0902)',
            },
        },
        border: {
            source: 'custom',
            color: 'rgba(0,0,0,0.0902)',
            width: 1,
            transparency: 0,
        },
        radius: 8,
        inherit: ['blur', 'text', 'font', 'textAlign', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'appPopups-items-attention': {
        background: {
            source: 'custom',
            color: 'rgba(0,0,0,0.0902)',
            transparency: 0,
            gradient: {
                enabled: true,
                source: 'custom',
                color: 'rgba(0,0,0,0.0902)',
            },
        },
        border: {
            source: 'custom',
            color: 'rgba(0,0,0,0.0902)',
            width: 1,
            transparency: 0,
        },
        radius: 8,
        inherit: ['blur', 'text', 'font', 'textAlign', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'appPopups-items-active': {
        background: {
            source: 'custom',
            color: 'rgba(0,0,0,0.0843)',
            transparency: 3,
            gradient: {
                enabled: true,
                source: 'custom',
                color: 'rgba(0,0,0,0.0843)',
            },
        },
        border: {
            source: 'custom',
            color: 'rgba(0,0,0,0.0725)',
            width: 1,
            transparency: 3,
        },
        radius: 8,
        inherit: ['blur', 'text', 'font', 'textAlign', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'appPopups-items-focusedHover': {
        background: {
            source: 'custom',
            color: 'rgba(0,0,0,0.1373)',
            transparency: 0,
            gradient: {
                enabled: true,
                source: 'custom',
                color: 'rgba(0,0,0,0.1373)',
            },
        },
        border: {
            source: 'custom',
            color: 'rgba(0,0,0,0.1177)',
            width: 1,
            transparency: 0,
        },
        radius: 8,
        inherit: ['blur', 'text', 'font', 'textAlign', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'trayPopups-popups-normal': {
        background: {
            source: 'custom',
            color: 'rgba(233,233,238,0.8197)',
            transparency: 0,
        },
        border: {
            source: 'custom',
            color: 'rgba(206,206,214,0.8197)',
            width: 1,
            transparency: 0,
        },
        text: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 0,
        },
    },
    'trayPopups-trayItems-normal': {
        background: {
            source: 'custom',
            color: 'rgb(255,255,255)',
            transparency: 100,
        },
        text: {
            source: 'custom',
            color: 'rgb(0,0,0)',
            transparency: 0,
        },
    },
    'trayPopups-trayItems-hover': {
        background: {
            source: 'custom',
            color: 'rgba(0,0,0,0.1099)',
            transparency: 0,
        },
        radius: 6,
        inherit: ['blur', 'border', 'text', 'font', 'textAlign', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'trayPopups-trayItems-pressed': {
        background: {
            source: 'custom',
            color: 'rgba(0,0,0,0.1099)',
            transparency: 0,
        },
        radius: 6,
        inherit: ['blur', 'border', 'text', 'font', 'textAlign', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
    'trayPopups-trayItems-active': {
        background: {
            source: 'custom',
            color: 'rgba(0,0,0,0.1099)',
            transparency: 0,
        },
        radius: 6,
        inherit: ['blur', 'border', 'text', 'font', 'textAlign', 'padding', 'margin', 'iconSize', 'shadow', 'glow', 'iconShadow', 'textShadow', 'highlightEffect'],
    },
};

export const ORIGINAL_SETS = Object.freeze({
    originalDark: {
        name: N_('Original Dark'),
        partsRevision: PARTS_REVISION,
        styles: ORIGINAL_DARK_STYLES,
        settings: {},
        theme: 'dark',
    },
    originalLight: {
        name: N_('Original Light'),
        partsRevision: PARTS_REVISION,
        styles: ORIGINAL_LIGHT_STYLES,
        settings: {},
        theme: 'light',
    },
});
