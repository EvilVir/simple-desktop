// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';

import {fontDescriptionStyle} from '../shared/fontStyle.js';
import {
    MENU_ITEM_STYLE_KEYS,
    MENU_ITEM_STYLE_SCOPES,
    menuItemSurfaceKeys,
} from '../shared/menuItemStyleScopes.js';
import {cssRgba, resolveSurface, surfaceCss} from '../shared/surfaceStyle.js';

const HIGHLIGHT_STATES = [':hover', ':focus', ':active', ':checked'];

const states = (selectors, pseudoClasses = HIGHLIGHT_STATES) =>
    selectors.flatMap(selector => pseudoClasses.map(pseudo => `${selector}${pseudo}`));

const SYSTEM_BUTTONS = [
    '.quick-settings .quick-toggle',
    '.quick-settings .icon-button',
];
const SYSTEM_BUTTON_TEXT = [
    '.quick-settings .quick-toggle .quick-toggle-title',
    '.quick-settings .quick-toggle .quick-toggle-subtitle',
    '.quick-settings .quick-toggle .quick-toggle-icon',
];
const CLOCK_WIDGETS = [
    '.datemenu-popover .datemenu-today-button',
    '.datemenu-popover .calendar',
    '.datemenu-popover .events-button',
    '.datemenu-popover .world-clocks-button',
    '.datemenu-popover .weather-button',
];
// The theme draws each part of the calendar as a pill in the colour of the
// menu, so only their states take the highlight, and the pills at rest let
// the background of the widget show.
const CALENDAR_PARTS = [
    '.datemenu-popover .calendar .calendar-month-label',
    '.datemenu-popover .calendar .calendar-day-heading',
    '.datemenu-popover .calendar .calendar-day',
    '.datemenu-popover .calendar .pager-button',
];
const CLOCK_WIDGET_TEXT = [
    '.datemenu-popover .datemenu-today-button .day-label',
    '.datemenu-popover .datemenu-today-button .date-label',
    '.datemenu-popover .events-button .events-title',
    '.datemenu-popover .world-clocks-button .world-clocks-header',
    '.datemenu-popover .weather-button .weather-header',
];
const NOTIFICATIONS = [
    '.datemenu-popover .message',
    '.datemenu-popover .message-list-clear-button',
];
const NOTIFICATION_TEXT = [
    '.datemenu-popover .message .message-title',
    '.datemenu-popover .message .message-body',
    '.datemenu-popover .message .message-header',
];
const SLIDER = '.quick-settings .slider';

// Each place styles its selectors with its whole style, and the text of the
// text selectors, whose theme rules set a colour of their own. A highlight
// place styles the hovered, focused, pressed and checked states, and the
// selected day of the calendar.
const RULES = [
    {placeId: 'systemButtons', selectors: SYSTEM_BUTTONS, text: SYSTEM_BUTTON_TEXT},
    {
        placeId: 'systemButtonsHighlight',
        selectors: states(SYSTEM_BUTTONS),
        text: SYSTEM_BUTTON_TEXT.map(selector =>
            selector.replace('.quick-toggle ', '.quick-toggle:checked ')),
    },
    {placeId: 'systemSliders', slider: 'track'},
    {placeId: 'systemSlidersHighlight', slider: 'fill'},
    {
        placeId: 'clockWidgets',
        selectors: CLOCK_WIDGETS,
        text: CLOCK_WIDGET_TEXT,
        clear: CALENDAR_PARTS,
    },
    {
        placeId: 'clockWidgetsHighlight',
        selectors: [
            ...states(CLOCK_WIDGETS),
            ...states(CALENDAR_PARTS),
            '.datemenu-popover .calendar .calendar-day:selected',
        ],
        text: [],
    },
    {placeId: 'clockNotifications', selectors: NOTIFICATIONS, text: NOTIFICATION_TEXT},
    {
        placeId: 'clockNotificationsHighlight',
        selectors: states(NOTIFICATIONS, [':hover', ':focus', ':active']),
        text: [],
    },
];

// A style with the background of the theme keeps the background of the
// theme and still draws its border and text.
const KEEP_BACKGROUND = Object.freeze({
    dark: {start: [0, 0, 0, 0], end: [0, 0, 0, 0], direction: null},
    light: {start: [0, 0, 0, 0], end: [0, 0, 0, 0], direction: null},
});

// The theme rules of the states are more specific than these selectors, so
// every declaration overrides it.
function important(css) {
    return css.split(';')
        .map(declaration => declaration.trim())
        .filter(Boolean)
        .map(declaration => `${declaration.replace(/\s*!important$/, '')} !important;`)
        .join(' ');
}

