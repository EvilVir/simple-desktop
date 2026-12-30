// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {addIcon} from './panelShapeRows.js';
import {addComboRow} from './preferencesWidgets.js';
import {addSliderRow} from './sliderRow.js';

// The open and close animation of a menu, whose Default is GNOME's own, and
// its duration, which shows only for an animation of the extension.
export function addPopupAnimationRows(rows, settings, connectSettings, {key, tooltip, durationSubtitle}) {
    const animationRow = addComboRow(rows, settings, {
        key,
        title: _('Open and Close Animation'),
        choices: [
            {value: 'default', label: _('Default')},
            {value: 'none', label: _('None')},
            {value: 'fade', label: _('Fade')},
            {value: 'zoom', label: _('Zoom')},
            {value: 'slide', label: _('Slide')},
            {value: 'pop', label: _('Pop')},
        ],
    }, connectSettings);
    animationRow.tooltip_text = tooltip;
    addIcon(animationRow, 'media-playback-start-symbolic');
    const durationRow = addSliderRow(rows, settings, {
        key: `${key}-duration`,
        title: _('Animation Duration'),
        subtitle: durationSubtitle,
        lower: 0,
        upper: 1000,
        step: 10,
        unit: 'ms',
    }, connectSettings);
    addIcon(durationRow, 'preferences-system-time-symbolic');
    const sync = () => {
        durationRow.visible = !['default', 'none'].includes(settings.get_string(key));
    };
    connectSettings(settings, `changed::${key}`, sync);
    sync();
    return animationRow;
}
