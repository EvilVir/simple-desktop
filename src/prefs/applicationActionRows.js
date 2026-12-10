// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Adw from 'gi://Adw';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {CLICK_ACTION, HOVER_ACTION, normalizeLegacyMiddleClickAction} from '../shared/interactionActions.js';
import {addCardGroup, addCardSwitch, addCardSwitchExpander, addIcon, expanderRows} from './panelShapeRows.js';
import {addComboRow} from './preferencesWidgets.js';
import {addSliderRow} from './sliderRow.js';
import {addStyleSelectorRow} from './styleSelectorRow.js';
import {popupPlaceId} from '../shared/stylePlaces.js';
import {setUnavailableReason} from './availabilityNotices.js';

function clickActionLabels() {
    return {
        [CLICK_ACTION.CYCLE_MINIMIZE]: _('Cycle Windows + Minimize'),
        [CLICK_ACTION.CYCLE]: _('Cycle Through Windows'),
        [CLICK_ACTION.TOGGLE_SHOW_PREVIEW]: _('Toggle Single / Preview Multiple'),
        [CLICK_ACTION.TOGGLE_CYCLE]: _('Toggle Single / Cycle Multiple'),
        [CLICK_ACTION.TOGGLE_SPREAD]: _('Toggle Single / Spread Multiple'),
        [CLICK_ACTION.TOGGLE_WINDOWS]: _('Toggle Windows'),
        [CLICK_ACTION.RAISE_WINDOWS]: _('Raise Windows'),
        [CLICK_ACTION.LAUNCH]: _('Launch New Instance'),
        [CLICK_ACTION.MINIMIZE]: _('Minimize Window'),
        [CLICK_ACTION.QUIT]: _('Quit'),
        [CLICK_ACTION.KILL_PROCESS]: _('Kill process'),
    };
}

function clickActionChoices(actions) {
    const labels = clickActionLabels();
    return actions.map(value => ({value, label: labels[value]}));
}

function getApplicationClickActionChoices() {
    return clickActionChoices([
        CLICK_ACTION.CYCLE_MINIMIZE,
        CLICK_ACTION.CYCLE,
        CLICK_ACTION.TOGGLE_SHOW_PREVIEW,
        CLICK_ACTION.TOGGLE_CYCLE,
        CLICK_ACTION.TOGGLE_SPREAD,
        CLICK_ACTION.TOGGLE_WINDOWS,
        CLICK_ACTION.RAISE_WINDOWS,
        CLICK_ACTION.LAUNCH,
        CLICK_ACTION.KILL_PROCESS,
    ]);
}

function getClickActionOptionChoices() {
    return clickActionChoices([
        CLICK_ACTION.RAISE_WINDOWS,
        CLICK_ACTION.MINIMIZE,
        CLICK_ACTION.LAUNCH,
        CLICK_ACTION.CYCLE,
        CLICK_ACTION.CYCLE_MINIMIZE,
        CLICK_ACTION.TOGGLE_SHOW_PREVIEW,
        CLICK_ACTION.TOGGLE_CYCLE,
        CLICK_ACTION.TOGGLE_SPREAD,
        CLICK_ACTION.QUIT,
        CLICK_ACTION.KILL_PROCESS,
    ]);
}

function clickActionRows() {
    return [
        {
            key: 'shift-click-action',
            title: _('Shift+Click Action'),
            tooltip: _('Choose what happens when Shift+Clicking an application. On a folder it applies to each of its running applications.'),
        },
        {
            key: 'ctrl-click-action',
            title: _('Ctrl+Click Action'),
            tooltip: _('Choose what happens when Ctrl+Clicking an application. On a folder it applies to each of its running applications.'),
        },
        {
            key: 'middle-click-action',
            title: _('Middle-Click Action'),
            tooltip: _('Choose what happens when middle-clicking an application'),
        },
        {
            key: 'shift-middle-click-action',
            title: _('Shift+Middle-Click Action'),
            tooltip: _('Choose what happens when Shift+Middle-Clicking an application. On a folder it applies to each of its running applications.'),
        },
    ];
}

export function addClickActionsCard(page, settings, connectSettings) {
    normalizeLegacyMiddleClickAction(settings);
    const card = addCardGroup(page, {title: _('Click Actions')});
    const click = addComboRow(card, settings, {
        key: 'application-click-action',
        title: settings.isDefaultPanelWindows ? _('Grouped Application Click Action') : _('Click Action'),
        choices: getApplicationClickActionChoices(),
    }, connectSettings);
    click.tooltip_text = _('Choose what happens when a running application is clicked');
    addIcon(click, 'input-mouse-symbolic');
    if (settings.isDefaultPanelWindows) {
        const sync = () => {
            setUnavailableReason(click, settings.get_string('combine-app-buttons-mode') === 'when-full'
                ? '' : _('Needs Combine Windows set to Only When Full'));
        };
        connectSettings(settings, 'changed::combine-app-buttons-mode', sync);
        sync();
    }

    const otherActions = new Adw.ExpanderRow({title: _('Other Click Actions')});
    otherActions.tooltip_text = _('Configure modifier-click and middle-click actions');
    card.add(addIcon(otherActions, 'view-more-symbolic'));
    const rows = expanderRows(otherActions);
    const choices = getClickActionOptionChoices();
    for (const {tooltip, ...options} of clickActionRows()) {
        const row = addComboRow(rows, settings, {...options, choices}, connectSettings);
        row.tooltip_text = tooltip;
        addIcon(row, options.key.includes('middle') ? 'input-mouse-symbolic' : 'input-keyboard-symbolic');
    }
    return card.group;
}

