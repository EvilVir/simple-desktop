// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import GObject from 'gi://GObject';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {PREVIEW_HIGHLIGHT_SETTING_KEYS} from '../shared/classicHighlightSettings.js';
import {
    POPUP_STYLE_SCOPES,
    popupStyleOverrideKeys,
} from '../shared/popupStyleSettings.js';
import {SURFACE_KEYS} from '../shared/surfaceStyle.js';
import {addGradientExpanderRow} from './panelPreferenceRows.js';
import {addPopupStyleOverrideRows} from './popupAppearanceGroup.js';
import {
    addColorRow,
    addComboRow,
    createPreferencesDialogButton,
    createSwitchExpanderRow,
    PreferencesOptionsDialog,
    createSwitchRow,
} from './preferencesWidgets.js';
import {addSliderRow} from './sliderRow.js';
import {addHighlightStyleCopyButton, PREVIEW_HIGHLIGHT} from './styleCopyMenu.js';

const PREVIEW_HIGHLIGHT_KEYS = SURFACE_KEYS.previewHighlight;

const PREVIEW_HIGHLIGHT_BLUR_KEYS = Object.freeze({
    enabled: 'window-preview-highlight-blur-enabled',
    radius: 'window-preview-highlight-blur-radius',
});
const WINDOW_PREVIEW_SETTINGS = [
    'show-window-previews-timeout',
    'leave-timeout',
    'peek-mode',
    'enter-peek-mode-timeout',
    'peek-mode-opacity',
    'preview-middle-click-close',
    'window-preview-media-controls-enabled',
    'window-preview-enhanced-style',
    'window-preview-offset-enabled',
    'window-preview-offset',
    'window-preview-animation',
    'window-preview-animation-duration',
    ...popupStyleOverrideKeys(POPUP_STYLE_SCOPES.preview),
    ...PREVIEW_HIGHLIGHT_SETTING_KEYS,
    ...Object.values(PREVIEW_HIGHLIGHT_BLUR_KEYS),
];

export function createWindowPreviewOptionsButton(settings) {
    return createPreferencesDialogButton(
        settings,
        _('Window Preview Options'),
        WindowPreviewOptionsDialog
    );
}

