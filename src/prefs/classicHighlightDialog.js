// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import GObject from 'gi://GObject';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {
    CLASSIC_HIGHLIGHT_SETTINGS,
    HIGHLIGHT_DIALOG_SETTING_KEYS,
    HIGHLIGHT_LENGTH_SETTING_KEYS,
    HIGHLIGHT_LENGTH_SETTINGS,
    HIGHLIGHT_SIZE_SETTINGS,
} from '../shared/classicHighlightSettings.js';
import {
    highlightFitToIconHasEffect,
    highlightLengthLowerBound,
    highlightLengthUpperBound,
    highlightSizeLowerBound,
    highlightSizeUpperBound,
    matchHighlightSizeParity,
    taskbarAppLabelsVisible,
} from '../shared/panelSizing.js';
import {
    createPreferencesDialogButton,
    PreferencesOptionsDialog,
    createSwitchExpanderRow,
    createSwitchRow,
} from './preferencesWidgets.js';
import {addSliderRow} from './sliderRow.js';
import {addStyleSelectorRow, createStyleSelectorRow} from './styleSelectorRow.js';

function addHighlightExtentRows(group, settings, connectSettings, {
    keys,
    iconSize,
    switchTitle,
    switchSubtitle,
    rowTitle,
    rowSubtitle,
    lower,
    upper,
    available,
    locked,
}) {
    const alignStoredSize = () => {
        const stored = settings.get_int(keys.size);
        const aligned = Math.max(
            lower,
            matchHighlightSizeParity(stored, iconSize)
        );
        if (!locked && aligned !== stored)
            settings.set_int(keys.size, aligned);
    };

    const toggle = createSwitchExpanderRow(settings, {
        title: switchTitle,
        subtitle: switchSubtitle,
        getKey: () => keys.enabled,
    }, connectSettings);
    group.add(toggle);
    const row = addSliderRow(
        null,
        settings,
        {
            key: keys.size,
            title: rowTitle,
            subtitle: rowSubtitle,
            lower,
            upper,
            step: 2,
            addRow: sliderRow => toggle.add_row(sliderRow),
        },
        connectSettings
    );
    toggle.sensitive = available && !locked;
    toggle.connect('map', alignStoredSize);
    return {toggle, row};
}

export function createClassicHighlightOptionsButton(settings) {
    return createPreferencesDialogButton(
        settings,
        _('Highlight Options'),
        ClassicHighlightOptionsDialog
    );
}

