// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import GObject from 'gi://GObject';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {popupPlaceId} from '../shared/stylePlaces.js';
import {
    addComboRow,
    createPreferencesDialogButton,
    createSwitchExpanderRow,
    PreferencesOptionsDialog,
    createSwitchRow,
} from './preferencesWidgets.js';
import {addSliderRow} from './sliderRow.js';
import {addStyleSelectorRow} from './styleSelectorRow.js';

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
    'window-preview-padding',
    'window-preview-spacing',
    'window-preview-animation',
    'window-preview-animation-duration',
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
        addSliderRow(previewBoxGroup, settings, {
            key: 'window-preview-padding',
            title: _('Padding'),
            subtitle: _('Space between the edge of the box and the previews'),
            lower: -1,
            upper: 40,
            unit: 'px',
            format: value => value < 0 ? _('Default') : `${value} px`,
        }, connectSettings);
        addSliderRow(previewBoxGroup, settings, {
            key: 'window-preview-spacing',
            title: _('Spacing'),
            subtitle: _('Space between the previews'),
            lower: -1,
            upper: 40,
            unit: 'px',
            format: value => value < 0 ? _('Default') : `${value} px`,
        }, connectSettings);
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
        addStyleSelectorRow(appearanceGroup, settings, connectSettings, popupPlaceId('preview'));

        const highlightGroup = addGroup({
            title: _('Preview Highlight'),
            description: _('By default the preview highlight uses the custom application icon highlight color'),
        });
        addStyleSelectorRow(highlightGroup, settings, connectSettings, 'previewHighlight');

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

    _resetPlaces() {
        return [popupPlaceId('preview'), 'previewHighlight'];
    }
}
);
