// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Adw from 'gi://Adw';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {addAppGridGroup} from './appGridGroup.js';
import {addBottomHotEdgeGroup} from './bottomHotEdgeGroup.js';
import {addFileManagerGroup} from './fileManagerGroup.js';
import {addProfileTransferGroup} from './profileTransfer.js';
import {addResetGroup} from './preferencesDialogs.js';
import {addCardGroup, addCardSwitch} from './panelShapeRows.js';
import {addSettingsSubpages} from './settingsSubpage.js';
import {addWindowSwitchingGroup} from './windowSwitchingGroup.js';
import {addWindowAttentionRows} from './windowAttentionRows.js';

export function addFeaturesSection({window, settings, connectSettings}) {
    const section = window._preferencesLayout.addSection({
        title: _('Features'),
        iconName: 'application-x-addon-symbolic',
    });

    const subpages = addSettingsSubpages(window, section, [
        {
            id: 'windowSwitching',
            title: _('Window Switching'),
            subtitle: _('Switch directly between open windows using live previews'),
            iconName: 'focus-windows-symbolic',
        },
        {
            id: 'hotEdge',
            title: _('Bottom Hot Edge'),
            subtitle: _('Push the pointer against the bottom screen edge to toggle Overview'),
            iconName: 'go-bottom-symbolic',
        },
        {
            id: 'appGrid',
            title: _('App Grid'),
            subtitle: _('Columns and rows of the GNOME app grid'),
            iconName: 'view-app-grid-symbolic',
        },
        {
            id: 'fileManager',
            title: _('File Manager'),
            subtitle: _('Folder shortcuts and the Super+E shortcut'),
            iconName: 'system-file-manager-symbolic',
        },
        {
            id: 'notifications',
            title: _('Notifications'),
            subtitle: _('Window attention and clearing notifications'),
            iconName: 'preferences-system-notifications-symbolic',
        },
    ]);
    addAppGridGroup(subpages.appGrid, settings, connectSettings);
    addBottomHotEdgeGroup(subpages.hotEdge, settings, connectSettings);
    addFileManagerGroup(subpages.fileManager, settings, connectSettings);
    addWindowSwitchingGroup(subpages.windowSwitching, settings, connectSettings);
    addNotificationsGroup(subpages.notifications, settings, connectSettings);
}

function addNotificationsGroup(page, settings, connectSettings) {
    const card = addCardGroup(page, {title: _('Notifications')});
    addWindowAttentionRows(card, settings, connectSettings);
    addCardSwitch(card, settings, {
        key: 'clear-notifications-on-focus',
        title: _('Clear Notifications on Focus'),
        tooltip: _('Remove the notifications of an application when one of its windows comes to the front'),
        iconName: 'edit-clear-all-symbolic',
    });
}

export function addProfilesPage({window, settings, createSettings, connectSettings}) {
    const page = new Adw.PreferencesPage({title: _('Profiles and Reset')});
    const {header} = window._preferencesLayout.addSection({
        title: page.title,
        iconName: 'document-revert-symbolic',
        page,
    });
    header.tooltip_text = _('Export, import, or reset all settings');
    addProfileTransferGroup(page, window, settings, createSettings, connectSettings);
    addResetGroup(page, window, settings, createSettings, connectSettings);
    return page;
}
