// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import GObject from 'gi://GObject';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {
    WINDOW_ATTENTION_ACTION,
    WINDOW_ATTENTION_ANIMATION,
    WINDOW_ATTENTION_HIGHLIGHT_EFFECT,
    WINDOW_ATTENTION_SETTING_KEYS,
    WINDOW_ATTENTION_SETTINGS,
} from '../shared/windowAttentionSettings.js';
import {
    addColorRow,
    addComboRow,
    createPreferencesDialogButton,
    createSwitchRow,
    PreferencesOptionsDialog,
} from './preferencesWidgets.js';
import {addSliderRow} from './sliderRow.js';
import {addStyleSelectorRow} from './styleSelectorRow.js';


export function createWindowAttentionOptionsButton(settings) {
    return createPreferencesDialogButton(
        settings,
        _('Window Attention'),
        WindowAttentionDialog
    );
}

const WindowAttentionDialog = GObject.registerClass(
class WindowAttentionDialog extends PreferencesOptionsDialog {
    constructor({settings, parent}) {
        super({
            settings,
            parent,
            title: _('Window Attention'),
            width: 640,
            height: 680,
        });

        const {addGroup, connectSettings} = this._dialogContent;

        const actionGroup = addGroup({
            title: _('Behavior'),
            description: `${_(
                'Applications can ask for attention, for example when a message arrives or a task finishes'
            )}\n${_("Changes are previewed on this window's taskbar icon")}`,
        });
        addComboRow(
            actionGroup,
            settings,
            {
                key: WINDOW_ATTENTION_SETTINGS.action,
                title: _('When a Window Wants Attention'),
                subtitle: _('A window that was just opened is always focused, and the application in use is left alone'),
                choices: [
                    {value: WINDOW_ATTENTION_ACTION.NOTIFY, label: _('Show a Notification')},
                    {value: WINDOW_ATTENTION_ACTION.FOCUS, label: _('Focus the Window')},
                    {value: WINDOW_ATTENTION_ACTION.MARK, label: _('Mark the Taskbar Icon')},
                ],
            },
            connectSettings
        );

        const highlightGroup = addGroup({
            title: _('Attention Mark'),
            description: _('Mark the icon until its window is focused'),
        });
        addStyleSelectorRow(highlightGroup, settings, connectSettings, 'attention', {
            title: _('Style'),
            subtitle: _('Default draws the mark like the application icon highlight'),
        });
        addComboRow(
            highlightGroup,
            settings,
            {
                key: WINDOW_ATTENTION_SETTINGS.highlightEffect,
                title: _('Extra Effect'),
                subtitle: _('Drawn on top of the mark'),
                choices: [
                    {value: WINDOW_ATTENTION_HIGHLIGHT_EFFECT.NONE, label: _('None')},
                    {value: WINDOW_ATTENTION_HIGHLIGHT_EFFECT.GLOW, label: _('Glow')},
                    {value: WINDOW_ATTENTION_HIGHLIGHT_EFFECT.LINE, label: _('Line')},
                    {value: WINDOW_ATTENTION_HIGHLIGHT_EFFECT.BORDER, label: _('Border')},
                ],
            },
            connectSettings
        );
        const colorRow = addComboRow(
            highlightGroup,
            settings,
            {
                key: WINDOW_ATTENTION_SETTINGS.effectColorSource,
                title: _('Effect Color'),
                choices: [
                    {value: 'indicator', label: _('Running Indicator')},
                    {value: 'custom', label: _('Custom')},
                    {value: 'dominant', label: _('Icon Dominant')},
                    {value: 'accent', label: _('Accent')},
                ],
            },
            connectSettings
        );
        const customColorRow = addColorRow(highlightGroup, settings, {
            key: WINDOW_ATTENTION_SETTINGS.highlightColor,
            title: _('Custom Effect Color'),
        }, connectSettings);
        const transparencyRow = addSliderRow(
            highlightGroup,
            settings,
            {
                key: WINDOW_ATTENTION_SETTINGS.highlightOpacity,
                unit: '%',
                title: _('Effect Transparency'),
                subtitle: _('0% is opaque and 100% is fully transparent'),
                lower: 10,
                upper: 100,
                invertFrom: 100,
                step: 5,
            },
            connectSettings
        );
        const syncEffectRows = () => {
            const effect = settings.get_string(WINDOW_ATTENTION_SETTINGS.highlightEffect) !==
                WINDOW_ATTENTION_HIGHLIGHT_EFFECT.NONE;
            colorRow.visible = effect;
            transparencyRow.visible = effect;
            customColorRow.visible = effect && settings.get_string(WINDOW_ATTENTION_SETTINGS.effectColorSource) === 'custom';
        };
        connectSettings(settings, `changed::${WINDOW_ATTENTION_SETTINGS.highlightEffect}`, syncEffectRows);
        connectSettings(settings, `changed::${WINDOW_ATTENTION_SETTINGS.effectColorSource}`, syncEffectRows);
        syncEffectRows();

        const animationGroup = addGroup({
            title: _('Animation'),
            description: _('Move the icon to catch your eye'),
        });
        addComboRow(
            animationGroup,
            settings,
            {
                key: WINDOW_ATTENTION_SETTINGS.animation,
                title: _('Animation'),
                subtitle: _('Animations are skipped when animations are turned off in GNOME'),
                choices: [
                    {value: WINDOW_ATTENTION_ANIMATION.NONE, label: _('None')},
                    {value: WINDOW_ATTENTION_ANIMATION.BOUNCE, label: _('Bounce')},
                    {value: WINDOW_ATTENTION_ANIMATION.SQUEEZE, label: _('Squeeze')},
                    {value: WINDOW_ATTENTION_ANIMATION.SHAKE, label: _('Shake')},
                    {value: WINDOW_ATTENTION_ANIMATION.WIGGLE, label: _('Wiggle')},
                ],
            },
            connectSettings
        );
        const highlightMotionRow = createSwitchRow(settings, {
            key: WINDOW_ATTENTION_SETTINGS.animateHighlight,
            title: _('Animate with Icon Highlight'),
            subtitle: _('The highlight behind the icon, and the mark, move and zoom with it'),
        });
        animationGroup.add(highlightMotionRow);
        const timingRows = [
            addSliderRow(
                animationGroup,
                settings,
                {
                    key: WINDOW_ATTENTION_SETTINGS.repeatCount,
                    unit: '',
                    title: _('Repeat'),
                    subtitle: _('How many times the animation plays'),
                    lower: 0,
                    upper: 10,
                    format: value => value === 0 ? _('Until Focused') : `${value}`,
                },
                connectSettings
            ),
            addSliderRow(
                animationGroup,
                settings,
                {
                    key: WINDOW_ATTENTION_SETTINGS.repeatInterval,
                    unit: 's',
                    title: _('Interval Between Repeats'),
                    subtitle: _('Seconds between two plays of the animation'),
                    lower: 1,
                    upper: 30,
                },
                connectSettings
            ),
            addSliderRow(
                animationGroup,
                settings,
                {
                    key: WINDOW_ATTENTION_SETTINGS.animationSpeed,
                    unit: '%',
                    title: _('Animation Speed'),
                    subtitle: _('Percentage of the normal speed'),
                    lower: 50,
                    upper: 200,
                    step: 5,
                },
                connectSettings
            ),
        ];
        const motionRows = [
            highlightMotionRow,
            addSliderRow(
                animationGroup,
                settings,
                {
                    key: WINDOW_ATTENTION_SETTINGS.animationDistance,
                    unit: 'px',
                    title: _('Distance'),
                    subtitle: _('How far the icon moves at the peak of the animation'),
                    lower: 0,
                    upper: 64,
                },
                connectSettings
            ),
            addSliderRow(
                animationGroup,
                settings,
                {
                    key: WINDOW_ATTENTION_SETTINGS.animationZoom,
                    unit: '%',
                    title: _('Zoom'),
                    subtitle: _('How large the icon gets at the peak, 100% keeps its size'),
                    lower: 100,
                    upper: 200,
                    step: 5,
                },
                connectSettings
            ),
        ];

        const syncSensitivity = () => {
            const marking = settings.get_string(WINDOW_ATTENTION_SETTINGS.action) ===
                WINDOW_ATTENTION_ACTION.MARK;
            highlightGroup.sensitive = marking;
            animationGroup.sensitive = marking;
            const animated = settings.get_string(WINDOW_ATTENTION_SETTINGS.animation) !==
                WINDOW_ATTENTION_ANIMATION.NONE;
            // The spark of the border runs on the schedule of the animation.
            const lapping = settings.get_string(WINDOW_ATTENTION_SETTINGS.highlightEffect) ===
                    WINDOW_ATTENTION_HIGHLIGHT_EFFECT.BORDER;
            for (const row of timingRows)
                row.sensitive = animated || lapping;
            for (const row of motionRows)
                row.sensitive = animated;
        };
        for (const key of [
            WINDOW_ATTENTION_SETTINGS.action,
            WINDOW_ATTENTION_SETTINGS.animation,
            WINDOW_ATTENTION_SETTINGS.highlightEffect,
        ])
            connectSettings(settings, `changed::${key}`, syncSensitivity);
        syncSensitivity();
    }

    _resetKeys() {
        return WINDOW_ATTENTION_SETTING_KEYS;
    }

    _resetElements() {
        return ['attention'];
    }
}
);
