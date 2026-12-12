// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Gtk from 'gi://Gtk';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {DODGE_WINDOW_MODE} from '../shared/autoHideSettings.js';
import {addChoiceCards, drawThemeChoice} from './choiceCards.js';
import {
    addColorRow,
    addComboRow,
    addToggleChoiceRow,
    createSwitchExpanderRow,
    createSwitchRow,
} from './preferencesWidgets.js';
import {bindPanelLabels} from './panelLabels.js';
import {addCardGroup, addIcon} from './panelShapeRows.js';
import {addSliderRow} from './sliderRow.js';
import {windowDodgeModeChoices} from './windowDodgeGroup.js';
import {setUnavailableReason} from './availabilityNotices.js';
import {addStyleSelectorRow} from './styleSelectorRow.js';

const THEME_SYSTEM = 'system';

export function addThemeCards(page, settings, connectSettings, {keyPrefix, tooltip}) {
    const followKey = `${keyPrefix}panel-theme-follow-system`;
    const themeKey = `${keyPrefix}panel-theme`;
    const group = page.addGroup({title: _('Theme')});
    group.tooltip_text = tooltip;
    const currentTheme = () => settings.get_boolean(followKey) ? THEME_SYSTEM : settings.get_string(themeKey);
    const cards = addChoiceCards(group, {
        choices: [
            {value: THEME_SYSTEM, label: _('System'), draw: drawThemeChoice(THEME_SYSTEM)},
            {value: 'light', label: _('Light'), draw: drawThemeChoice('light')},
            {value: 'dark', label: _('Dark'), draw: drawThemeChoice('dark')},
        ],
        columns: 3,
        onSelected: theme => {
            if (theme === currentTheme())
                return;
            if (theme === THEME_SYSTEM) {
                settings.set_boolean(followKey, true);
            } else {
                settings.set_string(themeKey, theme);
                settings.set_boolean(followKey, false);
            }
        },
        connectSettings,
    });
    const sync = () => cards.setActive(currentTheme());
    for (const key of [followKey, themeKey])
        connectSettings(settings, `changed::${key}`, sync);
    sync();
    return group;
}

// The style of the panel: its background, transparency, blur and border.
// Styles are made on the Styles page.
export function addPanelStyleCard(page, settings, connectSettings, {elementId, title, tooltip}) {
    const card = addCardGroup(page, {title: _('Background')});
    const row = addStyleSelectorRow(card, settings, connectSettings, elementId, {title: ''});
    bindPanelLabels(settings, connectSettings, [[row, 'title', title], [row, 'tooltip_text', tooltip]]);
    addIcon(row, 'applications-graphics-symbolic');
    return {card, row};
}

// Dynamic Transparency and the style the panel takes while a window touches
// it. The transparency itself belongs to the styles of the panel.
export function addTransparencyRows(group, settings, connectSettings, {
    keyPrefix,
    touchedElementId,
    switchTooltip,
    addAfterSwitch = () => {},
}) {
    const dynamicKey = `${keyPrefix}transparency-on-unmaximized`;
    const behaviorKey = `${keyPrefix}transparency-dynamic-behavior`;
    const dynamicRow = createSwitchRow(settings, {
        key: dynamicKey,
        title: _('Dynamic Transparency'),
    });
    bindPanelLabels(settings, connectSettings, [[dynamicRow, 'tooltip_text', switchTooltip]]);
    group.add(addIcon(dynamicRow, 'simple-taskbar-transparency-symbolic'));
    addAfterSwitch();
    const touchedRow = addStyleSelectorRow(group, settings, connectSettings, touchedElementId, {
        title: _('Style while dynamic transparency is on'),
    });
    touchedRow.tooltip_text = _('Its transparency is used while a window touches the panel');
    addIcon(touchedRow, 'applications-graphics-symbolic');
    const behaviorRow = addComboRow(group, settings, {
        key: behaviorKey,
        title: _('Windows That Touch It'),
        choices: windowDodgeModeChoices(),
    }, connectSettings);
    behaviorRow.tooltip_text = _('Windows that bring in the style above when they are near');
    addIcon(behaviorRow, 'focus-windows-symbolic');
    const distanceRow = addSliderRow(group, settings, {
        key: `${keyPrefix}transparency-dynamic-distance`,
        unit: 'px',
        title: _('Window Distance'),
        lower: 0,
        upper: 200,
    }, connectSettings);
    distanceRow.tooltip_text = _('How close a window must be to bring in the style above');
    addIcon(distanceRow, 'simple-taskbar-side-padding-symbolic');
    const animationRow = addSliderRow(group, settings, {
        key: `${keyPrefix}transparency-dynamic-animation-time`,
        unit: 'ms',
        title: _('Animation Duration'),
        lower: 0,
        upper: 2000,
        curve: 2,
        step: 10,
    }, connectSettings);
    animationRow.tooltip_text = _('Time taken to change between the two styles');
    addIcon(animationRow, 'preferences-system-time-symbolic');
    const dynamicRows = [touchedRow, behaviorRow, animationRow];
    let state = {available: true, blocked: false, blockedText: ''};
    const sync = () => {
        const {available, blocked, blockedText} = state;
        const dynamic = !blocked && settings.get_boolean(dynamicKey);
        setUnavailableReason(dynamicRow, blocked ? blockedText : '');
        dynamicRow.sensitive &&= available;
        for (const row of dynamicRows) {
            row.visible = dynamic;
            row.sensitive = available;
        }
        distanceRow.visible = dynamic &&
            settings.get_string(behaviorKey) !== DODGE_WINDOW_MODE.MAXIMIZED_WINDOWS;
        distanceRow.sensitive = available;
    };
    for (const key of [dynamicKey, behaviorKey])
        connectSettings(settings, `changed::${key}`, sync);
    return {
        sync(available, blocked, blockedText) {
            state = {available, blocked, blockedText};
            sync();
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
