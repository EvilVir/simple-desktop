// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Adw from 'gi://Adw';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {positionIsVertical} from '../shared/panelPositionUtils.js';
import {addGroupingPreview} from './applicationGroupingPreview.js';
import {addCardGroup, addCardSwitch, addIcon, expanderRows} from './panelShapeRows.js';
import {addComboRow, createSwitchRow} from './preferencesWidgets.js';

const COMBINE_KEY = 'combine-app-buttons-mode';
const XP_KEY = 'windows-xp-theme-enabled';

// The width and the font of the labels are in the options and the text of
// the Buttons style of the apps.
function addApplicationLabelRows(settings, connectSettings, {rows}) {
    const hideLabels = createSwitchRow(settings, {key: 'hide-app-labels', title: _('Hide App Labels')});
    hideLabels.tooltip_text = _('Hide window titles beside application icons');
    rows.add(addIcon(hideLabels, 'view-conceal-symbolic'));
}

function addPinnedApps(page, settings, connectSettings, dock) {
    const card = addCardGroup(page, {title: _('Pinned Apps')});
    const separator = addCardSwitch(card, settings, {
        key: 'show-pinned-app-separator',
        title: _('Show Pinned App Separator'),
        tooltip: _('Show a line between pinned and running applications'),
        iconName: 'simple-taskbar-separator-symbolic',
    });
    const options = new Adw.ExpanderRow({
        title: _('Pinned App Options'),
        tooltip_text: _('Choose how pinned and running applications appear'),
    });
    card.add(addIcon(options, 'view-pin-symbolic'));
    const rows = expanderRows(options);
    const hidePinnedTooltip = dock
        ? _('Show pinned Dock applications only while they are running')
        : _('Show pinned applications only while they are running');
    addCardSwitch(rows, settings, {
        key: 'hide-pinned-taskbar-apps',
        title: _('Hide Pinned Applications'),
        tooltip: hidePinnedTooltip,
        iconName: 'view-conceal-symbolic',
    });
    const hideUnpinned = addCardSwitch(rows, settings, {
        key: 'hide-unpinned-taskbar-apps',
        title: _('Hide Unpinned Applications'),
        tooltip: _('Show only pinned applications and their running windows'),
        iconName: 'view-grid-symbolic',
    });
    const launchersKey = 'use-pinned-apps-as-launchers';
    const launchers = addCardSwitch(rows, settings, {
        key: launchersKey,
        title: _('Use Pinned Apps as Application Launchers'),
        tooltip: _('Keep pinned applications as launchers and show running applications separately'),
        iconName: 'system-run-symbolic',
    });
    const keepTogether = addCardSwitch(rows, settings, {
        key: 'keep-pinned-app-windows-together',
        title: _('Keep Pinned Application Windows Together'),
        tooltip: _('Show every window of a pinned application beside it when windows are separate'),
        iconName: 'window-restore-symbolic',
    });
    addCardSwitch(rows, settings, {
        key: 'super-number-keybindings-enabled',
        title: _('Super+Number Shortcuts'),
        tooltip: _('Open pinned applications with Super+1 through Super+9'),
        iconName: 'preferences-desktop-keyboard-shortcuts-symbolic',
    });
    addComboRow(rows, settings, {
        key: 'app-grid-pinned-apps-mode',
        title: _('Pinned Apps in Apps Grid'),
        tooltip_text: _('Which pinned apps also stay in the Apps grid'),
        choices: [
            {value: 'never', label: _('None of the Pinned')},
            {value: 'always', label: _('All Pinned')},
            {value: 'folders', label: _('Only Apps in Folders')},
        ],
    }, connectSettings);
    const sync = () => {
        const supported = !settings.get_boolean(XP_KEY);
        separator.visible = supported;
        hideUnpinned.visible = supported;
        launchers.visible = supported;
        keepTogether.visible = supported && !settings.get_boolean(launchersKey) &&
            settings.get_string(COMBINE_KEY) !== 'always';
    };
    for (const key of [XP_KEY, launchersKey, COMBINE_KEY])
        connectSettings(settings, `changed::${key}`, sync);
    sync();
    return card.group;
}

export function addApplicationGroupingRows({page, groups, settings, connectSettings, positionKey, previewTheme}) {
    const dock = positionKey === 'dock-position';
    const defaultPanel = Boolean(settings.isDefaultPanelWindows);
    const allowsAlways = () => !defaultPanel && !settings.get_boolean(XP_KEY);
    const getMode = () => {
        const mode = settings.get_string(COMBINE_KEY);
        return mode === 'always' && !allowsAlways() ? 'when-full' : mode;
    };
    const canShowLabels = () => getMode() !== 'always' && !positionIsVertical(settings.get_string(positionKey));
    const preview = addGroupingPreview(page, settings, connectSettings, {
        getMode, canShowLabels, previewTheme, positionKey,
    });
    const grouping = addCardGroup(page, {title: _('Window Grouping')});
    const separateChoices = [
        {value: 'when-full', label: _('Only When Full')},
        {value: 'never', label: _('Never')},
    ];
    const allChoices = [{value: 'always', label: _('Always')}, ...separateChoices];
    const row = addComboRow(grouping, settings, {
        key: COMBINE_KEY,
        title: _('Combine Windows'),
        choicesProvider: () => allowsAlways() ? allChoices : separateChoices,
        choicesChangedKey: XP_KEY,
        getValue: getMode,
    }, connectSettings);
    row.tooltip_text = _('Choose when windows share one application icon');
    addIcon(row, 'view-restore-symbolic');
    groups.push(preview, grouping.group);

    // The panel always labels its windows.
    const labels = addCardGroup(page, {title: _('Window Labels')});
    if (!defaultPanel)
        addApplicationLabelRows(settings, connectSettings, {rows: labels});

    const syncLabels = () => {
        labels.group.visible = !defaultPanel && grouping.group.visible && !settings.get_boolean(XP_KEY) &&
            canShowLabels();
    };
    const sync = () => {
        preview.redraw();
        syncLabels();
    };
    grouping.group.connect('notify::visible', syncLabels);
    connectSettings(settings, `changed::${positionKey}`, syncLabels);
    for (const key of [XP_KEY, COMBINE_KEY])
        connectSettings(settings, `changed::${key}`, sync);
    sync();

    if (!defaultPanel)
        groups.push(addPinnedApps(page, settings, connectSettings, dock));
}
