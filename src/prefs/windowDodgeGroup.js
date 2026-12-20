// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {AUTO_HIDE_REVEAL_MODE, DODGE_WINDOW_MODE, pressureRevealAtBottom} from '../shared/autoHideSettings.js';
import {addComboRow, addToggleChoiceRow} from './preferencesWidgets.js';
import {bindPanelLabels} from './panelLabels.js';
import {addBarPreview, addCardGroup, addCardSwitch, addIcon} from './panelShapeRows.js';
import {addSliderRow} from './sliderRow.js';
import {setUnavailableReason} from './availabilityNotices.js';

function windowDodgeModeChoices() {
    return [
        {
            value: DODGE_WINDOW_MODE.ALL_WINDOWS,
            label: _('All windows'),
        },
        {
            value: DODGE_WINDOW_MODE.FOCUSED_APPLICATION,
            label: _('Only focused application’s windows'),
        },
        {
            value: DODGE_WINDOW_MODE.FOCUSED_WINDOW,
            label: _('Only focused window'),
        },
        {
            value: DODGE_WINDOW_MODE.MAXIMIZED_WINDOWS,
            label: _('Only maximized windows'),
        },
    ];
}

// Auto-hide and Dodge Windows exclude each other: turning one on turns the
// other off.
function connectCompetingModes(settings, connectSettings, enabledKey, autohideKey) {
    const disableCompetingMode = (selectedKey, competingKey) => {
        if (settings.get_boolean(selectedKey) && settings.get_boolean(competingKey))
            settings.set_boolean(competingKey, false);
    };
    connectSettings(settings, `changed::${enabledKey}`, () => disableCompetingMode(enabledKey, autohideKey));
    connectSettings(settings, `changed::${autohideKey}`, () => disableCompetingMode(autohideKey, enabledKey));
    disableCompetingMode(enabledKey, autohideKey);
}

// The Hiding card: the visibility of the bar, the windows it dodges and
// whether windows stop at it.
function addHidingCard(page, settings, connectSettings, {enabledKey, modeKey, autohideKey, stopWindowsKey}) {
    const visibilityCard = addCardGroup(page, {title: _('Hiding')});
    const visibilityRow = addComboRow(visibilityCard, settings, {
        key: autohideKey,
        title: _('Visibility'),
        choices: [
            {value: 'always', label: _('Always Shown')},
            {value: 'autohide', label: _('Auto-hide')},
            {value: 'dodge', label: _('Dodge Windows')},
        ],
        getValue: () => {
            if (settings.get_boolean(autohideKey))
                return 'autohide';
            return settings.get_boolean(enabledKey) ? 'dodge' : 'always';
        },
        setValue: value => {
            settings.set_boolean(autohideKey, value === 'autohide');
            settings.set_boolean(enabledKey, value === 'dodge');
        },
        changedKeys: [enabledKey],
    }, connectSettings);
    addIcon(visibilityRow, 'view-reveal-symbolic');
    const modeRow = addComboRow(visibilityCard, settings, {
        key: modeKey,
        title: _('Windows to Dodge'),
        choices: windowDodgeModeChoices(),
    }, connectSettings);
    addIcon(modeRow, 'focus-windows-symbolic');
    const stopWindowsRow = addCardSwitch(visibilityCard, settings, {
        key: stopWindowsKey,
        title: '',
        tooltip: '',
        iconName: 'window-restore-symbolic',
    });
    return {visibilityCard, visibilityRow, modeRow, stopWindowsRow};
}

// The Reveal and Hide card: how the hidden bar comes back and when it goes.
function addRevealCard(page, settings, connectSettings, {pointerRevealKey, autoHideKeys: keys, edgeReveal}) {
    const reveal = addCardGroup(page, {title: _('Reveal and Hide')});
    const pointerRevealRow = addCardSwitch(reveal, settings, {
        key: pointerRevealKey,
        title: _('Reveal on Pointer'),
        tooltip: '',
        iconName: 'input-mouse-symbolic',
    });
    const revealModeRow = addToggleChoiceRow(reveal, settings, {
        key: keys.revealMode,
        title: _('Reveal'),
        choices: [
            {value: AUTO_HIDE_REVEAL_MODE.INSTANT, label: _('Instant')},
            {value: AUTO_HIDE_REVEAL_MODE.DELAY, label: _('After a Delay')},
            {value: AUTO_HIDE_REVEAL_MODE.PRESSURE, label: _('Push Edge')},
        ],
    }, connectSettings);
    addIcon(revealModeRow, 'go-up-symbolic');
    const delayRow = addSliderRow(reveal, settings, {
        key: keys.revealDelay,
        unit: 'ms',
        title: _('Reveal Delay'),
        lower: 50,
        upper: 2000,
        curve: 2,
        step: 50,
    }, connectSettings);
    delayRow.tooltip_text = _('How long the pointer rests on the edge, in milliseconds');
    addIcon(delayRow, 'preferences-system-time-symbolic');
    const pressureRow = addSliderRow(reveal, settings, {
        key: keys.pressureThreshold,
        unit: 'px',
        title: _('Activation Pressure'),
        lower: 0,
        upper: 500,
        step: 10,
    }, connectSettings);
    pressureRow.tooltip_text = _('How far to push past the edge before revealing. Turns off the bottom hot edge when placed at the bottom.');
    addIcon(pressureRow, 'go-down-symbolic');
    const fullscreenRow = addCardSwitch(reveal, settings, {
        key: keys.revealFullscreen,
        title: _('Reveal Over Fullscreen Apps'),
        tooltip: '',
        iconName: 'view-fullscreen-symbolic',
    });
    const edgeRevealRow = addCardSwitch(reveal, settings, {
        key: edgeReveal.key,
        title: '',
        tooltip: '',
        iconName: 'simple-taskbar-side-padding-symbolic',
    });
    const overviewRow = addCardSwitch(reveal, settings, {
        key: keys.revealOverview,
        title: _('Reveal in Overview'),
        tooltip: '',
        iconName: 'view-app-grid-symbolic',
    });
    const hideDelayRow = addSliderRow(reveal, settings, {
        key: keys.hideDelay,
        unit: 'ms',
        title: _('Hide Delay'),
        lower: 0,
        upper: 2000,
        curve: 2,
        step: 50,
    }, connectSettings);
    addIcon(hideDelayRow, 'preferences-system-time-symbolic');
    return {reveal, pointerRevealRow, revealModeRow, delayRow, pressureRow, fullscreenRow, edgeRevealRow, overviewRow,
        hideDelayRow};
}

