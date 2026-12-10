// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import GObject from 'gi://GObject';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {
    createPreferencesDialogButton,
    PreferencesOptionsDialog,
} from './preferencesWidgets.js';
import {addSliderRow} from './sliderRow.js';
import {addStyleGroup} from './styleSelectorRow.js';

export function createTrayOverflowOptionsButton(settings) {
    return createPreferencesDialogButton(
        settings,
        _('Tray Icon Arrow Options'),
        TrayOverflowOptionsDialog
    );
}

const N_ = text => text;

const TRAY_STYLES = [
    ['trayMenu', N_('Menu Style')],
    ['trayHighlight', N_('Highlight Style')],
];

const TrayOverflowOptionsDialog = GObject.registerClass(
class TrayOverflowOptionsDialog extends PreferencesOptionsDialog {
    constructor({settings, parent}) {
        super({
            settings,
            parent,
            title: _('Tray Icon Arrow'),
            width: 560,
            height: 420,
        });

        const {addGroup, connectSettings} = this._dialogContent;
        addStyleGroup(addGroup, settings, connectSettings, {
            rows: TRAY_STYLES.map(([elementId, title]) => [elementId, _(title)]),
        });

        const iconsGroup = addGroup({
            title: _('Icons'),
            description: _('The tray icons inside the menu'),
        });
        addSliderRow(iconsGroup, settings, {
            key: 'tray-overflow-icon-size',
            title: _('Icon Size'),
            subtitle: _('0 keeps the size of the icons in the panel'),
            lower: 0,
            upper: 64,
        }, connectSettings);
        addSliderRow(iconsGroup, settings, {
            key: 'tray-overflow-icon-padding',
            title: _('Icon Padding'),
            subtitle: _('Space around each icon, inside its highlight'),
            lower: 0,
            upper: 24,
        }, connectSettings);
    }

    _resetElements() {
        return TRAY_STYLES.map(([elementId]) => elementId);
    }

    _resetKeys() {
        return ['tray-overflow-icon-size', 'tray-overflow-icon-padding'];
    }
}
);
