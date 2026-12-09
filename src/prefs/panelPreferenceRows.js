// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Gtk from 'gi://Gtk';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {
    addColorRow,
    addComboRow,
    addSwitchRow,
    addToggleChoiceRow,
    createSwitchExpanderRow,
    createSwitchRow,
} from './preferencesWidgets.js';
import {createDynamicTransparencyOptionsButton} from './dynamicTransparencyDialog.js';
import {addSliderRow} from './sliderRow.js';
import {PANEL_SCROLL_ACTION} from '../shared/interactionActions.js';

function blockedSubtitle(blocked, blockedText, text) {
    return blocked ? blockedText : text;
}

export function addThemeRows(group, settings, connectSettings, {
    keyPrefix,
    followSubtitle,
    themeTitle,
    onFollowChanged,
}) {
    const followSwitch = createSwitchRow(settings, {
        key: `${keyPrefix}panel-theme-follow-system`,
        title: _('Follow System Theme'),
        subtitle: followSubtitle,
    });
    group.add(followSwitch);
    const themeRow = addToggleChoiceRow(group, settings, {
        key: `${keyPrefix}panel-theme`,
        title: themeTitle,
        subtitle: _('Choose the colour scheme when system matching is off'),
        choices: [
            {value: 'light', label: _('Light')},
            {value: 'dark', label: _('Dark')},
        ],
    }, connectSettings);
    followSwitch.connect('notify::active', () => onFollowChanged());
    return {followSwitch, themeRow};
}

export function addTransparencyRows(group, settings, connectSettings, {
    keyPrefix,
    switchSubtitle,
    optionsTitle,
    addAfterSwitch = () => {},
    onChanged,
}) {
    const dynamicSubtitle = _('Adjust transparency according to the selected window state');
    const enabledKey = `${keyPrefix}transparency-enabled`;
    // The amount of transparency belongs to the style of the panel.
    const enabledRow = createSwitchRow(settings, {
        key: enabledKey,
        title: _('Enable Transparency'),
        subtitle: switchSubtitle,
    });
    group.add(enabledRow);
    addAfterSwitch();
    const optionsButton = createDynamicTransparencyOptionsButton(settings, {
        title: optionsTitle,
        behaviorKey: `${keyPrefix}transparency-dynamic-behavior`,
        distanceKey: `${keyPrefix}transparency-dynamic-distance`,
        levelKey: `${keyPrefix}transparency-dynamic-level`,
        animationTimeKey: `${keyPrefix}transparency-dynamic-animation-time`,
    });
    const {row: dynamicRow, toggle: dynamicToggle} = addSwitchRow(group, settings, {
        key: `${keyPrefix}transparency-on-unmaximized`,
        title: _('Dynamic Transparency'),
        subtitle: dynamicSubtitle,
        addSuffix: row => row.add_suffix(optionsButton),
    });
    enabledRow.connect('notify::active', onChanged);
    dynamicToggle.connect('notify::active', onChanged);
    return {
        sync(available, blocked, blockedText) {
            enabledRow.sensitive = available && !blocked;
            enabledRow.subtitle = blockedSubtitle(blocked, blockedText, switchSubtitle);
            dynamicRow.sensitive = available && !blocked;
            dynamicRow.subtitle = blockedSubtitle(blocked, blockedText, dynamicSubtitle);
            optionsButton.sensitive = available && !blocked && dynamicToggle.active;
        },
    };
}

export function addGradientExpanderRow(group, settings, connectSettings, {
    enabledKey,
    startKey,
    colorKey,
    directionKey,
    title,
    subtitle,
    colorTitle,
    directionTitle,
}) {
    const expander = createSwitchExpanderRow(settings, {
        title,
        subtitle,
        getKey: () => enabledKey,
    }, connectSettings);
    group.add(expander);
    const rows = {add: row => expander.add_row(row)};
    const colorRow = addColorRow(rows, settings, {
        key: colorKey,
        title: colorTitle,
    }, connectSettings);
    const swapButton = new Gtk.Button({
        icon_name: 'object-flip-horizontal-symbolic',
        tooltip_text: _('Swap the background and gradient colors'),
        valign: Gtk.Align.CENTER,
    });
    swapButton.add_css_class('flat');
    swapButton.connect('clicked', () => {
        const start = settings.get_string(startKey);
        settings.set_string(startKey, settings.get_string(colorKey));
        settings.set_string(colorKey, start);
    });
    colorRow.add_suffix(swapButton);
    addToggleChoiceRow(rows, settings, {
        key: directionKey,
        title: directionTitle,
        subtitle: _('Choose how the gradient flows'),
        choices: [
            {value: 'vertical', label: _('Vertical')},
            {value: 'horizontal', label: _('Horizontal')},
        ],
    }, connectSettings);
    return expander;
}

export function addPanelScrollGroup(page, settings, connectSettings, {
    title,
    description,
    actionKey,
    actionSubtitle,
    delayKey,
    delaySubtitle,
    isAvailable = () => true,
}) {
    const group = page.addGroup({title, description});
    const actionRow = addComboRow(group, settings, {
        key: actionKey,
        title: _('Scroll Action'),
        subtitle: actionSubtitle,
        choices: getPanelScrollActionChoices(),
    }, connectSettings);
    const delayRow = addSliderRow(group, settings, {
        key: delayKey,
        unit: 'ms',
        title: _('Scroll Delay'),
        subtitle: delaySubtitle,
        lower: 5,
        upper: 250,
        step: 5,
    }, connectSettings);
    group.add(createSwitchRow(settings, {
        key: 'panel-scroll-ignore-natural',
        title: _('Ignore Natural Scrolling'),
        subtitle: _('Use traditional scrolling on the taskbar, the Dock, window previews, the volume icon and Quick Settings sliders'),
    }));
    const sync = () => {
        const available = isAvailable();
        actionRow.sensitive = available;
        delayRow.sensitive = available && settings.get_string(actionKey) !== PANEL_SCROLL_ACTION.DO_NOTHING;
    };
    connectSettings(settings, `changed::${actionKey}`, sync);
    sync();
    return {group, sync};
}

export function getPanelScrollActionChoices() {
    return [
        {
            value: PANEL_SCROLL_ACTION.SWITCH_WORKSPACE,
            label: _('Switch Workspace'),
        },
        {
            value: PANEL_SCROLL_ACTION.CYCLE_WINDOWS,
            label: _('Cycle Windows'),
        },
        {
            value: PANEL_SCROLL_ACTION.CHANGE_VOLUME,
            label: _('Change Volume'),
        },
        {
            value: PANEL_SCROLL_ACTION.DO_NOTHING,
            label: _('Do Nothing'),
        },
    ];
}
