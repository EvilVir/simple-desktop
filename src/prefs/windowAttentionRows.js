// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Adw from 'gi://Adw';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {
    WINDOW_ATTENTION_ACTION,
    WINDOW_ATTENTION_ANIMATION,
    WINDOW_ATTENTION_HIGHLIGHT_EFFECT,
    WINDOW_ATTENTION_SETTINGS,
} from '../shared/windowAttentionSettings.js';
import {addComboRow} from './preferencesWidgets.js';
import {addCardSwitch, addCardSwitchExpander, addIcon, expanderRows} from './panelShapeRows.js';
import {addSliderRow} from './sliderRow.js';
import {addStyleSelectorRow} from './styleSelectorRow.js';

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

function addMarkRows(rows, settings, connectSettings) {
    const mark = addCardSwitchExpander(rows, settings, {
        key: WINDOW_ATTENTION_SETTINGS.highlightEnabled,
        title: _('Mark the Icon'),
        tooltip: `${_('Mark the icon until its window is focused')}\n${_('Drawn like the highlight of your taskbar style')}`,
        iconName: 'starred-symbolic',
    }, connectSettings);
    const markRows = expanderRows(mark);
    const style = addStyleSelectorRow(markRows, settings, connectSettings, 'attention', {title: _('Mark Style')});
    style.tooltip_text = _('The background fills the mark and the border colors the extra effect; without a border the effect uses the running indicator color');
    addIcon(style, 'applications-graphics-symbolic');
    const effect = addComboRow(markRows, settings, {
        key: WINDOW_ATTENTION_SETTINGS.highlightEffect,
        title: _('Extra Effect'),
        choices: [
            {value: WINDOW_ATTENTION_HIGHLIGHT_EFFECT.NONE, label: _('None')},
            {value: WINDOW_ATTENTION_HIGHLIGHT_EFFECT.GLOW, label: _('Glow')},
            {value: WINDOW_ATTENTION_HIGHLIGHT_EFFECT.LINE, label: _('Line')},
            {value: WINDOW_ATTENTION_HIGHLIGHT_EFFECT.BORDER, label: _('Border')},
        ],
    }, connectSettings);
    effect.tooltip_text = _('Drawn on top of the mark');
    addIcon(effect, 'weather-clear-symbolic');
    return mark;
}

function addAnimationSlider(rows, settings, connectSettings, {tooltip, iconName, ...options}) {
    const row = addSliderRow(rows, settings, options, connectSettings);
    row.tooltip_text = tooltip;
    return addIcon(row, iconName);
}

function addAnimationRows(rows, settings, connectSettings) {
    const animation = new Adw.ExpanderRow({
        title: _('Animation'),
        tooltip_text: _('Move the icon to catch your eye'),
    });
    rows.add(addIcon(animation, 'media-playback-start-symbolic'));
    const animationRows = expanderRows(animation);
    const kind = addComboRow(animationRows, settings, {
        key: WINDOW_ATTENTION_SETTINGS.animation,
        title: _('Animation'),
        choices: [
            {value: WINDOW_ATTENTION_ANIMATION.NONE, label: _('None')},
            {value: WINDOW_ATTENTION_ANIMATION.BOUNCE, label: _('Bounce')},
            {value: WINDOW_ATTENTION_ANIMATION.SQUEEZE, label: _('Squeeze')},
            {value: WINDOW_ATTENTION_ANIMATION.SHAKE, label: _('Shake')},
            {value: WINDOW_ATTENTION_ANIMATION.WIGGLE, label: _('Wiggle')},
        ],
    }, connectSettings);
    kind.tooltip_text = _('Animations are skipped when animations are turned off in GNOME');
    addIcon(kind, 'media-playback-start-symbolic');
    const timingRows = [
        addAnimationSlider(animationRows, settings, connectSettings, {
            key: WINDOW_ATTENTION_SETTINGS.repeatCount,
            unit: '',
            title: _('Repeat'),
            tooltip: _('How many times the animation plays'),
            iconName: 'media-playlist-repeat-symbolic',
            lower: 0,
            upper: 10,
            format: value => value === 0 ? _('Until Focused') : `${value}`,
        }),
        addAnimationSlider(animationRows, settings, connectSettings, {
            key: WINDOW_ATTENTION_SETTINGS.repeatInterval,
            unit: 's',
            title: _('Interval Between Repeats'),
            tooltip: _('Seconds between two plays of the animation'),
            iconName: 'preferences-system-time-symbolic',
            lower: 1,
            upper: 30,
        }),
        addAnimationSlider(animationRows, settings, connectSettings, {
            key: WINDOW_ATTENTION_SETTINGS.animationSpeed,
            unit: '%',
            title: _('Animation Speed'),
            tooltip: _('Percentage of the normal speed'),
            iconName: 'media-seek-forward-symbolic',
            lower: 50,
            upper: 200,
            step: 5,
        }),
    ];
    const motionRows = [
        addCardSwitch(animationRows, settings, {
            key: WINDOW_ATTENTION_SETTINGS.animateHighlight,
            title: _('Animate with Icon Highlight'),
            tooltip: _('The highlight behind the icon, and the mark, move and zoom with it'),
            iconName: 'insert-link-symbolic',
        }),
        addAnimationSlider(animationRows, settings, connectSettings, {
            key: WINDOW_ATTENTION_SETTINGS.animationDistance,
            unit: 'px',
            title: _('Distance'),
            tooltip: _('How far the icon moves at the peak of the animation'),
            iconName: 'go-up-symbolic',
            lower: 0,
            upper: 64,
        }),
        addAnimationSlider(animationRows, settings, connectSettings, {
            key: WINDOW_ATTENTION_SETTINGS.animationZoom,
            unit: '%',
            title: _('Zoom'),
            tooltip: _('How large the icon gets at the peak, 100% keeps its size'),
            iconName: 'zoom-in-symbolic',
            lower: 100,
            upper: 200,
            step: 5,
        }),
    ];
    return {animation, timingRows, motionRows};
}

// The Window Attention section: what happens when a window asks for
// attention, with the mark and the animation of its taskbar icon.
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
    const mark = addMarkRows(rows, settings, connectSettings);
    const {animation, timingRows, motionRows} = addAnimationRows(rows, settings, connectSettings);

    const syncSensitivity = () => {
        const marking = settings.get_string(WINDOW_ATTENTION_SETTINGS.action) ===
            WINDOW_ATTENTION_ACTION.MARK;
        mark.sensitive = marking;
        animation.sensitive = marking;
        const animated = settings.get_string(WINDOW_ATTENTION_SETTINGS.animation) !==
            WINDOW_ATTENTION_ANIMATION.NONE;
        // The spark of the border runs on the schedule of the animation.
        const lapping = settings.get_boolean(WINDOW_ATTENTION_SETTINGS.highlightEnabled) &&
            settings.get_string(WINDOW_ATTENTION_SETTINGS.highlightEffect) ===
                WINDOW_ATTENTION_HIGHLIGHT_EFFECT.BORDER;
        for (const row of timingRows)
            row.sensitive = animated || lapping;
        for (const row of motionRows)
            row.sensitive = animated;
    };
    for (const key of [
        WINDOW_ATTENTION_SETTINGS.action,
        WINDOW_ATTENTION_SETTINGS.animation,
        WINDOW_ATTENTION_SETTINGS.highlightEnabled,
        WINDOW_ATTENTION_SETTINGS.highlightEffect,
    ])
        connectSettings(settings, `changed::${key}`, syncSensitivity);
    syncSensitivity();
    return expander;
}