export const WindowPreviewOptionsDialog = GObject.registerClass(
class WindowPreviewOptionsDialog extends PreferencesOptionsDialog {
    constructor({settings, parent}) {
        super({
            settings,
            parent,
            title: _('Window Preview Options'),
            width: 640,
            height: 500,
        });

        const {addGroup, connectSettings} = this._dialogContent;

        const timingGroup = addGroup({
            title: _('Preview Timing'),
            description: _('Control when previews open and close'),
        });
        addSliderRow(
            timingGroup,
            settings,
            {
                key: 'show-window-previews-timeout',
                unit: 'ms',
                title: _('Time Before Showing'),
                subtitle: _('Delay in milliseconds before opening a preview'),
                lower: 0,
                upper: 2000,
                step: 25,
            },
            connectSettings
        );
        addSliderRow(
            timingGroup,
            settings,
            {
                key: 'leave-timeout',
                unit: 'ms',
                title: _('Time Before Hiding'),
                subtitle: _('Delay in milliseconds before closing a preview'),
                lower: 0,
                upper: 2000,
                step: 25,
            },
            connectSettings
        );

        const previewBoxGroup = addGroup({
            title: _('Preview Box'),
        });
        previewBoxGroup.add(createSwitchRow(settings, {
            key: 'window-preview-enhanced-style',
            title: _('Enhanced'),
            subtitle: _('Use a more spacious style for the preview box'),
        }));
        const offsetExpander = createSwitchExpanderRow(settings, {
            title: _('Custom Preview Distance'),
            subtitle: _('Measure the distance of the preview from the icon'),
            getKey: () => 'window-preview-offset-enabled',
        }, connectSettings);
        previewBoxGroup.add(offsetExpander);
        addSliderRow(
            {add: row => offsetExpander.add_row(row)},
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
        previewBoxGroup.add(createSwitchRow(settings, {
            key: 'preview-middle-click-close',
            title: _('Middle-Click Closes the Window'),
            subtitle: _('Close a window by middle-clicking its preview'),
        }));
        previewBoxGroup.add(createSwitchRow(settings, {
            key: 'window-preview-media-controls-enabled',
            title: _('Media Controls'),
            subtitle: _('Show playback controls and volume under previews of apps that play media.'),
        }));

        const animationGroup = addGroup({
            title: _('Preview Animation'),
        });
        addComboRow(animationGroup, settings, {
            key: 'window-preview-animation',
            title: _('Open and Close Animation'),
            subtitle: _('Animation used when the window preview opens and closes'),
            choices: [
                {value: 'default', label: _('Default')},
                {value: 'none', label: _('None')},
                {value: 'fade', label: _('Fade')},
                {value: 'zoom', label: _('Zoom')},
                {value: 'slide', label: _('Slide')},
                {value: 'pop', label: _('Pop')},
            ],
        }, connectSettings);
        const animationDurationRow = addSliderRow(animationGroup, settings, {
            key: 'window-preview-animation-duration',
            title: _('Animation Duration'),
            subtitle: _('How long the window preview takes to open and close'),
            lower: 0,
            upper: 1000,
            step: 10,
            unit: 'ms',
        }, connectSettings);
        // Default keeps GNOME's own animation, which has a duration of its own.
        const syncAnimationDuration = () => {
            animationDurationRow.sensitive = !['default', 'none'].includes(
                settings.get_string('window-preview-animation'));
        };
        connectSettings(settings, 'changed::window-preview-animation', syncAnimationDuration);
        syncAnimationDuration();

        const appearanceGroup = addGroup({
            title: _('Preview Appearance'),
        });
        addPopupStyleOverrideRows(appearanceGroup, settings, connectSettings,
            POPUP_STYLE_SCOPES.preview, {
                override: _('Give the window preview its own background, border and blur'),
                transparency: _('How see-through the window preview is'),
                borderTransparency: _('How see-through the window preview border is'),
                blur: _('Blur the content behind the window preview'),
                blurMode: _('Choose what is blurred behind the window preview'),
            });

        const highlightGroup = addGroup({
            title: _('Preview Highlight'),
            description: _('By default the preview highlight uses the custom application icon highlight color'),
        });
        const customHighlightExpander = createSwitchExpanderRow(settings, {
            title: _('Custom Highlight'),
            subtitle: _('Use a chosen color for hovered and focused window previews'),
            getKey: () => PREVIEW_HIGHLIGHT_KEYS.customEnabled,
        }, connectSettings);
        highlightGroup.add(customHighlightExpander);
        addHighlightStyleCopyButton(customHighlightExpander, settings, PREVIEW_HIGHLIGHT);
        const highlightRows = {add: row => customHighlightExpander.add_row(row)};
        addColorRow(highlightRows, settings, {
            key: PREVIEW_HIGHLIGHT_KEYS.color,
            title: _('Highlight Color'),
        }, connectSettings);
        addGradientExpanderRow(highlightRows, settings, connectSettings, {
            enabledKey: PREVIEW_HIGHLIGHT_KEYS.gradientEnabled,
            startKey: PREVIEW_HIGHLIGHT_KEYS.color,
            colorKey: PREVIEW_HIGHLIGHT_KEYS.gradientColor,
            directionKey: PREVIEW_HIGHLIGHT_KEYS.direction,
            title: _('Use Gradient'),
            subtitle: _('Blend the highlight color with a second color'),
            colorTitle: _('Gradient Color'),
            directionTitle: _('Gradient Direction'),
        });
        addSliderRow(highlightRows, settings, {
            key: PREVIEW_HIGHLIGHT_KEYS.transparency,
            title: _('Highlight Transparency'),
            subtitle: _('Lowers the opacity of the chosen color by this amount, as in popups'),
            lower: 0,
            upper: 100,
            unit: '%',
        }, connectSettings);
        const borderExpander = createSwitchExpanderRow(settings, {
            title: _('Custom Highlight Border'),
            subtitle: _('Use a chosen border color for the highlight'),
            getKey: () => PREVIEW_HIGHLIGHT_KEYS.borderCustomEnabled,
        }, connectSettings);
        highlightRows.add(borderExpander);
        const borderRows = {add: row => borderExpander.add_row(row)};
        addColorRow(borderRows, settings, {
            key: PREVIEW_HIGHLIGHT_KEYS.borderColor,
            title: _('Border Color'),
        }, connectSettings);
        addSliderRow(borderRows, settings, {
            key: PREVIEW_HIGHLIGHT_KEYS.borderTransparency,
            title: _('Border Transparency'),
            subtitle: _('0% is opaque and 100% is fully transparent'),
            lower: 0,
            upper: 100,
            unit: '%',
        }, connectSettings);
        const blurExpander = createSwitchExpanderRow(settings, {
            title: _('Blur Highlights'),
            subtitle: _('Frost the area behind each highlight. Best with a translucent highlight color.'),
            getKey: () => PREVIEW_HIGHLIGHT_BLUR_KEYS.enabled,
        }, connectSettings);
        highlightRows.add(blurExpander);
        addSliderRow({add: row => blurExpander.add_row(row)}, settings, {
            key: PREVIEW_HIGHLIGHT_BLUR_KEYS.radius,
            title: _('Blur Amount'),
            subtitle: _('Blur strength in pixels'),
            lower: 1,
            upper: 100,
        }, connectSettings);

        const peekGroup = addGroup({
            title: _('Window Peeking'),
            description: _('Show a window above other windows while hovering its preview'),
        });
        peekGroup.add(createSwitchRow(settings, {
            key: 'peek-mode',
            title: _('Enable Window Peeking'),
            subtitle: _('Bring the hovered window to the front temporarily'),
        }));
        addSliderRow(
            peekGroup,
            settings,
            {
                key: 'enter-peek-mode-timeout',
                unit: 'ms',
                title: _('Time Before Peeking'),
                subtitle: _('Delay in milliseconds before peeking'),
                lower: 50,
                upper: 2000,
                step: 25,
            },
            connectSettings
        );
        addSliderRow(
            peekGroup,
            settings,
            {
                key: 'peek-mode-opacity',
                format: value => `${Math.round(value / 255 * 100)}%`,
                title: _('Other Window Transparency'),
                subtitle: _('How see-through other windows are while peeking'),
                lower: 0,
                upper: 255,
                invertFrom: 255,
                step: 10,
            },
            connectSettings
        );

    }

    _resetKeys() {
        return WINDOW_PREVIEW_SETTINGS;
    }
}
);
