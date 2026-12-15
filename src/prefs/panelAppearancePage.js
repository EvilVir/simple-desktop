// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {setPanelPosition} from '../shared/panelModeProfiles.js';
import {addBarLayoutRows, addShapeSizeRows} from './panelShapeRows.js';

// The Panel tab of the Shape and Position page. The look of the taskbar is
// in the options of its style.
export function addPanelAppearancePage({
    sizePage,
    settings,
    connectSettings,
    createSettings,
    previewTheme,
}) {
    const barLayout = addBarLayoutRows(sizePage, settings, connectSettings, {
        dock: false,
        previewTheme,
        setPosition: position => {
            const positionSettings = createSettings();
            positionSettings.delay();
            setPanelPosition(positionSettings, position);
            positionSettings.apply();
        },
    });
    addShapeSizeRows(sizePage, barLayout.size, settings, connectSettings, {dock: false});
}