export function addPreviewOptionsRow(card, settings, connectSettings) {
    const options = new Adw.ExpanderRow({
        title: _('Preview Options'),
        tooltip_text: _('Set the timing and actions for window previews'),
    });
    card.add(addIcon(options, 'view-dual-symbolic'));
    const rows = expanderRows(options);
    for (const [key, title, tooltip] of [
        ['show-window-previews-timeout', _('Time Before Showing'), _('Delay in milliseconds before opening a preview')],
        ['leave-timeout', _('Time Before Hiding'), _('Delay in milliseconds before closing a preview')],
    ]) {
        const row = addSliderRow(rows, settings, {key, title, unit: 'ms', lower: 0, upper: 2000, step: 25, curve: 2}, connectSettings);
        row.tooltip_text = tooltip;
        addIcon(row, 'preferences-system-time-symbolic');
    }
    addCardSwitch(rows, settings, {
        key: 'window-preview-enhanced-style',
        title: _('Enhanced'),
        tooltip: _('Use a more spacious style for the preview box'),
        iconName: 'view-dual-symbolic',
    });
    const offsetExpander = addCardSwitchExpander(rows, settings, {
        key: 'window-preview-offset-enabled',
        title: _('Custom Preview Distance'),
        tooltip: _('Measure the distance of the preview from the icon'),
        iconName: 'object-flip-vertical-symbolic',
    }, connectSettings);
    addSliderRow(
        {add: row => offsetExpander.add_row(addIcon(row, 'object-flip-vertical-symbolic'))},
        settings,
        {
            key: 'window-preview-offset',
            unit: 'px',
            title: _('Distance From Icon'),
            subtitle: _('Negative values tuck the preview under the icons'),
            lower: -64,
            upper: 64,
        },
        connectSettings
    );
    const paddingRow = addSliderRow(rows, settings, {
        key: 'window-preview-padding',
        title: _('Padding'),
        subtitle: _('Space between the edge of the box and the previews'),
        lower: -1,
        upper: 40,
        unit: 'px',
        format: value => value < 0 ? _('Default') : `${value} px`,
    }, connectSettings);
    addIcon(paddingRow, 'simple-taskbar-side-padding-symbolic');
    const spacingRow = addSliderRow(rows, settings, {
        key: 'window-preview-spacing',
        title: _('Spacing'),
        subtitle: _('Space between the previews'),
        lower: -1,
        upper: 40,
        unit: 'px',
        format: value => value < 0 ? _('Default') : `${value} px`,
    }, connectSettings);
    addIcon(spacingRow, 'simple-taskbar-item-spacing-symbolic');
    addCardSwitch(rows, settings, {
        key: 'preview-middle-click-close',
        title: _('Middle-Click Closes the Window'),
        tooltip: _('Close a window by middle-clicking its preview'),
        iconName: 'window-close-symbolic',
    });
    addCardSwitch(rows, settings, {
        key: 'window-preview-media-controls-enabled',
        title: _('Media Controls'),
        tooltip: _('Show playback controls and volume under previews of apps that play media'),
        iconName: 'media-playback-start-symbolic',
    });
    const animationRow = addComboRow(rows, settings, {
        key: 'window-preview-animation',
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
    animationRow.tooltip_text = _('Animation used when the window preview opens and closes');
    addIcon(animationRow, 'media-playback-start-symbolic');
    const animationDurationRow = addSliderRow(rows, settings, {
        key: 'window-preview-animation-duration',
        title: _('Animation Duration'),
        subtitle: _('How long the window preview takes to open and close'),
        lower: 0,
        upper: 1000,
        step: 10,
        unit: 'ms',
    }, connectSettings);
    addIcon(animationDurationRow, 'preferences-system-time-symbolic');
    addStyleSelectorRow(rows, settings, connectSettings, popupPlaceId('preview'), {
        title: _('Preview Style'),
    });
    addStyleSelectorRow(rows, settings, connectSettings, 'previewHighlight', {
        title: _('Preview Highlight Style'),
    });
    addCardSwitch(rows, settings, {
        key: 'peek-mode',
        title: _('Window Peeking'),
        tooltip: _('Bring the hovered window to the front temporarily'),
        iconName: 'view-reveal-symbolic',
    });
    const peekDelay = addSliderRow(rows, settings, {
        key: 'enter-peek-mode-timeout',
        title: _('Time Before Peeking'),
        unit: 'ms',
        lower: 50,
        upper: 2000,
        curve: 2,
        step: 25,
    }, connectSettings);
    peekDelay.tooltip_text = _('Delay in milliseconds before peeking');
    addIcon(peekDelay, 'preferences-system-time-symbolic');
    const opacity = addSliderRow(rows, settings, {
        key: 'peek-mode-opacity',
        title: _('Other Window Opacity'),
        format: value => `${Math.round(value / 255 * 100)}%`,
        lower: 0,
        upper: 255,
        step: 10,
    }, connectSettings);
    opacity.tooltip_text = _('Opacity of other windows while peeking');
    addIcon(opacity, 'simple-taskbar-transparency-symbolic');

    const sync = () => {
        options.visible = settings.get_string('application-hover-action') === HOVER_ACTION.SHOW_PREVIEWS;
        if (!options.visible)
            options.expanded = false;
        const animation = settings.get_string('window-preview-animation');
        animationDurationRow.visible = !['default', 'none'].includes(animation);
        const peeking = settings.get_boolean('peek-mode');
        peekDelay.visible = peeking;
        opacity.visible = peeking;
    };
    for (const key of ['application-hover-action', 'peek-mode', 'window-preview-animation'])
        connectSettings(settings, `changed::${key}`, sync);
    sync();
}
