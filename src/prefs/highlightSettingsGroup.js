// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Adw from 'gi://Adw';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {
    CLASSIC_HIGHLIGHT_SETTINGS,
    HIGHLIGHT_SIZE_SETTINGS,
    TASKBAR_HIGHLIGHT_STYLE,
} from '../shared/classicHighlightSettings.js';
import {addCardGroup, addCardSwitch, addCardSwitchExpander, addIcon, expanderRows} from './panelShapeRows.js';
import {addColorRow, createStateChoiceRow, createSwitchRow} from './preferencesWidgets.js';
import {addSliderRow} from './sliderRow.js';

const PANEL_SHAPE_KEYS = [
    'default-gnome-panel',
    'dock-mode',
    'dock-panel-mode',
    'dock-panel-height-follow-icon-size',
    'panel-height-follow-icon-size',
    'taskbar-dynamic',
    'hide-app-labels',
    'panel-position',
    'dock-position',
];

// The corners come from the corner radius of the style; the size of the
// highlight comes from the options of the app Buttons style.
export function addHighlightGroups({page, groups, settings, connectSettings, dock}) {
    const highlight = addCardGroup(page, {title: _('Highlight')});
    groups.push(highlight.group);
    const styleRow = createStateChoiceRow(settings, connectSettings, {
        title: _('Hover and Focus Effect'),
        tooltip: _('Choose the highlight texture shown in the preview'),
        choices: [
            {value: TASKBAR_HIGHLIGHT_STYLE.GLASS, label: _('Glass')},
            {value: TASKBAR_HIGHLIGHT_STYLE.CLASSIC, label: _('Classic')},
        ],
        getValue: () => settings.get_string('taskbar-highlight-style'),
        setValue: style => settings.set_string('taskbar-highlight-style', style),
        changedKeys: ['taskbar-highlight-style'],
    });
    highlight.add(addIcon(styleRow, 'simple-taskbar-highlight-symbolic'));
    const options = new Adw.ExpanderRow({title: _('Highlight Options')});
    highlight.add(addIcon(options, 'view-more-symbolic'));
    const optionRows = expanderRows(options);
    const hoverSwitch = addCardSwitch(optionRows, settings, {
        key: CLASSIC_HIGHLIGHT_SETTINGS.hoverEnabled,
        title: _('Highlight Hovered Apps'),
        tooltip: _('Highlight application icons under the pointer'),
        iconName: 'input-mouse-symbolic',
    });
    const hoverExpander = addCardSwitchExpander(optionRows, settings, {
        key: CLASSIC_HIGHLIGHT_SETTINGS.hoverEnabled,
        title: _('Highlight Hovered Apps'),
        tooltip: _('Highlight application icons under the pointer'),
        iconName: 'input-mouse-symbolic',
    }, connectSettings);
    const hoverRows = expanderRows(hoverExpander);
    for (const [key, title] of [
        [CLASSIC_HIGHLIGHT_SETTINGS.hoverColor, _('Hover Color')],
        [CLASSIC_HIGHLIGHT_SETTINGS.pressedColor, _('Pressed Color')],
    ])
        addIcon(addColorRow(hoverRows, settings, {key, title}, connectSettings), 'color-select-symbolic');
    const hoverStrengthRow = addSliderRow(hoverRows, settings, {
        key: CLASSIC_HIGHLIGHT_SETTINGS.hoverOpacity,
        unit: '%',
        title: _('Hover Highlight Strength'),
        subtitle: _('100% is the normal highlight'),
        lower: 5,
        upper: 400,
        step: 5,
        scale: 4,
    }, connectSettings);
    addIcon(hoverStrengthRow, 'simple-taskbar-transparency-symbolic');
    const pressedStrengthRow = addSliderRow(hoverRows, settings, {
        key: CLASSIC_HIGHLIGHT_SETTINGS.pressedOpacity,
        unit: '%',
        title: _('Pressed Highlight Strength'),
        subtitle: _('100% is the normal highlight'),
        lower: 5,
        upper: 400,
        step: 5,
    }, connectSettings);
    addIcon(pressedStrengthRow, 'simple-taskbar-transparency-symbolic');

    const focusSwitch = addCardSwitch(optionRows, settings, {
        key: CLASSIC_HIGHLIGHT_SETTINGS.focusEnabled,
        title: _('Highlight the Focused App'),
        tooltip: _('Keep a highlight behind the application that owns the active window'),
        iconName: 'focus-windows-symbolic',
    });
    const focusExpander = addCardSwitchExpander(optionRows, settings, {
        key: CLASSIC_HIGHLIGHT_SETTINGS.focusEnabled,
        title: _('Highlight the Focused App'),
        tooltip: _('Keep a highlight behind the application that owns the active window'),
        iconName: 'focus-windows-symbolic',
    }, connectSettings);
    const focusRows = expanderRows(focusExpander);
    const dominantSwitch = createSwitchRow(settings, {
        key: CLASSIC_HIGHLIGHT_SETTINGS.focusDominant,
        title: _('Use Icon Dominant Color'),
    });
    focusRows.add(addIcon(dominantSwitch, 'color-select-symbolic'));
    const focusColorRow = addColorRow(focusRows, settings, {
        key: CLASSIC_HIGHLIGHT_SETTINGS.focusColor,
        title: _('Focus Color'),
    }, connectSettings);
    addIcon(focusColorRow, 'color-select-symbolic');
    const opacityRow = addSliderRow(focusRows, settings, {
        key: CLASSIC_HIGHLIGHT_SETTINGS.focusOpacity,
        unit: '%',
        title: _('Focus Highlight Strength'),
        subtitle: _('100% is the normal highlight'),
        lower: 4,
        upper: 400,
        step: 4,
        scale: 4,
    }, connectSettings);
    addIcon(opacityRow, 'simple-taskbar-transparency-symbolic');
    const glassFocusOpacityRow = addSliderRow(focusRows, settings, {
        key: CLASSIC_HIGHLIGHT_SETTINGS.glassFocusOpacity,
        unit: '%',
        title: _('Focus Highlight Strength'),
        subtitle: _('100% is the normal highlight'),
        lower: 5,
        upper: 400,
        step: 5,
    }, connectSettings);
    addIcon(glassFocusOpacityRow, 'simple-taskbar-transparency-symbolic');

    const sync = () => {
        const style = settings.get_string('taskbar-highlight-style');
        const classic = style === TASKBAR_HIGHLIGHT_STYLE.CLASSIC;
        const windows10 = settings.get_boolean('windows-10-theme-enabled');
        const windowsXp = settings.get_boolean('windows-xp-theme-enabled');
        highlight.group.title = windowsXp ? '' : _('Highlight');
        styleRow.visible = !windowsXp && !windows10;
        // The styles are used by every theme, so the options stay; only
        // the rows the Windows XP look has no use for go.
        hoverSwitch.visible = !windowsXp && !classic;
        hoverExpander.visible = !windowsXp && classic;
        focusSwitch.visible = !windowsXp && !classic;
        focusExpander.visible = !windowsXp && classic;
        focusColorRow.visible = !settings.get_boolean(CLASSIC_HIGHLIGHT_SETTINGS.focusDominant);
        opacityRow.visible = classic;
        glassFocusOpacityRow.visible = !classic;
    };
    for (const key of [
        'taskbar-highlight-style',
        'windows-10-theme-enabled',
        'windows-xp-theme-enabled',
        'combine-app-buttons-mode',
        CLASSIC_HIGHLIGHT_SETTINGS.focusDominant,
        HIGHLIGHT_SIZE_SETTINGS.enabled,
        ...(settings.isDefaultPanelWindows ? [] : PANEL_SHAPE_KEYS),
    ])
        connectSettings(settings, `changed::${key}`, sync);
    sync();
}
