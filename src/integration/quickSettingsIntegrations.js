// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {QuickSettingsLayoutController} from './quickSettingsLayoutController.js';
import {QuickSettingsPowerController} from './quickSettingsPowerController.js';
import {QuickSettingsXpIconController} from './quickSettingsXpIconController.js';
import {VolumeMixerController} from './volumeMixerController.js';

export class QuickSettingsIntegrations {
    constructor(settings, extensionDir, quickSettings) {
        const volumeMixerController = new VolumeMixerController(settings, quickSettings);
        this._controllers = [
            volumeMixerController,
            new QuickSettingsLayoutController(settings, quickSettings, volumeMixerController),
            new QuickSettingsPowerController(settings, quickSettings),
            new QuickSettingsXpIconController(settings, extensionDir, quickSettings),
        ];
    }

    enable() {
        for (const controller of this._controllers)
            controller.enable();
    }

    destroy() {
        for (const controller of this._controllers.reverse())
            controller.destroy();
        this._controllers = null;
    }
}