function itemSurface(settings, prefix) {
    if (!settings.get_boolean(`${prefix}-style-override`))
        return null;

    return resolveSurface(settings, menuItemSurfaceKeys(prefix), {fallback: KEEP_BACKGROUND});
}

function textCss(surface) {
    let css = '';
    if (surface.text.color)
        css += `color: ${cssRgba(surface.text.color)}; `;
    if (surface.text.font)
        css += fontDescriptionStyle(surface.text.font);
    return css;
}

function itemCss(surface) {
    let css = surface.custom
        ? surfaceCss({...surface, border: null, text: null})
        : '';
    if (surface.border) {
        css += `border-color: ${cssRgba(surface.border)}; ` +
            `border-width: ${surface.borderWidth}px; border-style: solid; `;
    }
    return css + textCss(surface);
}

// A slider has no surface of its own: the track takes the background and
// border of the Sliders style, the filled part and the handle those of the
// Slider Fill style. A gradient uses its first colour.
function sliderCss(surface, part) {
    let css = '';
    if (part === 'track') {
        if (surface.custom)
            css += `-barlevel-background-color: ${cssRgba(surface.start)}; `;
        if (surface.border) {
            css += `-barlevel-border-color: ${cssRgba(surface.border)}; ` +
                `-barlevel-border-width: ${surface.borderWidth}px; `;
        }
    } else {
        if (surface.custom) {
            css += `-barlevel-active-background-color: ${cssRgba(surface.start)}; ` +
                `color: ${cssRgba(surface.start)}; `;
        }
        if (surface.border) {
            css += `-slider-handle-border-color: ${cssRgba(surface.border)}; ` +
                `-slider-handle-border-width: ${surface.borderWidth}px; `;
        }
    }
    return css;
}

function ruleCss(selectors, css) {
    css = important(css);
    return selectors.length && css ? `${selectors.join(',\n')} {\n    ${css}\n}\n` : '';
}

export function shellMenuItemCss(settings) {
    let css = '';
    for (const rule of RULES) {
        const surface = itemSurface(settings, MENU_ITEM_STYLE_SCOPES[rule.placeId]);
        if (!surface)
            continue;

        if (rule.slider) {
            css += ruleCss([SLIDER], sliderCss(surface, rule.slider));
            continue;
        }
        css += ruleCss(rule.selectors, itemCss(surface));
        css += ruleCss(rule.text, textCss(surface));
        if (rule.clear && surface.custom)
            css += ruleCss(rule.clear, 'background-gradient-direction: none; background-color: transparent;');
    }
    return css;
}

// The stylesheet of the items inside the system menu and the clock menu:
// their buttons, sliders, widgets and notifications. Shell creates these
// items on demand and draws their states from its theme, so they are styled
// by a stylesheet loaded on the theme rather than per actor. Items whose
// place has no style keep the look of the theme.
export class ShellMenuItemStylesheet {
    constructor(settings, uuid) {
        this._settings = settings;
        this._file = Gio.File.new_for_path(GLib.build_filenamev([
            GLib.get_user_runtime_dir(), uuid, 'menu-items.css',
        ]));
        this._css = '';
        this._theme = null;
        for (const key of MENU_ITEM_STYLE_KEYS)
            this._settings.connectObject(`changed::${key}`, () => this._sync(), this);
        // A theme loaded again drops the stylesheets of the old one. Loading
        // a stylesheet also reports a change, of the same theme.
        const context = St.ThemeContext.get_for_stage(global.stage);
        context.connectObject('changed', () => {
            if (!this._theme || context.get_theme() === this._theme)
                return;

            this._theme = null;
            this._css = '';
            this._sync();
        }, this);
        this._sync();
    }

    destroy() {
        this._settings.disconnectObject(this);
        St.ThemeContext.get_for_stage(global.stage).disconnectObject(this);
        this._unload();
        this._settings = null;
    }

    _sync() {
        const css = shellMenuItemCss(this._settings);
        if (css === this._css)
            return;

        this._unload();
        this._css = css;
        if (!css)
            return;

        try {
            this._file.get_parent().make_directory_with_parents(null);
        } catch (error) {
            if (!error.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.EXISTS))
                throw error;
        }
        this._file.replace_contents(new TextEncoder().encode(css), null, false,
            Gio.FileCreateFlags.REPLACE_DESTINATION, null);
        this._theme = St.ThemeContext.get_for_stage(global.stage).get_theme();
        this._theme.load_stylesheet(this._file);
    }

    _unload() {
        this._css = '';
        if (!this._theme)
            return;

        this._theme.unload_stylesheet(this._file);
        this._theme = null;
        try {
            this._file.delete(null);
        } catch (error) {
            if (!error.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND))
                logError(error, 'Simple Taskbar: could not remove the menu item stylesheet');
        }
    }
}
