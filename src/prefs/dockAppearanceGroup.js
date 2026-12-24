// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {
    setDockPosition,
    setPanelPosition,
} from '../shared/panelModeProfiles.js';
import {alternativePanelPosition} from '../shared/panelPositionUtils.js';
import {writeChanges} from '../shared/settingsUtils.js';
import {addBarLayoutRows, addShapeSizeRows} from './panelShapeRows.js';

function syncDockPlacementConflicts(settings, connectSettings, createSettings) {
    // A Dock only runs beside the default GNOME panel
    // (panelModeProfiles.js:setModeFlags). A mode change stores the main
    // path before the Dock path (routedSettings.js:apply): leaving a Dock
    // mode, panel-position changes while dock-mode is still on, and the
    // Dock moved away from the panel it no longer shares the screen with.
    const dockShown = () => settings.get_boolean('dock-mode') &&
        settings.get_boolean('default-gnome-panel');
    const syncPanelPositionConflict = () => {
        if (!dockShown())
            return;

        const panelPosition = settings.get_string('panel-position');
        if (settings.get_string('dock-position') !== panelPosition)
            return;

        setDockPosition(
            settings,
            alternativePanelPosition(panelPosition)
        );
    };
    const syncDockPositionConflict = () => {
        if (!dockShown())
            return;

        const dockPosition = settings.get_string('dock-position');
        if (settings.get_string('panel-position') !== dockPosition)
            return;

        writeChanges(createSettings(), panelSettings =>
            setPanelPosition(panelSettings, alternativePanelPosition(dockPosition)));
    };
    syncPanelPositionConflict();
    connectSettings(settings, 'changed::panel-position', syncPanelPositionConflict);
    connectSettings(settings, 'changed::dock-mode', syncPanelPositionConflict);
    connectSettings(settings, 'changed::dock-position', syncDockPositionConflict);
}

// The Dock tab of the Shape and Position page. The look of the Dock is in
// the options of its style.
export function addDockAppearanceGroup({
    sizePage,
    settings,
    connectSettings,
    createSettings,
    previewTheme,
}) {
    syncDockPlacementConflicts(settings, connectSettings, createSettings);
    const barLayout = addBarLayoutRows(sizePage, settings, connectSettings, {
        dock: true,
        previewTheme,
        setPosition: position => setDockPosition(settings, position),
    });
    const maximizedGroup = addShapeSizeRows(sizePage, barLayout.size, settings, connectSettings, {dock: true});
    const groups = [...barLayout.groups, maximizedGroup];
    const syncAvailability = () => {
        const available = settings.get_boolean('dock-mode') &&
            !settings.get_boolean('windows-xp-theme-enabled');
        for (const group of groups)
            group.sensitive = available;
    };
    for (const key of ['dock-mode', 'windows-xp-theme-enabled'])
        connectSettings(settings, `changed::${key}`, syncAvailability);
    syncAvailability();
}
