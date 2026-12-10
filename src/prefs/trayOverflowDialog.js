// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import GObject from 'gi://GObject';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {highlightPlaceId, highlightPlaceIds, popupPlaceId} from '../shared/stylePlaces.js';
import {
    createPreferencesDialogButton,
    PreferencesOptionsDialog,
} from './preferencesWidgets.js';
import {addSliderRow} from './sliderRow.js';
import {addHighlightStyleRows, addStyleSelectorRow} from './styleSelectorRow.js';

export function createTrayOverflowOptionsButton(settings) {
    return createPreferencesDialogButton(
        settings,
        _('Tray Icon Arrow Options'),
        TrayOverflowOptionsDialog
    );
}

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
        const appearanceGroup = addGroup({
            title: _('Menu Appearance'),
            description: _('Background, border and blur of the tray icon arrow menu'),
        });
        addStyleSelectorRow(appearanceGroup, settings, connectSettings, popupPlaceId('tray'));
        addSliderRow(appearanceGroup, settings, {
            key: 'tray-overflow-menu-icon-size',
            title: _('Icon Size'),
            subtitle: _('Size of the icons in the menu'),
            lower: 0,
            upper: 64,
            unit: 'px',
            format: value => value === 0 ? _('Default') : `${value} px`,
        }, connectSettings);
        addSliderRow(appearanceGroup, settings, {
            key: 'tray-overflow-menu-padding',
            title: _('Padding'),
            subtitle: _('Space between the edge of the menu and the icons'),
            lower: -1,
            upper: 40,
            unit: 'px',
            format: value => value < 0 ? _('Default') : `${value} px`,
        }, connectSettings);
        addSliderRow(appearanceGroup, settings, {
            key: 'tray-overflow-menu-spacing',
            title: _('Spacing'),
            subtitle: _('Space between the icons'),
            lower: -1,
            upper: 48,
            unit: 'px',
            format: value => value < 0 ? _('Default') : `${value} px`,
        }, connectSettings);

        const highlightGroup = addGroup({
            title: _('Highlight'),
            description: _('Hover and focus highlight of the tray icon arrow'),
        });
        addHighlightStyleRows(highlightGroup, settings, connectSettings, highlightPlaceId('tray'));
    }

    _resetKeys() {
        return ['tray-overflow-menu-icon-size', 'tray-overflow-menu-padding', 'tray-overflow-menu-spacing'];
    }

    _resetPlaces() {
        return [popupPlaceId('tray'), ...highlightPlaceIds(highlightPlaceId('tray'))];
    }
}
);
