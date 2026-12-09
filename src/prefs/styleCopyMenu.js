// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Gtk from 'gi://Gtk';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {
    HIGHLIGHT_STYLE_FIELDS,
    HIGHLIGHT_STYLE_SCOPES,
    highlightOverrideKey,
} from '../shared/highlightStyleScopes.js';
import {
    GLOBAL_POPUP_SURFACE_KEYS,
    POPUP_STYLE_SCOPES,
    popupScopeSurfaceKeys,
} from '../shared/popupStyleSettings.js';
import {SURFACE_KEYS} from '../shared/surfaceStyle.js';
import {themedKey} from '../shared/themedKeys.js';

function popupScopeNames() {
    return new Map([
        [POPUP_STYLE_SCOPES.folderPopup, _('Folder Popup')],
        [POPUP_STYLE_SCOPES.clock, _('Clock Menu')],
        [POPUP_STYLE_SCOPES.system, _('System Menu')],
        [POPUP_STYLE_SCOPES.tray, _('Tray Icon Arrow Menu')],
        [POPUP_STYLE_SCOPES.folderMenu, _('Folder Menu')],
        [POPUP_STYLE_SCOPES.startMenu, _('Start Menu')],
        [POPUP_STYLE_SCOPES.preview, _('Window Previews')],
    ]);
}

const PREVIEW_HIGHLIGHT = 'window-preview-highlight';

function highlightScopeNames() {
    return new Map([
        [HIGHLIGHT_STYLE_SCOPES.folderPopup, _('Folder Popup Highlight')],
        [HIGHLIGHT_STYLE_SCOPES.startButton, _('Start Button Highlight')],
        [HIGHLIGHT_STYLE_SCOPES.clock, _('Clock Highlight')],
        [HIGHLIGHT_STYLE_SCOPES.system, _('System Menu Button Highlight')],
        [HIGHLIGHT_STYLE_SCOPES.tray, _('Tray Icon Arrow Highlight')],
        [HIGHLIGHT_STYLE_SCOPES.folderMenu, _('Folder Menu Button Highlight')],
        [PREVIEW_HIGHLIGHT, _('Window Preview Highlight')],
    ]);
}

// Each style is a table of field to dark key, with the switch that turns it
// on as an override.
function popupStyle(scope) {
    return {fields: popupScopeSurfaceKeys(scope), overrideKey: `${scope}-style-override`};
}

function highlightFields(fieldKey) {
    return Object.fromEntries(Object.entries(HIGHLIGHT_STYLE_FIELDS)
        .map(([key, field]) => [field, fieldKey(key, field)]));
}

function highlightStyle(scope) {
    if (scope === PREVIEW_HIGHLIGHT) {
        const keys = SURFACE_KEYS.previewHighlight;
        return {
            fields: {
                'custom-color-enabled': keys.customEnabled,
                'color': keys.color,
                'gradient-enabled': keys.gradientEnabled,
                'gradient-color': keys.gradientColor,
                'gradient-direction': keys.direction,
                'transparency': keys.transparency,
                'border-custom-color-enabled': keys.borderCustomEnabled,
                'border-color': keys.borderColor,
                'border-transparency': keys.borderTransparency,
                'blur-enabled': 'window-preview-highlight-blur-enabled',
                'blur-radius': 'window-preview-highlight-blur-radius',
            },
            overrideKey: keys.customEnabled,
        };
    }
    return {
        fields: highlightFields((_key, field) => `${scope}-${field}`),
        overrideKey: highlightOverrideKey(scope),
    };
}

function themed(fields, light) {
    return Object.fromEntries(Object.entries(fields)
        .map(([field, key]) => [field, themedKey(key, light)]));
}

// The styles another place can copy: the style it overrides, its own values
// of the other theme, and every other override of the same kind that is on.
function popupSources(settings, scope, light) {
    const names = popupScopeNames();
    return [
        {label: _('Menus and Popups'), fields: GLOBAL_POPUP_SURFACE_KEYS[light ? 'light' : 'dark']},
        {
            label: light ? _('This Style in the Dark Theme') : _('This Style in the Light Theme'),
            fields: themed(popupStyle(scope).fields, !light),
        },
        null,
        ...[...names].filter(([other]) => other !== scope &&
            settings.get_boolean(themedKey(popupStyle(other).overrideKey, light)))
            .map(([other, label]) => ({label, fields: themed(popupStyle(other).fields, light)})),
    ];
}

function highlightSources(settings, scope, light) {
    const names = highlightScopeNames();
    return [
        {
            label: _('Application Icon Highlight'),
            fields: themed(highlightFields(key => key), light),
        },
        {
            label: light ? _('This Style in the Dark Theme') : _('This Style in the Light Theme'),
            fields: themed(highlightStyle(scope).fields, !light),
        },
        null,
        ...[...names].filter(([other]) => other !== scope &&
            settings.get_boolean(themedKey(highlightStyle(other).overrideKey, light)))
            .map(([other, label]) => ({label, fields: themed(highlightStyle(other).fields, light)})),
    ];
}

// Copies the fields both styles have. A field without a theme is the same
// key in both themes and is left as it is.
function copyStyle(settings, source, target) {
    for (const [field, key] of Object.entries(target)) {
        const sourceKey = source[field];
        if (sourceKey && sourceKey !== key)
            settings.set_value(key, settings.get_value(sourceKey));
    }
}

// Copying into a place also turns its override on, so the copy shows.
function addCopyButton(expander, settings, getSources, getTarget, overrideKey) {
    const base = settings.baseSettings ?? settings;
    const box = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL});
    const popover = new Gtk.Popover({child: box});
    const button = new Gtk.MenuButton({
        icon_name: 'edit-copy-symbolic',
        tooltip_text: _('Copy another style'),
        valign: Gtk.Align.CENTER,
        popover,
    });
    button.add_css_class('flat');
    popover.connect('show', () => {
        for (let child = box.get_first_child(); child; child = box.get_first_child())
            box.remove(child);
        const light = settings.light ?? false;
        const sources = getSources(base, light);
        if (sources.at(-1) === null)
            sources.pop();
        for (const source of sources) {
            if (!source) {
                box.append(new Gtk.Separator({margin_top: 4, margin_bottom: 4}));
                continue;
            }
            const label = new Gtk.Label({label: source.label, xalign: 0});
            label.add_css_class('body');
            const item = new Gtk.Button({child: label, halign: Gtk.Align.FILL});
            item.add_css_class('flat');
            item.connect('clicked', () => {
                popover.popdown();
                copyStyle(base, source.fields, getTarget(light));
                base.set_boolean(themedKey(overrideKey, light), true);
            });
            box.append(item);
        }
    });
    expander.add_suffix(button);
}

export function addPopupStyleCopyButton(expander, settings, scope) {
    addCopyButton(expander, settings,
        (base, light) => popupSources(base, scope, light),
        light => themed(popupStyle(scope).fields, light),
        popupStyle(scope).overrideKey);
}

export function addHighlightStyleCopyButton(expander, settings, scope) {
    addCopyButton(expander, settings,
        (base, light) => highlightSources(base, scope, light),
        light => themed(highlightStyle(scope).fields, light),
        highlightStyle(scope).overrideKey);
}

export {PREVIEW_HIGHLIGHT};
