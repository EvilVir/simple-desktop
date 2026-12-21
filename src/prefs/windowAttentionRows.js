// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Adw from 'gi://Adw';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {
    WINDOW_ATTENTION_ACTION,
    WINDOW_ATTENTION_SETTINGS,
} from '../shared/windowAttentionSettings.js';
import {addComboRow} from './preferencesWidgets.js';
import {addCardSwitch, addIcon, expanderRows} from './panelShapeRows.js';
import {addSliderRow} from './sliderRow.js';

// The schema range of window-attention-repeat-count.
const MAX_REPEAT_COUNT = 50;

function addActionRow(rows, settings, connectSettings) {
    const row = addComboRow(rows, settings, {
        key: WINDOW_ATTENTION_SETTINGS.action,
        title: _('When a Window Wants Attention'),
        choices: [
            {value: WINDOW_ATTENTION_ACTION.NOTIFY, label: _('Show a Notification')},
            {value: WINDOW_ATTENTION_ACTION.FOCUS, label: _('Focus the Window')},
            {value: WINDOW_ATTENTION_ACTION.MARK, label: _('Mark the Taskbar Icon')},
        ],
    }, connectSettings);
    row.tooltip_text = `${_(
        'Applications can ask for attention, for example when a message arrives or a task finishes'
    )}\n${_('A window that was just opened is always focused, and the application in use is left alone')}`;
    return addIcon(row, 'preferences-system-notifications-symbolic');
}

function addAnimationSlider(rows, settings, connectSettings, {tooltip, iconName, ...options}) {
    const row = addSliderRow(rows, settings, options, connectSettings);
    row.tooltip_text = tooltip;
    return addIcon(row, iconName);
}

function addAnimationRows(rows, settings, connectSettings) {
    // The animation itself is chosen in the Attention style of each element.
    const animation = new Adw.ExpanderRow({
        title: _('Animation'),
        tooltip_text: `${_('Timing and size of the animation the Attention styles pick')}\n${_(
            'Animations are skipped when animations are turned off in GNOME')}`,
    });
    rows.add(addIcon(animation, 'media-playback-start-symbolic'));
    const animationRows = expanderRows(animation);
    addAnimationSlider(animationRows, settings, connectSettings, {
        key: WINDOW_ATTENTION_SETTINGS.repeatCount,
        unit: '',
        title: _('Repeat'),
        tooltip: _('How many times the animation plays'),
        iconName: 'media-playlist-repeat-symbolic',
        lower: 1,
        upper: MAX_REPEAT_COUNT,
        // The right end plays until the window is focused, stored as 0.
        endValue: 0,
        format: value => value > MAX_REPEAT_COUNT ? _('∞ (until focused)') : `${value}`,
    });
    addAnimationSlider(animationRows, settings, connectSettings, {
        key: WINDOW_ATTENTION_SETTINGS.repeatInterval,
        unit: 's',
        title: _('Interval Between Repeats'),
        tooltip: _('Seconds between two plays of the animation'),
        iconName: 'preferences-system-time-symbolic',
        lower: 0,
        upper: 30,
    });
    addAnimationSlider(animationRows, settings, connectSettings, {
        key: WINDOW_ATTENTION_SETTINGS.animationSpeed,
        unit: '%',
        title: _('Animation Speed'),
        tooltip: _('Percentage of the normal speed'),
        iconName: 'media-seek-forward-symbolic',
        lower: 50,
        upper: 200,
        step: 5,
    });
    addCardSwitch(animationRows, settings, {
        key: WINDOW_ATTENTION_SETTINGS.animateHighlight,
        title: _('Animate with Icon Highlight'),
        tooltip: _('The highlight behind the icon, and the mark, move and zoom with it'),
        iconName: 'insert-link-symbolic',
    });
    addAnimationSlider(animationRows, settings, connectSettings, {
        key: WINDOW_ATTENTION_SETTINGS.animationDistance,
        unit: 'px',
        title: _('Distance'),
        tooltip: _('How far the icon moves at the peak of Hop, Squeeze, Shake and Wiggle'),
        iconName: 'go-up-symbolic',
        lower: 0,
        upper: 64,
    });
    addAnimationSlider(animationRows, settings, connectSettings, {
        key: WINDOW_ATTENTION_SETTINGS.animationZoom,
        unit: '%',
        title: _('Zoom'),
        tooltip: _('How large the icon gets at the peak of Hop, Squeeze, Shake and Wiggle, 100% keeps its size'),
        iconName: 'zoom-in-symbolic',
        lower: 100,
        upper: 200,
        step: 5,
    });
}

// The Window Attention section: what happens when a window asks for
// attention, with the timing of its animation. The mark and the animation
// are in the Attention styles.
export function addWindowAttentionRows(card, settings, connectSettings) {
    const expander = new Adw.ExpanderRow({
        title: _('Window Attention'),
        tooltip_text: `${_('What happens when a window wants attention')}\n${_(
            "Changes are previewed on this window's taskbar icon"
        )}`,
    });
    card.add(addIcon(expander, 'preferences-system-notifications-symbolic'));
    const rows = expanderRows(expander);
    addActionRow(rows, settings, connectSettings);
    // The timing also serves the Attention styles of window cards and Start
    // menu applications, which show whatever the action.
    addAnimationRows(rows, settings, connectSettings);
    return expander;
}