// The texts that name the taskbar or the panel, whichever the bar is.
function bindDodgeLabels(settings, connectSettings, rows, labels) {
    bindPanelLabels(settings, connectSettings, [
        [rows.visibilityCard.group, 'tooltip_text', labels.visibilityDescription],
        [rows.visibilityRow, 'tooltip_text', labels.visibilityTooltip],
        [rows.modeRow, 'tooltip_text', labels.modeSubtitle],
        [rows.stopWindowsRow, 'title', labels.stopWindowsTitle],
        [rows.stopWindowsRow, 'tooltip_text', labels.stopWindowsTooltip],
        [rows.reveal.group, 'tooltip_text', labels.timingDescriptions.reveal],
        [rows.pointerRevealRow, 'tooltip_text', labels.pointerRevealSubtitle],
        [rows.revealModeRow, 'tooltip_text', labels.timingDescriptions.revealMode],
        [rows.edgeRevealRow, 'title', labels.edgeReveal.title],
        [rows.edgeRevealRow, 'tooltip_text', labels.edgeReveal.subtitle],
        [rows.hideDelayRow, 'tooltip_text', labels.timingDescriptions.hideDelay],
        [rows.overviewRow, 'tooltip_text', [
            _('Show the auto-hidden taskbar or Dock while the Overview is open'),
            _('Show the auto-hidden panel or Dock while the Overview is open'),
        ]],
        [rows.fullscreenRow, 'tooltip_text', [
            _('Allow the pointer to reveal the taskbar or Dock over fullscreen applications'),
            _('Allow the pointer to reveal the panel or Dock over fullscreen applications'),
        ]],
    ]);
}

// Shows the rows that apply to the chosen visibility and reveal.
function syncDodgeRows(settings, rows, {enabledKey, pointerRevealKey, autohideKey, autoHideKeys: keys, edgeReveal,
    isAvailable}) {
    const autohide = settings.get_boolean(autohideKey);
    const dodge = settings.get_boolean(enabledKey);
    const revealable = (autohide || dodge) && settings.get_boolean(pointerRevealKey);
    const mode = settings.get_string(keys.revealMode);
    rows.visibilityCard.group.sensitive = isAvailable();
    rows.reveal.group.sensitive = isAvailable();
    rows.modeRow.visible = dodge;
    rows.stopWindowsRow.visible = !autohide && !dodge;
    rows.reveal.group.visible = autohide || dodge;
    for (const row of [rows.revealModeRow, rows.fullscreenRow])
        row.visible = revealable;
    rows.delayRow.visible = revealable && mode === AUTO_HIDE_REVEAL_MODE.DELAY;
    rows.pressureRow.visible = revealable && mode === AUTO_HIDE_REVEAL_MODE.PRESSURE;
    rows.edgeRevealRow.visible = revealable;
    setUnavailableReason(rows.edgeRevealRow, edgeReveal.isAvailable() ? '' : _('Needs the Fit to Contents shape or Floating'));
    rows.overviewRow.visible = autohide;
}

export function addWindowDodgeGroup(page, settings, options) {
    const {
        enabledKey,
        pointerRevealKey,
        autohideKey,
        autoHideKeys: keys,
        positionKey,
        edgeReveal,
        dock,
        previewTheme,
        availabilityKeys = [],
        connectSettings,
    } = options;
    const rowOptions = {...options, isAvailable: options.isAvailable ?? (() => true)};
    connectCompetingModes(settings, connectSettings, enabledKey, autohideKey);

    addBarPreview(page, settings, connectSettings, {
        dock,
        previewTheme,
        visibility: {autoHideKey: autohideKey, dodgeKey: enabledKey, pointerRevealKey},
    });
    const rows = {
        ...addHidingCard(page, settings, connectSettings, rowOptions),
        ...addRevealCard(page, settings, connectSettings, rowOptions),
    };
    bindDodgeLabels(settings, connectSettings, rows, rowOptions);

    const disableHotEdgeWithPressure = () => {
        if (pressureRevealAtBottom(settings, keys.revealMode, positionKey))
            settings.set_boolean('hot-edge-overview-enabled', false);
    };
    connectSettings(settings, `changed::${keys.revealMode}`, disableHotEdgeWithPressure);
    disableHotEdgeWithPressure();

    const sync = () => syncDodgeRows(settings, rows, rowOptions);
    for (const key of [autohideKey, enabledKey, pointerRevealKey, keys.revealMode, ...edgeReveal.changedKeys, ...availabilityKeys])
        connectSettings(settings, `changed::${key}`, sync);
    sync();
}
