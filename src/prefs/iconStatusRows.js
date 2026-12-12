// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Gtk from 'gi://Gtk';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {
    NOTIFICATION_BADGE_POSITION,
    NOTIFICATION_BADGE_SETTINGS,
    PROGRESS_BAR_SETTINGS,
} from '../shared/iconOverlaySettings.js';
import {addIcon, createCardSwitchExpander, expanderRows} from './panelShapeRows.js';
import {
    addColorRow,
    addComboRow,
    createStateChoiceRow,
    createSwitchExpanderRow,
} from './preferencesWidgets.js';
import {addFontRows} from './fontRows.js';
import {addSliderRow} from './sliderRow.js';

function addBooleanChoice(rows, settings, connectSettings, {key, title, tooltip, iconName, labels: [onLabel, offLabel]}) {
    const row = createStateChoiceRow(settings, connectSettings, {
        title,
        tooltip,
        choices: [{value: true, label: onLabel}, {value: false, label: offLabel}],
        getValue: () => settings.get_boolean(key),
        setValue: value => settings.set_boolean(key, value),
        changedKeys: [key],
    });
    rows.add(addIcon(row, iconName));
}

export function createProgressBarRow(settings, connectSettings) {
    const expander = createCardSwitchExpander(settings, {
        key: 'show-progress-bars',
        title: _('Show Progress Bars'),
        tooltip: _('Display file transfer and install progress on application icons'),
        iconName: 'content-loading-symbolic',
    }, connectSettings);
    const rows = expanderRows(expander);
    addBooleanChoice(rows, settings, connectSettings, {
        key: PROGRESS_BAR_SETTINGS.followIndicatorColors,
        title: _('Color'),
        tooltip: _('Use the running indicator colors or a color of your own'),
        iconName: 'color-select-symbolic',
        labels: [_('Indicator'), _('Custom')],
    });
    const colorRow = addColorRow(rows, settings, {key: PROGRESS_BAR_SETTINGS.color, title: _('Custom Color')}, connectSettings);
    addIcon(colorRow, 'color-select-symbolic');
    addBooleanChoice(rows, settings, connectSettings, {
        key: PROGRESS_BAR_SETTINGS.automaticThickness,
        title: _('Thickness'),
        tooltip: _('Scale the thickness with the icon size or choose it yourself'),
        iconName: 'object-flip-vertical-symbolic',
        labels: [_('Automatic'), _('Custom')],
    });
    const thicknessRow = addSliderRow(rows, settings, {
        key: PROGRESS_BAR_SETTINGS.thickness,
        title: _('Custom Thickness'),
        lower: 1,
        upper: 8,
    }, connectSettings);
    thicknessRow.tooltip_text = _('Fill thickness of the progress bar in pixels');
    addIcon(thicknessRow, 'object-flip-vertical-symbolic');
    const sync = () => {
        colorRow.visible = !settings.get_boolean(PROGRESS_BAR_SETTINGS.followIndicatorColors);
        thicknessRow.visible = !settings.get_boolean(PROGRESS_BAR_SETTINGS.automaticThickness);
    };
    for (const key of [PROGRESS_BAR_SETTINGS.followIndicatorColors, PROGRESS_BAR_SETTINGS.automaticThickness])
        connectSettings(settings, `changed::${key}`, sync);
    sync();
    expander.expanded = false;
    return expander;
}

