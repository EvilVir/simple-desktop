// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Gio from 'gi://Gio';
import St from 'gi://St';

import {cssRgba, surfaceCss} from '../shared/surfaceStyle.js';
import {styleSignal} from '../shared/styleService.js';
import {shellMenusUseLightTheme} from '../themeUtils.js';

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
    // The theme draws each part of the calendar as a pill of its own.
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
const CLOCK_WIDGET_HIGHLIGHTS = CLOCK_WIDGETS;
const NOTIFICATIONS = [
    '.datemenu-popover .message',
    '.datemenu-popover .message-list-clear-button',
];
const NOTIFICATION_TEXT = [
    '.datemenu-popover .message .message-title',
    '.datemenu-popover .message .message-body',
    '.datemenu-popover .message .message-header',
];

// Each element styles the given selectors with its whole surface, and only
// the text of the text selectors, whose theme rules set a colour of their
// own. A highlight element styles the hovered, focused, pressed and checked
// states, and the selected calendar day.
const RULES = [
    {elementId: 'systemButtons', selectors: SYSTEM_BUTTONS, text: SYSTEM_BUTTON_TEXT},
    {
        elementId: 'systemButtonsHighlight',
        selectors: states(SYSTEM_BUTTONS),
        text: SYSTEM_BUTTON_TEXT.map(selector =>
            selector.replace('.quick-toggle ', '.quick-toggle:checked ')),
    },
    {elementId: 'systemSliders', slider: 'track'},
    {elementId: 'systemSlidersHighlight', slider: 'fill'},
    {elementId: 'clockWidgets', selectors: CLOCK_WIDGETS, text: CLOCK_WIDGET_TEXT},
    {
        elementId: 'clockWidgetsHighlight',
        selectors: [
            ...states(CLOCK_WIDGET_HIGHLIGHTS),
            '.datemenu-popover .calendar .calendar-day:selected',
        ],
        text: [],
    },
    {elementId: 'clockNotifications', selectors: NOTIFICATIONS, text: NOTIFICATION_TEXT},
    {
        elementId: 'clockNotificationsHighlight',
        selectors: states(NOTIFICATIONS, [':hover', ':focus', ':active']),
        text: [],
    },
];

const ELEMENT_IDS = RULES.map(rule => rule.elementId);
const SLIDER = '.quick-settings .slider';

// Every declaration overrides the theme, whose state rules are more
// specific than the plain selectors here.
function important(css) {
    return css.split(';')
        .map(declaration => declaration.trim())
        .filter(Boolean)
        .map(declaration => declaration.endsWith('!important')
            ? `${declaration};`
            : `${declaration} !important;`)
        .join(' ');
}

function textCss(surface) {
    return surface.text.color ? `color: ${cssRgba(surface.text.color)};` : '';
}

// A slider has no surface of its own: the track takes the background and
// border of the Sliders style, the filled part and the handle those of the
// Sliders Highlight style. A gradient uses its first colour.
function sliderCss(surface, part) {
    let css = '';
    if (part === 'track') {
        if (surface.start)
            css += `-barlevel-background-color: ${cssRgba(surface.start)}; `;
        if (surface.border) {
            css += `-barlevel-border-color: ${cssRgba(surface.border)}; ` +
                `-barlevel-border-width: ${surface.borderWidth}px; `;
        }
    } else {
        if (surface.start) {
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
    return selectors.length && css ? `${selectors.join(',\n')} { ${css} }\n` : '';
}

// The stylesheet of the items inside the system menu and the clock menu:
// their buttons, sliders, widgets and notifications. Shell creates these
// items on demand and draws their states from its theme, so they are
// styled with a stylesheet loaded on the theme rather than per actor.
export class ShellMenuItemStylesheet {
    constructor(settings) {
        this._settings = settings;
        this._file = null;
        this._css = '';
    }

    enable() {
        for (const elementId of ELEMENT_IDS)
            this._settings.connectObject(styleSignal(elementId), () => this._sync(), this);
        St.Settings.get().connectObject('notify::color-scheme', () => this._sync(), this);
        St.ThemeContext.get_for_stage(global.stage).connectObject(
            'changed', () => this._sync(), this);
        this._sync();
    }

    destroy() {
        this._settings.disconnectObject(this);
        St.Settings.get().disconnectObject(this);
        St.ThemeContext.get_for_stage(global.stage).disconnectObject(this);
        this._unload();
        this._settings = null;
    }

    _stylesheet() {
        const styles = this._settings.styles;
        const light = shellMenusUseLightTheme();
        let css = '';
        for (const rule of RULES) {
            const surface = styles.surface(rule.elementId, {light});
            if (!surface)
                continue;

            if (rule.slider) {
                css += ruleCss([SLIDER], sliderCss(surface, rule.slider));
                continue;
            }
            css += ruleCss(rule.selectors, surfaceCss(surface));
            css += ruleCss(rule.text, textCss(surface));
        }
        return css;
    }

    _sync() {
        const css = this._stylesheet();
        const theme = St.ThemeContext.get_for_stage(global.stage).get_theme();
        const loaded = this._file && theme.get_custom_stylesheets()
            .some(file => file.equal(this._file));
        // A reloaded theme keeps the stylesheets loaded on the old one; one
        // that lost them gets them again.
        if (css === this._css && (loaded || !css))
            return;

        this._unload();
        this._css = css;
        if (!css)
            return;

        const [file, stream] = Gio.File.new_tmp('simple-taskbar-menu-items-XXXXXX.css');
        stream.output_stream.write_all(new TextEncoder().encode(css), null);
        stream.close(null);
        this._file = file;
        try {
            theme.load_stylesheet(file);
        } catch (error) {
            logError(error, 'Simple Taskbar: cannot load the menu item stylesheet');
        }
    }

    _unload() {
        if (!this._file)
            return;

        const theme = St.ThemeContext.get_for_stage(global.stage).get_theme();
        theme.unload_stylesheet(this._file);
        try {
            this._file.delete(null);
        } catch (error) {
            if (!error.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND))
                logError(error);
        }
        this._file = null;
        this._css = '';
    }
}
