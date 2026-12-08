// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Gtk from 'gi://Gtk';
import Pango from 'gi://Pango';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {addClockMenuLayoutGroup, CLOCK_MENU_LAYOUT_KEYS} from './clockMenuLayoutGroup.js';
import {addFontRows} from './fontRows.js';
import {addHighlightStyleOverrideRows} from './highlightOverrideRows.js';
import {addPopupStyleOverrideRows} from './popupAppearanceGroup.js';
import {
    addToggleChoiceRow,
    createPreferencesDialogButton,
    PreferencesOptionsDialog,
    createSwitchExpanderRow,
    createSwitchRow,
} from './preferencesWidgets.js';
import {formatClockPattern, WINDOWS_DATE_FORMATS} from '../shared/clockFormat.js';
import {clockStyleKey} from '../shared/panelModeSettings.js';
import {HIGHLIGHT_STYLE_SCOPES, highlightScopeKeys} from '../shared/highlightStyleScopes.js';
import {
    POPUP_STYLE_SCOPES,
    popupStyleOverrideKeys,
} from '../shared/popupStyleSettings.js';

const CUSTOM_FORMAT_KEY = 'clock-custom-format';
const CUSTOM_ALIGNMENT_KEY = 'clock-custom-alignment';
const PREVIEW_ALIGNMENTS = {
    left: {xalign: 0, justify: Gtk.Justification.LEFT},
    center: {xalign: 0.5, justify: Gtk.Justification.CENTER},
    right: {xalign: 1, justify: Gtk.Justification.RIGHT},
};
const PREVIEW_SCALE = 1.6;

export function createClockOptionsButton(settings) {
    return createPreferencesDialogButton(
        settings,
        _('Clock Options'),
        ClockOptionsDialog
    );
}

