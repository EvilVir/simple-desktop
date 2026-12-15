// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {
    INHERIT_NOTIFICATION_BADGE_SIZE,
    NOTIFICATION_BADGE_POSITION,
    NOTIFICATION_BADGE_SETTINGS,
    PROGRESS_BAR_SETTINGS,
} from '../shared/iconOverlaySettings.js';
import {setUnavailableReason} from './availabilityNotices.js';
import {addCustomValueRow} from './customValueRows.js';
import {addCardSwitch, addIcon, createCardSwitchExpander, expanderRows} from './panelShapeRows.js';
import {
    addComboRow,
    createStateChoiceRow,
} from './preferencesWidgets.js';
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
    // The color comes from the progress bars of the style set.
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
        thicknessRow.visible = !settings.get_boolean(PROGRESS_BAR_SETTINGS.automaticThickness);
    };
    connectSettings(settings, `changed::${PROGRESS_BAR_SETTINGS.automaticThickness}`, sync);
    sync();
    // The panel shows windows, not folders.
    if (!settings.isDefaultPanelWindows)
        addFolderProgressRows(rows, settings, connectSettings);
    expander.expanded = false;
    return expander;
}

// A thickness of 0 in the folder popup is the thickness on the taskbar. The
// folder thickness counts only while automatic thickness is off there.
function addFolderProgressRows(rows, settings, connectSettings) {
    addCardSwitch(rows, settings, {
        key: PROGRESS_BAR_SETTINGS.folderAutomaticThickness,
        title: _('Automatic thickness in the folder popup'),
        tooltip: _('Scale the thickness with the icon size in the folder popup when the taskbar does'),
        iconName: 'object-flip-vertical-symbolic',
    });
    const {row} = addCustomValueRow(rows, settings, {
        key: PROGRESS_BAR_SETTINGS.folderThickness,
        sentinel: 0,
        initial: () => settings.get_int(PROGRESS_BAR_SETTINGS.thickness),
        title: _('Thickness in the folder popup'),
        tooltip: _('Off uses the thickness of the taskbar'),
        iconName: 'object-flip-vertical-symbolic',
        sliderTitle: _('Custom Thickness'),
        lower: 1,
        upper: 8,
    }, connectSettings);
    const sync = () => {
        setUnavailableReason(row, settings.get_boolean(PROGRESS_BAR_SETTINGS.folderAutomaticThickness)
            ? _('Not used while automatic thickness in the folder popup is on') : '');
    };
    connectSettings(settings, `changed::${PROGRESS_BAR_SETTINGS.folderAutomaticThickness}`, sync);
    sync();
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
    // 49 in the folder popup is the size on the taskbar.
    if (!settings.isDefaultPanelWindows) {
        const folderSizeRow = addCustomValueRow(rows, settings, {
            key: NOTIFICATION_BADGE_SETTINGS.folderSize,
            sentinel: INHERIT_NOTIFICATION_BADGE_SIZE,
            initial: () => settings.get_int(NOTIFICATION_BADGE_SETTINGS.size),
            title: _('Size in the folder popup'),
            tooltip: _('Off uses the badge size of the taskbar'),
            iconName: 'zoom-in-symbolic',
            sliderTitle: _('Badge Size'),
            lower: 50,
            upper: 200,
            step: 5,
            unit: '%',
        }, connectSettings);
        folderSizeRow.slider.tooltip_text = _('Percentage of the automatic badge size');
    }

    // The look comes from the notification badges of the style set.
    expander.expanded = false;
    return expander;
}