export function createNotificationBadgeRow(settings, connectSettings) {
    const expander = createCardSwitchExpander(settings, {
        key: 'show-notification-badges',
        title: _('Show Notification Badges'),
        tooltip: _('Display unread counts on application icons'),
        iconName: 'preferences-system-notifications-symbolic',
    }, connectSettings);
    const rows = expanderRows(expander);
    const sizeRow = addSliderRow(rows, settings, {
        key: NOTIFICATION_BADGE_SETTINGS.size,
        unit: '%',
        title: _('Badge Size'),
        lower: 50,
        upper: 200,
        step: 5,
    }, connectSettings);
    sizeRow.tooltip_text = _('Percentage of the automatic badge size');
    addIcon(sizeRow, 'zoom-in-symbolic');
    const positionRow = addComboRow(rows, settings, {
        key: NOTIFICATION_BADGE_SETTINGS.position,
        title: _('Badge Position'),
        choices: [
            {value: NOTIFICATION_BADGE_POSITION.TOP_RIGHT, label: _('Top Right')},
            {value: NOTIFICATION_BADGE_POSITION.TOP_LEFT, label: _('Top Left')},
            {value: NOTIFICATION_BADGE_POSITION.BOTTOM_RIGHT, label: _('Bottom Right')},
            {value: NOTIFICATION_BADGE_POSITION.BOTTOM_LEFT, label: _('Bottom Left')},
        ],
    }, connectSettings);
    addIcon(positionRow, 'find-location-symbolic');

    const bgColorRow = addColorRow(rows, settings, {
        key: NOTIFICATION_BADGE_SETTINGS.color,
        title: _('Background Color'),
    }, connectSettings);
    addIcon(bgColorRow, 'color-select-symbolic');
    const gradient = createSwitchExpanderRow(settings, {
        title: _('Use Gradient'),
        subtitle: _('Blend the background color with a second color'),
        getKey: () => NOTIFICATION_BADGE_SETTINGS.gradientEnabled,
    }, connectSettings);
    rows.add(gradient);
    const gradientRows = {add: row => gradient.add_row(row)};
    const {color, gradientColor, gradientAngle, gradientMidpoint} = NOTIFICATION_BADGE_SETTINGS;
    const gradientColorRow = addColorRow(gradientRows, settings, {
        key: gradientColor,
        title: _('Gradient Color'),
    }, connectSettings);
    const swap = new Gtk.Button({
        icon_name: 'object-flip-horizontal-symbolic',
        tooltip_text: _('Swap the background and gradient colors'),
        valign: Gtk.Align.CENTER,
    });
    swap.add_css_class('flat');
    swap.connect('clicked', () => {
        const start = settings.get_string(color);
        settings.set_string(color, settings.get_string(gradientColor));
        settings.set_string(gradientColor, start);
    });
    gradientColorRow.add_suffix(swap);
    addSliderRow(gradientRows, settings, {
        key: gradientAngle,
        title: _('Angle'),
        lower: 0,
        upper: 359,
        unit: '°',
    }, connectSettings);
    addSliderRow(gradientRows, settings, {
        key: gradientMidpoint,
        title: _('Mid point'),
        subtitle: _('Where the two colors meet'),
        lower: 1,
        upper: 99,
        unit: '%',
    }, connectSettings);
    const transparencyRow = addSliderRow(rows, settings, {
        key: NOTIFICATION_BADGE_SETTINGS.transparency,
        title: _('Background Transparency'),
        subtitle: _('0% is opaque and 100% is fully transparent'),
        lower: 0,
        upper: 100,
        unit: '%',
    }, connectSettings);
    addIcon(transparencyRow, 'simple-taskbar-transparency-symbolic');
    const blurExpander = createSwitchExpanderRow(settings, {
        title: _('Blur Background'),
        subtitle: _('Visible only while the badge background is translucent'),
        getKey: () => NOTIFICATION_BADGE_SETTINGS.blurEnabled,
    }, connectSettings);
    rows.add(blurExpander);
    addSliderRow({add: row => blurExpander.add_row(row)}, settings, {
        key: NOTIFICATION_BADGE_SETTINGS.blurRadius,
        title: _('Blur Radius'),
        subtitle: _('Higher values blur more'),
        lower: 1,
        upper: 100,
    }, connectSettings);
    const borderExpander = createSwitchExpanderRow(settings, {
        title: _('Show Border'),
        getKey: () => NOTIFICATION_BADGE_SETTINGS.borderEnabled,
    }, connectSettings);
    rows.add(borderExpander);
    addColorRow({add: row => borderExpander.add_row(row)}, settings, {
        key: NOTIFICATION_BADGE_SETTINGS.borderColor,
        title: _('Border Color'),
    }, connectSettings);

    const textColorRow = addColorRow(rows, settings, {
        key: NOTIFICATION_BADGE_SETTINGS.textColor,
        title: _('Text Color'),
    }, connectSettings);
    addIcon(textColorRow, 'color-select-symbolic');
    const fontExpander = createSwitchExpanderRow(settings, {
        title: _('Custom Font'),
        getKey: () => NOTIFICATION_BADGE_SETTINGS.customFontEnabled,
    }, connectSettings);
    rows.add(fontExpander);
    addFontRows({add: row => fontExpander.add_row(row)}, settings, {
        key: NOTIFICATION_BADGE_SETTINGS.font,
        showSize: false,
    }, connectSettings);
    const fontSizeExpander = createSwitchExpanderRow(settings, {
        title: _('Custom Font Size'),
        getKey: () => NOTIFICATION_BADGE_SETTINGS.customFontSizeEnabled,
    }, connectSettings);
    rows.add(fontSizeExpander);
    addSliderRow({add: row => fontSizeExpander.add_row(row)}, settings, {
        key: NOTIFICATION_BADGE_SETTINGS.fontSize,
        title: _('Font Size'),
        subtitle: _('Font size in pixels at 100% badge size'),
        lower: 5,
        upper: 32,
    }, connectSettings);

    expander.expanded = false;
    return expander;
}