export const ClassicHighlightOptionsDialog = GObject.registerClass(
class ClassicHighlightOptionsDialog extends PreferencesOptionsDialog {
    constructor({settings, parent}) {
        super({
            settings,
            parent,
            title: _('Highlight Options'),
            width: 640,
            height: 580,
        });

        const {addGroup, connectSettings} = this._dialogContent;
        const windows10Theme = settings.get_boolean(
            'windows-10-theme-enabled'
        );

        const sizeGroup = addGroup({
            title: _('Highlight Size'),
            description: _(
                'Set how far the highlight reaches across the panel'
            ),
        });

        const iconSize = settings.get_int('icon-size');
        const borderRadiusRow = addSliderRow(
            sizeGroup,
            settings,
            {
                key: CLASSIC_HIGHLIGHT_SETTINGS.borderRadius,
                title: _('Highlight Border Radius'),
                subtitle: _('Border radius in pixels'),
                lower: 0,
                upper: 10,
            },
            connectSettings
        );
        const followIconSubtitle = _(
            'Keep the highlight around the icon and running indicator instead of following the panel thickness'
        );
        const followIconSwitch = createSwitchRow(settings, {
            key: HIGHLIGHT_SIZE_SETTINGS.followIcon,
            title: _('Fit Highlight to Icon'),
            subtitle: followIconSubtitle,
        });
        sizeGroup.add(followIconSwitch);
        const {toggle: customThicknessSwitch} = addHighlightExtentRows(
            sizeGroup,
            settings,
            connectSettings,
            {
                keys: HIGHLIGHT_SIZE_SETTINGS,
                iconSize,
                switchTitle: _('Custom Highlight Thickness'),
                switchSubtitle: _(
                    'Keep the highlight a fixed size instead of following the panel thickness'
                ),
                rowTitle: _('Highlight Thickness'),
                rowSubtitle: _('Size across the panel in pixels'),
                lower: highlightSizeLowerBound(iconSize),
                upper: highlightSizeUpperBound(iconSize),
                available: true,
                locked: windows10Theme,
            }
        );
        const syncFollowIconSwitch = () => {
            const hasEffect = highlightFitToIconHasEffect(settings);
            followIconSwitch.sensitive = !windows10Theme &&
                !customThicknessSwitch.enable_expansion && hasEffect;
            followIconSwitch.subtitle = hasEffect
                ? followIconSubtitle
                : _('Has no effect while the panel thickness follows the icon size');
        };
        customThicknessSwitch.connect('notify::enable-expansion', syncFollowIconSwitch);
        if (!settings.isDefaultPanelWindows) {
            for (const key of [
                'default-gnome-panel',
                'dock-mode',
                'dock-panel-mode',
                'dock-panel-height-follow-icon-size',
                'panel-height-follow-icon-size',
                'taskbar-dynamic',
                'windows-xp-theme-enabled',
            ])
                connectSettings(settings, `changed::${key}`, syncFollowIconSwitch);
        }
        syncFollowIconSwitch();
        if (!settings.isDefaultPanelWindows) {
            addHighlightExtentRows(
                sizeGroup,
                settings,
                connectSettings,
                {
                    keys: HIGHLIGHT_LENGTH_SETTINGS,
                    iconSize,
                    switchTitle: _('Custom Highlight Length'),
                    switchSubtitle: _(
                        'Grow the highlight along the panel beyond the application icon'
                    ),
                    rowTitle: _('Highlight Length'),
                    rowSubtitle: _('Size along the panel in pixels'),
                    lower: highlightLengthLowerBound(settings, iconSize),
                    upper: highlightLengthUpperBound(iconSize),
                    available: !taskbarAppLabelsVisible(settings),
                    locked: windows10Theme,
                }
            );
        }

        const styleGroup = addGroup({
            title: _('Highlight Style'),
            description: _('Styles are made on the Styles page'),
        });
        const element = id => this._styleElement(id);
        addStyleSelectorRow(styleGroup, settings, connectSettings, element('iconHighlight'), {
            title: _('Highlight Style'),
            subtitle: _('Pressed icons, and hovered or focused ones without a style of their own'),
        });
        for (const [key, title, elementId] of [
            [CLASSIC_HIGHLIGHT_SETTINGS.hoverEnabled, _('Highlight Hovering Application Icons'), 'iconHover'],
            [CLASSIC_HIGHLIGHT_SETTINGS.focusEnabled, _('Highlight the Focused Application'), 'iconFocused'],
        ]) {
            const expander = createSwitchExpanderRow(settings, {title, getKey: () => key}, connectSettings);
            expander.add_row(createStyleSelectorRow(settings, connectSettings, element(elementId), {
                title: elementId === 'iconHover' ? _('Hover Highlight Style') : _('Focused Application Highlight Style'),
            }));
            styleGroup.add(expander);
        }

        const syncHoverSensitivity = () => {
            const sensitive = settings.get_boolean(
                CLASSIC_HIGHLIGHT_SETTINGS.hoverEnabled
            );
            borderRadiusRow.sensitive = !windows10Theme && (sensitive ||
                settings.get_boolean(CLASSIC_HIGHLIGHT_SETTINGS.focusEnabled));
        };
        connectSettings(
            settings,
            `changed::${CLASSIC_HIGHLIGHT_SETTINGS.hoverEnabled}`,
            syncHoverSensitivity
        );
        connectSettings(
            settings,
            `changed::${CLASSIC_HIGHLIGHT_SETTINGS.focusEnabled}`,
            syncHoverSensitivity
        );
        syncHoverSensitivity();
    }

    // The default panel styles its icons apart from the taskbar.
    _styleElement(elementId) {
        if (!this._settings.isDefaultPanelWindows)
            return elementId;
        return `defaultPanel${elementId[0].toUpperCase()}${elementId.slice(1)}`;
    }

    _resetElements() {
        return ['iconHighlight', 'iconHover', 'iconFocused'].map(id => this._styleElement(id));
    }

    _resetKeys() {
        return HIGHLIGHT_DIALOG_SETTING_KEYS.filter(key =>
            !this._settings.isDefaultPanelWindows ||
            !HIGHLIGHT_LENGTH_SETTING_KEYS.includes(key));
    }
}
);
