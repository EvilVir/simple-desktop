// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {syncSurfaceGradient} from '../shared/gradientPaint.js';

import {MENU_ITEM_STYLE_KEYS, MENU_ITEM_STYLE_SCOPES} from '../shared/menuItemStyleScopes.js';
import {plainStyleCss, plainStyleSurface} from '../shared/plainStyle.js';
import {cssRgba, needsGradientPaint, surfaceTextCss} from '../shared/surfaceStyle.js';

const GRADIENT_ANGLE = '-simple-taskbar-gradient-angle';
const GRADIENT_MIDPOINT = '-simple-taskbar-gradient-midpoint';
const GRADIENT_START = '-simple-taskbar-gradient-start';
const GRADIENT_END = '-simple-taskbar-gradient-end';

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

// The theme rules of the states are more specific than these selectors, so
// every declaration overrides it.
function important(css) {
    return css.split(';')
        .map(declaration => declaration.trim())
        .filter(Boolean)
        .map(declaration => `${declaration.replace(/\s*!important$/, '')} !important;`)
        .join(' ');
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
    const customGradients = RULES.some(rule => !rule.slider &&
        needsGradientPaint(plainStyleSurface(settings, MENU_ITEM_STYLE_SCOPES[rule.placeId])));
    for (const rule of RULES) {
        const surface = plainStyleSurface(settings, MENU_ITEM_STYLE_SCOPES[rule.placeId]);
        if (!surface)
            continue;

        if (rule.slider) {
            css += ruleCss([SLIDER], sliderCss(surface, rule.slider));
            continue;
        }
        const painted = needsGradientPaint(surface);
        let style = plainStyleCss(surface, {painted});
        // Let St choose the winning gradient along with the rest of the state.
        if (painted) {
            const {angle, midpoint} = surface.gradient;
            style += `${GRADIENT_ANGLE}: ${angle}px; ${GRADIENT_MIDPOINT}: ${midpoint}px; ` +
                `${GRADIENT_START}: ${cssRgba(surface.start)}; ${GRADIENT_END}: ${cssRgba(surface.end)}; `;
        } else if (customGradients && surface.custom) {
            style += `${GRADIENT_ANGLE}: -1px; `;
        }
        css += ruleCss(rule.selectors, style);
        css += ruleCss(rule.text, surfaceTextCss(surface));
        if (rule.clear && surface.custom)
            css += ruleCss(rule.clear, 'background-gradient-direction: none; background-color: transparent; ' +
                (customGradients ? `${GRADIENT_ANGLE}: -1px;` : ''));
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
        this._gradientActors = new Set();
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
        if (css.includes(GRADIENT_MIDPOINT)) {
            for (const name of ['quickSettings', 'dateMenu']) {
                const box = Main.panel.statusArea[name]?.menu?.box;
                if (box)
                    this._watchGradientActors(box);
            }
        }
    }

    _watchGradientActors(actor) {
        if (this._gradientActors.has(actor))
            return;

        this._gradientActors.add(actor);
        actor.connectObject(
            'child-added', (_actor, child) => this._watchGradientActors(child),
            'destroy', () => this._gradientActors.delete(actor), this);
        if (actor instanceof St.Widget) {
            actor.connectObject('style-changed', () => this._syncGradient(actor), this);
            this._syncGradient(actor);
        }
        for (const child of actor.get_children())
            this._watchGradientActors(child);
    }

    _syncGradient(actor) {
        if (!actor.get_stage())
            return;

        const node = actor.get_theme_node();
        const [found, scaledAngle] = node.lookup_length(GRADIENT_ANGLE, false);
        if (!found || scaledAngle < 0) {
            syncSurfaceGradient(actor, null);
            return;
        }

        const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        const [, scaledMidpoint] = node.lookup_length(GRADIENT_MIDPOINT, false);
        const color = key => {
            const [, rgba] = node.lookup_color(key, false);
            return [rgba.red, rgba.green, rgba.blue, rgba.alpha / 255];
        };
        syncSurfaceGradient(actor, {
            start: color(GRADIENT_START),
            end: color(GRADIENT_END),
            gradient: {angle: scaledAngle / scale, midpoint: scaledMidpoint / scale},
        });
    }

    _unload() {
        for (const actor of this._gradientActors) {
            actor.disconnectObject(this);
            if (actor instanceof St.Widget)
                syncSurfaceGradient(actor, null);
        }
        this._gradientActors.clear();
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
