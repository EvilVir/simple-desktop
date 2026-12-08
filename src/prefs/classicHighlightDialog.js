// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import GObject from 'gi://GObject';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {
    CLASSIC_HIGHLIGHT_SETTINGS,
    HIGHLIGHT_APPEARANCE_SETTINGS,
    HIGHLIGHT_BLUR_SETTINGS,
    HIGHLIGHT_DIALOG_SETTING_KEYS,
    HIGHLIGHT_LENGTH_SETTING_KEYS,
    HIGHLIGHT_LENGTH_SETTINGS,
    HIGHLIGHT_SIZE_SETTINGS,
    TASKBAR_HIGHLIGHT_STYLE,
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
    addColorRow,
    createPreferencesDialogButton,
    PreferencesOptionsDialog,
    createSwitchExpanderRow,
    createSwitchRow,
} from './preferencesWidgets.js';
import {addGradientExpanderRow} from './panelPreferenceRows.js';
import {addSliderRow} from './sliderRow.js';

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

        const colorGroup = addGroup({
            title: _('Highlight Color'),
            description: _('Choose the color of the hover and focus highlights'),
        });
        const customColorExpander = createSwitchExpanderRow(settings, {
            title: _('Custom Highlight Color'),
            subtitle: _('Use a chosen color instead of the light or dark theme color, drawn like the popup background'),
            getKey: () => HIGHLIGHT_APPEARANCE_SETTINGS.customEnabled,
        }, connectSettings);
        colorGroup.add(customColorExpander);
        const colorRows = {add: row => customColorExpander.add_row(row)};
        addColorRow(colorRows, settings, {
            key: HIGHLIGHT_APPEARANCE_SETTINGS.color,
            title: _('Highlight Color'),
        }, connectSettings);
        addGradientExpanderRow(colorRows, settings, connectSettings, {
            enabledKey: HIGHLIGHT_APPEARANCE_SETTINGS.gradientEnabled,
            startKey: HIGHLIGHT_APPEARANCE_SETTINGS.color,
            colorKey: HIGHLIGHT_APPEARANCE_SETTINGS.gradientColor,
            directionKey: HIGHLIGHT_APPEARANCE_SETTINGS.gradientDirection,
            title: _('Use Gradient'),
            subtitle: _('Blend the highlight color with a second color'),
            colorTitle: _('Gradient Color'),
            directionTitle: _('Gradient Direction'),
        });
        addSliderRow(colorRows, settings, {
            key: HIGHLIGHT_APPEARANCE_SETTINGS.transparency,
            title: _('Highlight Transparency'),
            subtitle: _('Lowers the opacity of the chosen color by this amount, as in popups'),
            lower: 0,
            upper: 100,
            unit: '%',
        }, connectSettings);

        const borderExpander = createSwitchExpanderRow(settings, {
            title: _('Custom Highlight Border'),
            subtitle: _('Use a chosen border color for the highlight'),
            getKey: () => HIGHLIGHT_APPEARANCE_SETTINGS.borderCustomEnabled,
        }, connectSettings);
        colorGroup.add(borderExpander);
        const borderRows = {add: row => borderExpander.add_row(row)};
        addColorRow(borderRows, settings, {
            key: HIGHLIGHT_APPEARANCE_SETTINGS.borderColor,
            title: _('Border Color'),
        }, connectSettings);
        addSliderRow(borderRows, settings, {
            key: HIGHLIGHT_APPEARANCE_SETTINGS.borderTransparency,
            title: _('Border Transparency'),
            subtitle: _('0% is opaque and 100% is fully transparent'),
            lower: 0,
            upper: 100,
            unit: '%',
        }, connectSettings);

        const blurGroup = addGroup({
            title: _('Highlight Blur'),
            description: _('Blur the background behind the hover and focus highlights'),
        });
        const blurExpander = createSwitchExpanderRow(settings, {
            title: _('Blur Highlights'),
            subtitle: _('Frost the area behind each highlight. Best with a translucent highlight color.'),
            getKey: () => HIGHLIGHT_BLUR_SETTINGS.enabled,
        }, connectSettings);
        blurGroup.add(blurExpander);
        addSliderRow(
            {add: row => blurExpander.add_row(row)},
            settings,
            {
                key: HIGHLIGHT_BLUR_SETTINGS.radius,
                title: _('Highlight Blur Amount'),
                subtitle: _('Higher values blur more'),
                lower: 1,
                upper: 100,
            },
            connectSettings
        );

        const hoverGroup = addGroup({
            title: _('Hover Highlight'),
            description: _('Customize the hover and pressed highlight'),
        });

        const hoverExpander = createSwitchExpanderRow(settings, {
            title: _('Highlight Hovering Application Icons'),
            getKey: () => CLASSIC_HIGHLIGHT_SETTINGS.hoverEnabled,
        }, connectSettings);
        hoverGroup.add(hoverExpander);
        for (const [key, title] of [
            [CLASSIC_HIGHLIGHT_SETTINGS.hoverOpacity, _('Hover Highlight Strength')],
            [CLASSIC_HIGHLIGHT_SETTINGS.pressedOpacity, _('Pressed Highlight Strength')],
        ]) {
            addSliderRow(
                {add: row => hoverExpander.add_row(row)},
                settings,
                {
                    key,
                    unit: '%',
                    title,
                    subtitle: _('100% is the normal highlight'),
                    lower: 5,
                    upper: 400,
                    step: 5,
                },
                connectSettings
            );
        }
        const focusGroup = addGroup({
            title: _('Focused Application Highlight'),
            description: _('Customize the highlight for the focused application'),
        });

        const focusExpander = createSwitchExpanderRow(settings, {
            title: _('Highlight the Focused Application'),
            getKey: () => CLASSIC_HIGHLIGHT_SETTINGS.focusEnabled,
        }, connectSettings);
        focusGroup.add(focusExpander);
        const focusRows = {add: row => focusExpander.add_row(row)};
        const focusDominantSwitch = createSwitchRow(settings, {
            key: CLASSIC_HIGHLIGHT_SETTINGS.focusDominant,
            title: _('Use Icon Dominant Color'),
        });
        focusRows.add(focusDominantSwitch);
        const addFocusStrengthRow = (key, step, scale) => addSliderRow(focusRows, settings, {
            key,
            unit: '%',
            title: _('Focus Highlight Strength'),
            subtitle: _('100% is the normal highlight'),
            lower: step,
            upper: 400,
            step,
            scale,
        }, connectSettings);
        // The Classic key keeps the layer opacity it always stored, where the
        // default 25 is the normal highlight, so the row shows it times 4.
        const focusOpacityRow = addFocusStrengthRow(CLASSIC_HIGHLIGHT_SETTINGS.focusOpacity, 4, 4);
        const glassFocusOpacityRow = addFocusStrengthRow(CLASSIC_HIGHLIGHT_SETTINGS.glassFocusOpacity, 5, 1);
        const syncFocusRows = () => {
            const classic = settings.get_string('taskbar-highlight-style') === TASKBAR_HIGHLIGHT_STYLE.CLASSIC;
            focusOpacityRow.visible = classic;
            glassFocusOpacityRow.visible = !classic;
        };
        connectSettings(settings, 'changed::taskbar-highlight-style', syncFocusRows);
        syncFocusRows();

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

    _resetKeys() {
        return HIGHLIGHT_DIALOG_SETTING_KEYS.filter(key =>
            !this._settings.isDefaultPanelWindows ||
            !HIGHLIGHT_LENGTH_SETTING_KEYS.includes(key));
    }
}
);
