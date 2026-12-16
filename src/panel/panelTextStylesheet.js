// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';

import {DOCK_BOX_NAME} from '../integration/blurMyShellRuntime.js';
import {themeTextTransparencyCss} from '../shared/surfaceStyle.js';
import {fontDescriptionStyle} from '../shared/fontStyle.js';
import {PANEL_TOUCHED_CLASS, PANEL_UNTOUCHED_CLASS, TOUCHED_PREFIX} from '../shared/panelTouchedKeys.js';

// The text color and font of the style of the taskbar and of the Dock. The
// stylesheet rules of the panel buttons set their own color and font, so the
// text is styled by a stylesheet of its own instead of the panel: it reaches
// every panel of the taskbar or the Dock, and an inline style of a label,
// such as the custom font of the clock or the style of the application
// labels, still wins. Menus and popups are not in the panel.
const PANELS = Object.freeze([
    {prefix: '', box: 'panelBox'},
    {prefix: 'dock-', box: DOCK_BOX_NAME},
]);

const FIELDS = ['panel-text-color-enabled', 'panel-text-color', 'panel-theme-text-transparency', 'panel-font'];

// A panel a window touches takes the text of the style for a touching
// window. Each rule reaches the panels in one state only, so a text color or
// font the style for a touching window leaves to the theme is not the one of
// the panel style.
const LOOKS = Object.freeze([
    {keyPrefix: '', selector: `.${PANEL_UNTOUCHED_CLASS}`},
    {keyPrefix: TOUCHED_PREFIX, selector: `.${PANEL_TOUCHED_CLASS}`},
]);

export const PANEL_TEXT_KEYS = Object.freeze(
    PANELS.flatMap(({prefix}) => LOOKS.flatMap(({keyPrefix}) =>
        FIELDS.map(field => `${prefix}${keyPrefix}${field}`)))
);

function panelTextRule(settings, {prefix, box}, {keyPrefix, selector}) {
    const key = field => `${prefix}${keyPrefix}${field}`;
    const custom = settings.get_boolean(key('panel-text-color-enabled'));
    let declarations = themeTextTransparencyCss(settings.get_int(key('panel-theme-text-transparency')), custom);
    if (custom)
        declarations += `color: ${settings.get_string(key('panel-text-color'))}; `;
    const font = settings.get_string(key('panel-font'));
    if (font)
        declarations += fontDescriptionStyle(font);
    if (!declarations)
        return '';

    const panel = `#${box} #panel${selector}`;
    return `${panel} .panel-button StLabel,\n` +
        `${panel} .simple-taskbar-app-label {\n    ${declarations}\n}\n`;
}

export class PanelTextStylesheet {
    constructor(settings, uuid) {
        this._settings = settings;
        this._file = Gio.File.new_for_path(GLib.build_filenamev([
            GLib.get_user_runtime_dir(), uuid, 'panel-text.css',
        ]));
        this._css = '';
        this._loaded = false;
        for (const key of PANEL_TEXT_KEYS)
            this._settings.connectObject(`changed::${key}`, () => this._sync(), this);
        this._sync();
    }

    destroy() {
        this._settings.disconnectObject(this);
        this._unload();
        this._settings = null;
    }

    _theme() {
        return St.ThemeContext.get_for_stage(global.stage).get_theme();
    }

    _sync() {
        const css = PANELS.flatMap(panel =>
            LOOKS.map(look => panelTextRule(this._settings, panel, look))).join('');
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
        this._theme().load_stylesheet(this._file);
        this._loaded = true;
    }

    _unload() {
        this._css = '';
        if (!this._loaded)
            return;

        this._loaded = false;
        this._theme().unload_stylesheet(this._file);
        try {
            this._file.delete(null);
        } catch (error) {
            logError(error, 'Simple Taskbar: could not remove the panel text stylesheet');
        }
    }
}
