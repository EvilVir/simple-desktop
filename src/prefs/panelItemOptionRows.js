// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';
import Pango from 'gi://Pango';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {START_BUTTON_LOCATION_KEY, clockStyleKey, dynamicTaskbarEnabled, startButtonAlignmentKey, startButtonInPanel} from '../shared/panelModeSettings.js';
import {defaultPanelWindowsEnabled} from '../shared/panelApplicationVisibility.js';
import {startButtonPlaced, startButtonPositionChoosable} from '../shared/startButtonLocation.js';
import {formatClockPattern} from '../shared/clockFormat.js';
import {popupPlaceId, highlightPlaceId, highlightPlaceIds} from '../shared/stylePlaces.js';
import {setElementStyle} from '../shared/styles.js';
import {bindPanelLabels} from './panelLabels.js';
import {addCardSwitch, addCardSwitchExpander, addIcon, expanderRows} from './panelShapeRows.js';
import {addColorRow, addComboRow, addToggleChoiceRow, createStateChoiceRow, createSwitchExpanderRow, createSwitchRow} from './preferencesWidgets.js';
import {setUnavailableReason} from './availabilityNotices.js';
import {isDefaultPanelWithoutDock} from '../shared/panelModeProfiles.js';
import {addSliderRow} from './sliderRow.js';
import {addFontRows} from './fontRows.js';
import {addClockMenuLayoutGroup} from './clockMenuLayoutGroup.js';
import {addHighlightStyleRows, addStyleSelectorRow} from './styleSelectorRow.js';

export function addClockOptionRows(rows, settings, connectSettings) {
    const desktopSettings = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
    const gnomeTooltip = _('This GNOME setting also changes the clock on the lock screen');
    for (const [key, title, iconName] of [
        ['clock-show-date', _('Show Date'), 'x-office-calendar-symbolic'],
        ['clock-show-weekday', _('Show Weekday'), 'x-office-calendar-symbolic'],
        ['clock-show-seconds', _('Show Seconds'), 'preferences-system-time-symbolic'],
    ])
        addCardSwitch(rows, desktopSettings, {key, title, tooltip: gnomeTooltip, iconName});
    const formatRow = addToggleChoiceRow(rows, desktopSettings, {
        key: 'clock-format',
        title: _('Time Format'),
        choices: [
            {value: '24h', label: _('24-hour')},
            {value: '12h', label: _('12-hour')},
        ],
    }, connectSettings);
    formatRow.tooltip_text = gnomeTooltip;
    addIcon(formatRow, 'preferences-system-time-symbolic');
    const styleRow = createStateChoiceRow(settings, connectSettings, {
        title: _('Clock Style'),
        choices: [
            {value: 'gnome', label: _('GNOME')},
            {value: 'windows', label: _('Windows')},
            {value: 'custom', label: _('Custom')},
        ],
        getValue: () => settings.get_string(clockStyleKey(settings)),
        setValue: value => settings.set_string(clockStyleKey(settings), value),
        changedKeys: ['clock-style', 'default-panel-clock-style', 'default-gnome-panel'],
    });
    rows.add(styleRow);
    addIcon(styleRow, 'font-x-generic-symbolic');
    bindPanelLabels(settings, connectSettings, [[styleRow, 'tooltip_text', [
        _('Windows uses a lighter font and stacks the time above the date or weekday when the taskbar has room'),
        _('Windows uses a lighter font and stacks the time above the date or weekday when the panel has room'),
    ]]]);
    const dateOrderRow = addComboRow(rows, settings, {
        key: 'clock-date-order',
        title: _('Date Order'),
        choices: [
            {value: 'day-month-year', label: _('DD/MM/YYYY')},
            {value: 'month-day-year', label: _('MM/DD/YYYY')},
            {value: 'year-month-day', label: _('YYYY/MM/DD')},
        ],
    }, connectSettings);
    dateOrderRow.tooltip_text = _('Order of the day, month and year in the Windows-style clock');
    addIcon(dateOrderRow, 'x-office-calendar-symbolic');
    const syncDateOrder = () => {
        dateOrderRow.visible = settings.get_string(clockStyleKey(settings)) === 'windows' &&
            desktopSettings.get_boolean('clock-show-date');
    };
    for (const key of ['clock-style', 'default-panel-clock-style', 'default-gnome-panel'])
        connectSettings(settings, `changed::${key}`, syncDateOrder);
    connectSettings(desktopSettings, 'changed::clock-show-date', syncDateOrder);
    syncDateOrder();

    const styleKeys = ['clock-style', 'default-panel-clock-style', 'default-gnome-panel'];
    const customRows = addCustomClockRows(rows, settings, connectSettings, styleKeys);
    const fontRow = addClockFontRow(rows, settings, desktopSettings, connectSettings);
    const layoutRow = addClockMenuRows(rows, settings, connectSettings);

    // The Windows XP theme shows the GNOME clock in its own font and keeps
    // the GNOME calendar layout, so only the GNOME clock settings and the
    // calendar menu styles still apply.
    const syncWindowsXpTheme = () => {
        const sensitive = !settings.get_boolean('windows-xp-theme-enabled');
        for (const row of [styleRow, dateOrderRow, ...customRows, fontRow, layoutRow])
            row.sensitive = sensitive;
    };
    connectSettings(settings, 'changed::windows-xp-theme-enabled', syncWindowsXpTheme);
    syncWindowsXpTheme();
}

