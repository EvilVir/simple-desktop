// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {GLASS_SETTINGS} from './builtinStyleSettings.js';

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
