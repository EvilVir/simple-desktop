// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import GObject from 'gi://GObject';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {
    START_BUTTON_LOCATION_KEY,
    startButtonAlignmentKey,
    startButtonInPanel,
} from '../shared/panelModeSettings.js';
import {highlightPlaceId, highlightPlaceIds, popupPlaceId} from '../shared/stylePlaces.js';
import {startButtonPlaced} from '../shared/startButtonLocation.js';
import {addHighlightStyleRows, addStyleSelectorRow} from './styleSelectorRow.js';
import {
    createPreferencesDialogButton,
    PreferencesOptionsDialog,
    createSwitchRow,
} from './preferencesWidgets.js';

export function createStartButtonOptionsButton(settings, {dock = false} = {}) {
    return createPreferencesDialogButton(
        settings,
        _('Start Button Options'),
        StartButtonOptionsDialog,
        {dock},
        {startMenu: true}
    );
}

export const StartButtonOptionsDialog = GObject.registerClass(
class StartButtonOptionsDialog extends PreferencesOptionsDialog {
    constructor({settings, parent, dock = false}) {
        super({
            settings,
            parent,
            title: _('Start Button'),
            width: 560,
            height: 640,
        });

        this._dock = dock;
        this._followAppAlignmentKey =
            startButtonAlignmentKey(settings, 'start-button-follow-app-alignment');
        const {addGroup, connectSettings} = this._dialogContent;
        const alignmentGroup = addGroup({
            title: _('Alignment and Menu'),
        });

        const followAppAlignmentSwitch = createSwitchRow(settings, {
            key: this._followAppAlignmentKey,
            title: _('Follow Application Alignment'),
            subtitle: _('Move the Start button with the application icons'),
        });
        alignmentGroup.add(followAppAlignmentSwitch);

        const windowsStartMenuSwitch = createSwitchRow(settings, {
            key: 'windows-start-menu-enabled',
            title: _('Start Menu'),
            subtitle: _('Replace the GNOME app grid with an Eleven-style menu'),
        });
        alignmentGroup.add(windowsStartMenuSwitch);

        const syncSensitivity = () => {
            const sensitive = startButtonPlaced(settings) && !this._dockOwnsPlacement() &&
                !settings.get_boolean('windows-xp-theme-enabled');
            followAppAlignmentSwitch.sensitive = sensitive;
            windowsStartMenuSwitch.sensitive = sensitive;
        };
        for (const key of [
            'default-gnome-panel',
            'dock-mode',
            'windows-xp-theme-enabled',
            START_BUTTON_LOCATION_KEY,
        ])
            connectSettings(settings, `changed::${key}`, syncSensitivity);
        syncSensitivity();

        // Spotlight uses the Start menu style too, so the rows stay available
        // while the Start menu is off.
        const appearanceGroup = addGroup({
            title: _('Start Menu Appearance'),
            description: _('Background, border and blur of the Start menu and Spotlight'),
        });
        addStyleSelectorRow(appearanceGroup, settings, connectSettings, popupPlaceId('startMenu'));

        const highlightGroup = addGroup({
            title: _('Highlight'),
            description: _('Hover highlight of the Start button'),
        });
        addHighlightStyleRows(highlightGroup, settings, connectSettings, highlightPlaceId('startButton'));
    }

    // A Start button in the Dock takes these from the Dock options.
    _dockOwnsPlacement() {
        return !this._dock && this._settings.get_boolean('dock-mode') &&
            !startButtonInPanel(this._settings);
    }

    _resetPlaces() {
        return [popupPlaceId('startMenu'), ...highlightPlaceIds(highlightPlaceId('startButton'))];
    }

    _resetKeys() {
        return [
            ...this._dockOwnsPlacement()
                ? []
                : [this._followAppAlignmentKey, 'windows-start-menu-enabled'],
        ];
    }
}
);