const CUSTOM_FORMAT_KEY = 'clock-custom-format';
const CUSTOM_ALIGNMENT_KEY = 'clock-custom-alignment';
const PREVIEW_SCALE = 1.6;
const PREVIEW_ALIGNMENTS = {
    left: {xalign: 0, justify: Gtk.Justification.LEFT},
    center: {xalign: 0.5, justify: Gtk.Justification.CENTER},
    right: {xalign: 1, justify: Gtk.Justification.RIGHT},
};

// Custom Pattern, Text Alignment and Preview, shown while the clock style is
// Custom.
function addCustomClockRows(rows, settings, connectSettings, styleKeys) {
    const patternRow = new Adw.EntryRow({
        title: _('Custom Pattern'),
        text: settings.get_string(CUSTOM_FORMAT_KEY),
        show_apply_button: true,
    });
    patternRow.tooltip_text = _('Press Enter or the apply button to use the pattern');
    rows.add(addIcon(patternRow, 'document-edit-symbolic'));
    const alignmentRow = addToggleChoiceRow(rows, settings, {
        key: CUSTOM_ALIGNMENT_KEY,
        title: _('Text Alignment'),
        choices: [
            {value: 'left', label: _('Left')},
            {value: 'center', label: _('Center')},
            {value: 'right', label: _('Right')},
        ],
    }, connectSettings);
    alignmentRow.tooltip_text = _('How the lines of the custom clock line up');
    addIcon(alignmentRow, 'format-justify-left-symbolic');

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
    const patternHint = _('GLib date codes, for example %H:%M\\n%d.%m.%Y. Type \\n for a new line and \\t for a tab; spaces are kept.');
    const previewBox = new Gtk.Box({
        orientation: Gtk.Orientation.VERTICAL,
        spacing: 3,
        margin_top: 12,
        margin_bottom: 12,
        margin_start: 12,
        margin_end: 12,
    });
    previewBox.append(new Gtk.Label({label: _('Preview'), xalign: 0, wrap: true}));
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
    rows.add(previewRow);

    const syncPreviewAlignment = () => {
        const {xalign, justify} = PREVIEW_ALIGNMENTS[settings.get_string(CUSTOM_ALIGNMENT_KEY)] ??
            PREVIEW_ALIGNMENTS.center;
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
        for (const widget of [patternRow, previewLabel]) {
            if (text)
                widget.remove_css_class('error');
            else
                widget.add_css_class('error');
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

    const customRows = [patternRow, alignmentRow, previewRow];
    const syncCustom = () => {
        const custom = settings.get_string(clockStyleKey(settings)) === 'custom';
        for (const row of customRows)
            row.visible = custom;
    };
    for (const key of styleKeys)
        connectSettings(settings, `changed::${key}`, syncCustom);
    syncCustom();
    return customRows;
}

function addClockFontRow(rows, settings, desktopSettings, connectSettings) {
    const fontRow = createSwitchExpanderRow(settings, {
        title: _('Custom Font'),
        getKey: () => 'clock-custom-font-enabled',
    }, connectSettings);
    fontRow.tooltip_text = _('Font, style and size of the taskbar clock. Off uses the theme font.');
    rows.add(addIcon(fontRow, 'font-x-generic-symbolic'));
    const fallbackFont = desktopSettings.get_string('font-name');
    addFontRows({add: row => fontRow.add_row(row)}, settings, {
        key: 'clock-custom-font',
        fallback: fallbackFont,
    }, connectSettings);
    // Store the font the rows show, so the taskbar uses the same font when
    // Custom Font is switched on without picking one.
    connectSettings(settings, 'changed::clock-custom-font-enabled', () => {
        if (settings.get_boolean('clock-custom-font-enabled') &&
            !settings.get_string('clock-custom-font')) {
            settings.set_string('clock-custom-font',
                Pango.FontDescription.from_string(fallbackFont).to_string());
        }
    });
    return fontRow;
}

function addOptionsExpander(rows, {title, tooltip, iconName}) {
    const expander = new Adw.ExpanderRow({title});
    expander.tooltip_text = tooltip;
    if (iconName)
        addIcon(expander, iconName);
    rows.add(expander);
    return expander;
}

export function addItemOptionsSection(rows, {title, description}) {
    return expanderRows(addOptionsExpander(rows, {title, tooltip: description}));
}

export function addItemOptionsResetRow(rows, settings, keys, stylePlaces) {
    const row = new Adw.ButtonRow({
        title: _('Reset to Defaults'),
        start_icon_name: 'edit-undo-symbolic',
    });
    row.connect('activated', () => {
        for (const key of keys)
            settings.reset(key);
        const base = settings.baseSettings ?? settings;
        for (const place of stylePlaces)
            setElementStyle(base, place, null);
    });
    rows.add(row);
}

export function addPanelMenuOptionRows(rows, settings, connectSettings, place) {
    const tray = place === 'tray';
    const prefix = tray ? 'tray-overflow-menu' : 'folder-menu';
    const popup = popupPlaceId(place);
    const highlight = highlightPlaceId(place);
    const keys = [];
    const appearanceGroup = addItemOptionsSection(rows, {
        title: _('Menu Appearance'),
        description: tray
            ? _('Background, border and blur of the tray icon arrow menu')
            : _('Background, border and blur of the folder menu'),
    });
    addStyleSelectorRow(appearanceGroup, settings, connectSettings, popup);
    const addSize = (name, title, subtitle, lower, upper) => {
        const key = `${prefix}-${name}`;
        keys.push(key);
        addSliderRow(appearanceGroup, settings, {
            key,
            title,
            subtitle,
            lower,
            upper,
            unit: 'px',
            format: value => value === lower ? _('Default') : `${value} px`,
        }, connectSettings);
    };
    if (tray)
        addSize('icon-size', _('Icon Size'), _('Size of the icons in the menu'), 0, 64);
    addSize('padding', _('Padding'), tray
        ? _('Space between the edge of the menu and the icons')
        : _('Space between the edge of the menu and its items'), -1, 40);
    addSize('spacing', _('Spacing'), tray
        ? _('Space between the icons')
        : _('Space between the items'), -1, tray ? 48 : 24);

    const highlightGroup = addItemOptionsSection(rows, {
        title: _('Highlight'),
        description: tray
            ? _('Hover and focus highlight of the tray icon arrow')
            : _('Hover and focus highlight of the Folder Menu button'),
    });
    addHighlightStyleRows(highlightGroup, settings, connectSettings, highlight);
    addItemOptionsResetRow(rows, settings, keys, [popup, ...highlightPlaceIds(highlight)]);
}

// The calendar menu styles, the clock highlight styles and the calendar menu
// layout. Returns the layout row, which the Windows XP theme does not use.
function addClockMenuRows(rows, settings, connectSettings) {
    const menuRow = addOptionsExpander(rows, {
        title: _('Calendar Menu Style'),
        tooltip: _('Background, border and blur of the calendar menu, and the widgets and notifications inside it'),
        iconName: 'x-office-calendar-symbolic',
    });
    const menuRows = {add: row => menuRow.add_row(row)};
    addStyleSelectorRow(menuRows, settings, connectSettings, popupPlaceId('clock'), {
        title: _('Menu'),
        subtitle: _('Background, border and blur of the calendar menu'),
    });
    for (const [placeId, title, subtitle] of [
        ['clockWidgets', _('Widgets'), _('The date, calendar, events, world clocks and weather')],
        ['clockWidgetsHighlight', _('Widget Highlight'), _('Hovered and pressed widgets, and the selected day')],
        ['clockNotifications', _('Notifications'), _('The notifications and the button that clears them')],
        ['clockNotificationsHighlight', _('Notification Highlight'), _('Hovered and pressed notifications')],
    ])
        addStyleSelectorRow(menuRows, settings, connectSettings, placeId, {title, subtitle});

    const highlightRow = addOptionsExpander(rows, {
        title: _('Clock Highlight'),
        tooltip: _('Hover and focus highlight of the clock'),
        iconName: 'simple-taskbar-highlight-symbolic',
    });
    addHighlightStyleRows({add: row => highlightRow.add_row(row)}, settings, connectSettings,
        highlightPlaceId('clock'));

    const layoutRow = addOptionsExpander(rows, {
        title: _('Calendar Menu Layout'),
        tooltip: _('Hide or reorder the parts of the clock menu. Parts that are not set up in GNOME stay hidden.'),
        iconName: 'view-list-symbolic',
    });
    addClockMenuLayoutGroup({
        settings,
        // The layout rows go into the expander row in place of a group.
        addGroup: () => ({
            add: row => layoutRow.add_row(row),
            remove: row => layoutRow.remove(row),
        }),
        connectSettings,
    });
    return layoutRow;
}

export function addFocusedAppOptionRows(rows, settings, connectSettings) {
    const labelRow = addComboRow(rows, settings, {
        key: 'focused-app-label',
        title: _('Label Text'),
        choices: [
            {value: 'app-name', label: _('Application Name')},
            {value: 'window-title', label: _('Window Title')},
            {value: 'app-name-and-title', label: _('Application Name and Window Title')},
        ],
    }, connectSettings);
    labelRow.tooltip_text = _('Choose what the focused application shows');
    addIcon(labelRow, 'font-x-generic-symbolic');
    const widthRow = addSliderRow(rows, settings, {
        key: 'focused-app-max-width',
        title: _('Maximum Width'),
        lower: 80,
        upper: 800,
        curve: 2,
        step: 10,
    }, connectSettings);
    widthRow.tooltip_text = _('Longer labels are shortened with an ellipsis');
    addIcon(widthRow, 'object-flip-horizontal-symbolic');
}

export function addShowDesktopOptionRows(rows, settings, connectSettings) {
    addCardSwitch(rows, settings, {
        key: 'show-desktop-cancel-on-restore',
        title: _('Cancel When a Window Is Restored'),
        tooltip: _('The next click hides visible windows instead of restoring the others'),
        iconName: 'view-restore-symbolic',
    });
    const widthRow = addSliderRow(rows, settings, {
        key: 'show-desktop-button-width',
        title: _('Button Width'),
        lower: 1,
        upper: 40,
    }, connectSettings);
    bindPanelLabels(settings, connectSettings, [[widthRow, 'tooltip_text', [
        _('Width in pixels; height is used when the taskbar or Dock is vertical'),
        _('Width in pixels; height is used when the panel or Dock is vertical'),
    ]]]);
    addIcon(widthRow, 'simple-taskbar-side-padding-symbolic');
    addCardSwitch(rows, settings, {
        key: 'show-desktop-button-invisible',
        title: _('Invisible Button'),
        tooltip: _('Leave the button undrawn while it stays clickable and still highlights on hover'),
        iconName: 'view-conceal-symbolic',
    });
    const customColorSwitch = addCardSwitchExpander(rows, settings, {
        key: 'show-desktop-button-custom-line-color-enabled',
        title: _('Custom Separator Color'),
        tooltip: _('Use a chosen color for the Show Desktop separator'),
        iconName: 'color-select-symbolic',
    }, connectSettings);
    const colorRow = addColorRow(expanderRows(customColorSwitch), settings, {
        key: 'show-desktop-button-custom-line-color',
        title: _('Separator Color'),
    }, connectSettings);
    addIcon(colorRow, 'color-select-symbolic');
    const peekRow = addCardSwitchExpander(rows, settings, {
        key: 'show-desktop-peek',
        title: _('Peek'),
        tooltip: _('Show the desktop while the pointer rests on the button'),
        iconName: 'view-reveal-symbolic',
    }, connectSettings);
    const peekDelayRow = addSliderRow(expanderRows(peekRow), settings, {
        key: 'show-desktop-peek-delay',
        title: _('Peek Delay'),
        lower: 0,
        upper: 2000,
        step: 50,
        unit: 'ms',
    }, connectSettings);
    peekDelayRow.tooltip_text = _('Delay in milliseconds before windows move aside');
    addIcon(peekDelayRow, 'preferences-system-time-symbolic');
    const lineStyleRow = addStyleSelectorRow(rows, settings, connectSettings, 'showDesktop', {
        title: _('Separator Style'),
    });
    lineStyleRow.tooltip_text = _('Its background color draws the Show Desktop separator');
    addIcon(lineStyleRow, 'simple-taskbar-separator-symbolic');
    const sync = () => {
        const drawn = !settings.get_boolean('show-desktop-button-invisible');
        customColorSwitch.visible = drawn;
        lineStyleRow.visible = drawn;
    };
    connectSettings(settings, 'changed::show-desktop-button-invisible', sync);
    sync();
}

export function startButtonPositionReason(settings) {
    if (startButtonPositionChoosable(settings))
        return '';
    if (dynamicTaskbarEnabled(settings))
        return _('Not used with the Fit to Contents shape');
    if (isDefaultPanelWithoutDock(settings) && !startButtonInPanel(settings))
        return _('Needs Location set to Panel');
    return _('Needs the Full Width shape');
}

export function startButtonFollowReason(settings) {
    const reason = startButtonPositionReason(settings);
    if (reason || !startButtonInPanel(settings) || defaultPanelWindowsEnabled(settings))
        return reason;
    return settings.get_boolean('default-panel-show-running-windows')
        ? _('Needs the top or bottom position')
        : _('Needs Show Running Windows');
}

export function startButtonPlacedReason(settings) {
    return startButtonPlaced(settings) ? '' : _('Needs Location set to Panel');
}

export function addStartButtonOptionRows(rows, settings, connectSettings) {
    const followSwitch = createStartButtonAlignmentRow(settings, connectSettings, {
        title: _('Follow Application Alignment'),
        tooltip_text: _('Move the Start button with the application icons; turn off to choose its position'),
    });
    rows.add(addIcon(followSwitch, 'simple-taskbar-icon-alignment-symbolic'));
    const startMenuSwitch = addCardSwitch(rows, settings, {
        key: 'windows-start-menu-enabled',
        title: _('Eleven Start Menu'),
        tooltip: _('Replace the GNOME app grid with an Eleven-style menu'),
        iconName: 'simple-taskbar-start-button-symbolic',
    });
    const sync = () => {
        const windowsXp = settings.get_boolean('windows-xp-theme-enabled');
        followSwitch.visible = !windowsXp;
        startMenuSwitch.visible = !windowsXp;
        const placedReason = startButtonPlacedReason(settings);
        setUnavailableReason(followSwitch, placedReason || startButtonFollowReason(settings));
        setUnavailableReason(startMenuSwitch, placedReason);
    };
    for (const key of [
        'default-gnome-panel',
        'dock-mode',
        'dock-panel-mode',
        'taskbar-dynamic',
        'windows-xp-theme-enabled',
        'default-panel-show-running-windows',
        'panel-position',
        START_BUTTON_LOCATION_KEY,
    ])
        connectSettings(settings, `changed::${key}`, sync);
    sync();
}

export function createStartButtonAlignmentRow(settings, connectSettings, {title, tooltip_text}) {
    const row = createSwitchRow(settings, {
        title,
        getKey: () => startButtonAlignmentKey(settings, 'start-button-follow-app-alignment'),
        keyChangedKeys: ['default-gnome-panel', START_BUTTON_LOCATION_KEY],
    }, connectSettings);
    row.tooltip_text = tooltip_text;
    return row;
}