export const ClockOptionsDialog = GObject.registerClass(
class ClockOptionsDialog extends PreferencesOptionsDialog {
    constructor({settings, parent}) {
        super({
            settings,
            parent,
            title: _('Clock'),
            width: 560,
            height: 720,
        });

        this._styleKey = clockStyleKey(settings);
        const desktopSettings = new Gio.Settings({
            schema_id: 'org.gnome.desktop.interface',
        });
        const {addGroup, connectSettings} = this._dialogContent;

        const gnomeGroup = addGroup({
            title: _('GNOME Clock'),
            description: _('These GNOME settings also change the clock on the lock screen'),
        });
        gnomeGroup.add(createSwitchRow(desktopSettings, {
            key: 'clock-show-date',
            title: _('Show Date'),
        }));
        gnomeGroup.add(createSwitchRow(desktopSettings, {
            key: 'clock-show-weekday',
            title: _('Show Weekday'),
        }));
        gnomeGroup.add(createSwitchRow(desktopSettings, {
            key: 'clock-show-seconds',
            title: _('Show Seconds'),
        }));
        addToggleChoiceRow(
            gnomeGroup,
            desktopSettings,
            {
                key: 'clock-format',
                title: _('Time Format'),
                choices: [
                    {value: '24h', label: _('24-hour')},
                    {value: '12h', label: _('12-hour')},
                ],
            },
            connectSettings
        );

        const styleGroup = addGroup({
            title: _('Clock Style'),
            description: _('Choose how the taskbar shows the time and date'),
        });
        addToggleChoiceRow(
            styleGroup,
            settings,
            {
                key: this._styleKey,
                title: _('Style'),
                subtitle: _('Windows uses a lighter font and stacks the time above the date or weekday when the taskbar has room'),
                choices: [
                    {value: 'gnome', label: _('GNOME')},
                    {value: 'windows', label: _('Windows')},
                    {value: 'custom', label: _('Custom')},
                ],
            },
            connectSettings
        );
        const dateOrderRow = addToggleChoiceRow(
            styleGroup,
            settings,
            {
                key: 'clock-date-order',
                title: _('Date Order'),
                subtitle: _('Order of the day, month and year in the Windows-style clock'),
                choices: Object.entries(WINDOWS_DATE_FORMATS)
                    .map(([value, label]) => ({value, label})),
            },
            connectSettings
        );
        const syncDateOrder = () => {
            dateOrderRow.sensitive =
                settings.get_string(this._styleKey) === 'windows' &&
                desktopSettings.get_boolean('clock-show-date');
        };
        connectSettings(settings, `changed::${this._styleKey}`, syncDateOrder);
        connectSettings(desktopSettings, 'changed::clock-show-date', syncDateOrder);
        syncDateOrder();

        const patternRow = new Adw.EntryRow({
            title: _('Custom Pattern'),
            text: settings.get_string(CUSTOM_FORMAT_KEY),
            show_apply_button: true,
        });
        styleGroup.add(patternRow);
        const alignmentRow = addToggleChoiceRow(
            styleGroup,
            settings,
            {
                key: CUSTOM_ALIGNMENT_KEY,
                title: _('Text Alignment'),
                subtitle: _('How the lines of the custom clock line up'),
                choices: [
                    {value: 'left', label: _('Left')},
                    {value: 'center', label: _('Center')},
                    {value: 'right', label: _('Right')},
                ],
            },
            connectSettings
        );
        const previewAttributes = new Pango.AttrList();
        previewAttributes.insert(Pango.attr_scale_new(PREVIEW_SCALE));
        const previewLabel = new Gtk.Label({
            hexpand: true,
            wrap: true,
            wrap_mode: Pango.WrapMode.WORD_CHAR,
            attributes: previewAttributes,
            css_classes: ['numeric'],
            margin_top: 6,
        });
        const previewBox = new Gtk.Box({
            orientation: Gtk.Orientation.VERTICAL,
            spacing: 3,
            margin_top: 12,
            margin_bottom: 12,
            margin_start: 12,
            margin_end: 12,
        });
        previewBox.append(new Gtk.Label({
            label: _('Preview'),
            xalign: 0,
            wrap: true,
        }));
        const patternHint = _('GLib date codes, for example %H:%M\\n%d.%m.%Y. Type \\n for a new line and \\t for a tab; spaces are kept.');
        previewBox.append(new Gtk.Label({
            label: patternHint,
            xalign: 0,
            wrap: true,
            css_classes: ['dim-label', 'caption'],
        }));
        previewBox.append(previewLabel);
        const previewRow = new Adw.PreferencesRow({
            title: _('Preview'),
            activatable: false,
            child: previewBox,
        });
        previewRow._settingsSearchSubtitle = patternHint;
        const syncPreviewAlignment = () => {
            const {xalign, justify} = PREVIEW_ALIGNMENTS[settings.get_string(CUSTOM_ALIGNMENT_KEY)];
            previewLabel.xalign = previewLabel.get_direction() === Gtk.TextDirection.RTL
                ? 1 - xalign
                : xalign;
            previewLabel.justify = justify;
        };
        connectSettings(settings, `changed::${CUSTOM_ALIGNMENT_KEY}`, syncPreviewAlignment);
        syncPreviewAlignment();
        const formatPattern = () =>
            formatClockPattern(GLib.DateTime.new_now_local(), patternRow.text);
        const syncPreview = () => {
            const text = formatPattern();
            previewLabel.label = text || _('Invalid pattern');
            if (text) {
                patternRow.remove_css_class('error');
                previewLabel.remove_css_class('error');
            } else {
                patternRow.add_css_class('error');
                previewLabel.add_css_class('error');
            }
        };
        patternRow.connect('changed', syncPreview);
        patternRow.connect('apply', () => {
            if (formatPattern())
                settings.set_string(CUSTOM_FORMAT_KEY, patternRow.text);
        });
        connectSettings(settings, `changed::${CUSTOM_FORMAT_KEY}`, () => {
            const pattern = settings.get_string(CUSTOM_FORMAT_KEY);
            if (patternRow.text !== pattern)
                patternRow.text = pattern;
        });
        syncPreview();
        styleGroup.add(previewRow);
        const syncCustomPattern = () => {
            const custom = settings.get_string(this._styleKey) === 'custom';
            patternRow.sensitive = custom;
            alignmentRow.sensitive = custom;
            previewRow.sensitive = custom;
        };
        connectSettings(settings, `changed::${this._styleKey}`, syncCustomPattern);
        syncCustomPattern();

        const fontGroup = addGroup({title: _('Font')});
        const fontRow = createSwitchExpanderRow(settings, {
            title: _('Custom Font'),
            subtitle: _('Font, style and size of the taskbar clock. Off uses the theme font.'),
            getKey: () => 'clock-custom-font-enabled',
        }, connectSettings);
        fontGroup.add(fontRow);
        const fallbackFont = desktopSettings.get_string('font-name');
        addFontRows({add: row => fontRow.add_row(row)}, settings, {
            key: 'clock-custom-font',
            fallback: fallbackFont,
        }, connectSettings);
        // Store the font the rows show, so the taskbar uses the same font
        // when Custom Font is switched on without picking one.
        connectSettings(settings, 'changed::clock-custom-font-enabled', () => {
            if (settings.get_boolean('clock-custom-font-enabled') &&
                !settings.get_string('clock-custom-font')) {
                settings.set_string('clock-custom-font',
                    Pango.FontDescription.from_string(fallbackFont).to_string());
            }
        });

        const layoutGroup = addClockMenuLayoutGroup({settings, addGroup, connectSettings});

        // The Windows XP theme shows the GNOME clock in its own font and keeps
        // the GNOME calendar layout, so only the GNOME clock settings and the
        // calendar menu style still apply.
        const syncWindowsXpTheme = () => {
            const sensitive = !settings.get_boolean('windows-xp-theme-enabled');
            for (const group of [styleGroup, fontGroup, layoutGroup])
                group.sensitive = sensitive;
        };
        connectSettings(settings, 'changed::windows-xp-theme-enabled', syncWindowsXpTheme);
        syncWindowsXpTheme();

        const appearanceGroup = addGroup({
            title: _('Menu Appearance'),
            description: _('Background, border and blur of the calendar menu'),
        });
        addPopupStyleOverrideRows(appearanceGroup, settings, connectSettings,
            POPUP_STYLE_SCOPES.clock, {
                override: _('Give the calendar menu its own background, border and blur'),
                transparency: _('How see-through the calendar menu is'),
                borderTransparency: _('How see-through the calendar menu border is'),
                blur: _('Blur the content behind the calendar menu'),
                blurMode: _('Choose what is blurred behind the calendar menu'),
            });

        const highlightGroup = addGroup({
            title: _('Highlight'),
            description: _('Hover and focus highlight of the clock'),
        });
        addHighlightStyleOverrideRows(highlightGroup, settings, connectSettings,
            HIGHLIGHT_STYLE_SCOPES.clock, {
                override: _('Give the clock its own hover and focus highlight'),
            });
    }

    _resetKeys() {
        return [
            this._styleKey,
            'clock-date-order',
            CUSTOM_FORMAT_KEY,
            CUSTOM_ALIGNMENT_KEY,
            'clock-custom-font-enabled',
            'clock-custom-font',
            ...CLOCK_MENU_LAYOUT_KEYS,
            ...popupStyleOverrideKeys(POPUP_STYLE_SCOPES.clock),
            ...highlightScopeKeys(HIGHLIGHT_STYLE_SCOPES.clock),
        ];
    }
}
);
