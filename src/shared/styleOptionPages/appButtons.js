// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The option pages of the parts of the "Taskbar app, folder and Start menu
// buttons" group (see styleOptions.js for the shape of a page).

import {CHOSEN_SIZE_KEYS} from '../chosenSizes.js';
import {FOLDER_ICON_POSITION_LIMIT, FOLDER_ICON_STYLE_CHOICES, isSingleIconStyle} from '../folderIconStyles.js';
import {MAX_HIGHLIGHT_LENGTH, MAX_HIGHLIGHT_SIZE, MAX_ICON_SIZE, MIN_HIGHLIGHT_SIZE, MIN_ICON_SIZE} from '../panelSizing.js';
import {panelApplicationsEnabled} from '../panelApplicationVisibility.js';
import {dynamicTaskbarEnabled} from '../panelModeSettings.js';
import {appFolderStyleOverlaps} from '../pinnedItemFormat.js';
import {runningIndicatorFillsLength, runningIndicatorReserveIsPossible} from '../runningIndicatorSettings.js';
import {isBundledStartIcon} from '../startIcons.js';
import {attentionPage} from './attention.js';
import {colorTransparencyOption, sliderOption} from './sliderOption.js';
import {iconSizeRange, minimumIconSizeRange, minimumIconSizeShown} from './sizeRules.js';

const N_ = text => text;

const TRACK_BORDER_TRANSPARENCY = colorTransparencyOption({key: 'progress-bar-track-border-transparency',
    title: N_('Track border transparency'), whole: true});
const FILL_TRANSPARENCY = colorTransparencyOption({key: 'progress-bar-fill-color-transparency',
    title: N_('Color transparency')});
const FILL_BORDER_TRANSPARENCY = colorTransparencyOption({key: 'progress-bar-fill-border-transparency',
    title: N_('Fill border transparency'), whole: true});

// The icons of the Start button a style can pick: the bundled ones. A
// custom image file stays a stored setting.
function validStartIcon(value) {
    return value === '' || value === 'theme:app-grid' ||
        (typeof value === 'string' && isBundledStartIcon(value));
}

// A dynamic taskbar always centers its icons (panelModeSettings.js:
// panelApplicationAlignment), and a Dock has room to align them only while
// it spans the screen; the GNOME panel over a Dock aligns the running
// windows it shows.
function iconAlignmentShown(value) {
    const settings = {get_boolean: value, get_string: value};
    const dock = value('dock-mode');
    return dock && value('dock-panel-mode') ||
        !dynamicTaskbarEnabled(settings) && (!dock || panelApplicationsEnabled(settings));
}

export const PAGES = {
    'appButtons-buttons': [
        {id: 'icons', title: N_('Icons'), groups: [
            {title: N_('Icons'), options: [
                {key: 'icon-size', title: N_('Icon Size'), kind: 'int', lower: MIN_ICON_SIZE,
                    upper: MAX_ICON_SIZE, unit: 'px', range: iconSizeRange, chosenKey: CHOSEN_SIZE_KEYS['icon-size']},
                {key: 'normalize-icon-sizes', title: N_('Normalize icon sizes'), kind: 'bool',
                    subtitle: N_('Draw icons with transparent margins larger, so each fills the icon size')},
                {key: 'app-alignment', title: N_('Icon Alignment'), kind: 'choice',
                    choices: [['left', N_('Left')], ['center', N_('Center')]],
                    visible: iconAlignmentShown,
                    visibleKeys: ['taskbar-dynamic', 'dock-mode', 'dock-panel-mode', 'default-gnome-panel',
                        'default-panel-show-running-windows', 'windows-xp-theme-enabled', 'panel-position']},
                {key: 'dock-min-icon-size', title: N_('Minimum Icon Size'),
                    subtitle: N_('Smallest application icon size used when space is limited'),
                    kind: 'int', lower: MIN_ICON_SIZE, upper: MAX_ICON_SIZE, unit: 'px',
                    range: minimumIconSizeRange, clamp: true, visible: minimumIconSizeShown},
            ]},
        ]},
        {id: 'spacing', title: N_('Spacing'), bars: true, groups: [
            {title: N_('Spacing'), options: [
                {key: 'icon-spacing', title: N_('Icon Spacing'), kind: 'int', lower: 0, upper: 32, unit: 'px'},
                // The gap counts on the dynamic taskbar and on the dock that
                // does not span the screen.
                {key: 'taskbar-highlight-edge-gap', title: N_('Highlight Edge Gap'), kind: 'int', lower: 0,
                    upper: 32, unit: 'px',
                    visible: value => value('taskbar-dynamic') && !value('default-gnome-panel'),
                    dock: {key: 'dock-highlight-edge-gap', visible: value => !value('dock-panel-mode')}},
            ]},
        ]},
        {id: 'highlight', title: N_('Highlight'), groups: [
            // The size of the highlight of the application buttons, the
            // same in each state.
            {title: N_('Highlight size'), options: [
                {key: 'taskbar-highlight-size-follow-icon', title: N_('Fit Highlight to Icon'), kind: 'bool'},
                {key: 'taskbar-highlight-size', enabledKey: 'taskbar-highlight-size-enabled',
                    title: N_('Custom Highlight Thickness'), kind: 'switch-int', lower: MIN_HIGHLIGHT_SIZE, upper: MAX_HIGHLIGHT_SIZE, unit: 'px'},
                {key: 'taskbar-highlight-length', enabledKey: 'taskbar-highlight-length-enabled',
                    title: N_('Custom Highlight Length'), kind: 'switch-int', lower: MIN_HIGHLIGHT_SIZE, upper: MAX_HIGHLIGHT_LENGTH, unit: 'px'},
            ]},
        ]},
        // Whether the hover and focused app states show at all.
        {id: 'hover-highlight', title: N_('Highlight'), state: 'hover', groups: [
            {title: N_('Highlight'), options: [
                {key: 'classic-highlight-appicon-hover', title: N_('Highlight Hovered Apps'),
                    subtitle: N_('Highlight application icons under the pointer'), kind: 'bool'},
            ]},
        ]},
        {id: 'focus-highlight', title: N_('Highlight'), state: 'active', groups: [
            {title: N_('Highlight'), options: [
                {key: 'classic-focus-highlight', title: N_('Highlight the Focused App'),
                    subtitle: N_('Keep a highlight behind the application that owns the focused window'),
                    kind: 'bool'},
            ]},
        ]},
        {id: 'labels', title: N_('Labels'), groups: [
            {title: N_('Labels'), options: [
                sliderOption({key: 'group-apps-label-max-width', title: N_('Maximum Label Width'),
                    subtitle: N_('Maximum application title width in pixels'),
                    lower: 30, upper: 2000, curve: 2, step: 10}),
                {key: 'group-apps-use-fixed-width', title: N_('Use Fixed Label Width'),
                    subtitle: N_('Use the maximum label width for every application'), kind: 'bool'},
            ]},
        ]},
        {id: 'start', title: N_('Start button'), groups: [
            {title: N_('Start Button Appearance'), options: [
                {key: 'start-button-custom-icon', title: N_('Icon'), kind: 'start-icon', valid: validStartIcon},
                {key: 'show-start-button-separator', title: N_('Show Separator'),
                    subtitle: N_('Show a line between the Start button and applications'), kind: 'bool'},
            ]},
        ]},
        attentionPage('attention'),
    ],
    'appButtons-folderIcons': [
        {id: 'arrangement', title: N_('Arrangement'), groups: [
            {title: N_('Arrangement'), options: [
                {key: 'app-folder-icon-style', title: N_('Arrangement'), kind: 'choice',
                    choices: FOLDER_ICON_STYLE_CHOICES},
                // Zero picks no app: the row steps over it (prefs/folderIconPositionRow.js).
                {key: 'app-folder-icon-position', title: N_('Icon position'),
                    subtitle: N_('Which app the icon shows: 1 is the first, 2 the second, -1 the last'),
                    kind: 'folder-icon-position',
                    valid: value => Number.isInteger(value) && Math.abs(value) <= FOLDER_ICON_POSITION_LIMIT,
                    visible: value => isSingleIconStyle(value('app-folder-icon-style'))},
                {key: 'app-folder-icon-custom-icon', title: N_('Custom icon'), kind: 'folder-icon-image',
                    visible: value => value('app-folder-icon-style') === 'custom',
                    valid: value => typeof value === 'string' && (value === '' || value.startsWith('/'))},
                {key: 'app-folder-icon-hover-motion', title: N_('Hover motion'), kind: 'choice', choices: [
                    ['none', N_('None')],
                    ['spread', N_('Spread')],
                    ['spin', N_('Spin')],
                    ['lift', N_('Lift')],
                    ['shuffle', N_('Shuffle')],
                    ['fan-out', N_('Fan out')],
                    ['pulse', N_('Pulse')],
                ]},
            ]},
        ]},
        {id: 'folderIcons', title: N_('Folder icons'), groups: [
            {title: N_('Folder icons'), options: [
                {key: 'app-folder-icon-padding', title: N_('Padding'),
                    subtitle: N_('Space between the folder icon edge and the applications'),
                    kind: 'int', lower: 0, upper: 60, unit: '%'},
                {key: 'app-folder-icon-cutout', title: N_('Outline Overlapping Icons'),
                    subtitle: N_('Cut a transparent outline around front icons so the panel shows through'),
                    kind: 'switch', children: [
                        sliderOption({key: 'app-folder-icon-cutout-width', title: N_('Outline Width'),
                            subtitle: N_('Thickness of the transparent outline in pixels'),
                            lower: 0.25, upper: 24, step: 0.25, digits: 2}),
                    ]},
                {key: 'app-folder-icon-inactive-style', title: N_('Mark Inactive Apps'),
                    subtitle: N_('How applications that are not running look while another one in the folder is running'),
                    kind: 'choice', choices: [
                        ['none', N_('None')],
                        ['grayscale', N_('Grayscale')],
                        ['hide', N_('Hide')],
                        ['transparency', N_('Transparency')],
                    ]},
                // Used by the Transparency mark; the key stores the opacity.
                sliderOption({key: 'app-folder-icon-inactive-opacity', title: N_('Inactive App Transparency'),
                    subtitle: N_('How see-through applications that are not running are'),
                    lower: 10, upper: 90, invertFrom: 100, unit: '%',
                    visible: value => value('app-folder-icon-inactive-style') === 'transparency'}),
                {key: 'app-folder-icon-reorder', title: N_('Reorder by Activity'),
                    subtitle: N_('Put the most recently used running app in front'), kind: 'bool',
                    visible: value => appFolderStyleOverlaps(value('app-folder-icon-style'))},
                {key: 'app-folder-keep-icon-highlight', title: N_('Keep Folder Highlighted'),
                    subtitle: N_('Keep the folder icon highlighted while its popup is open'), kind: 'bool'},
            ]},
        ]},
    ],
    'appButtons-indicators': [
        {id: 'shape', title: N_('Shape and position'), state: 'running', groups: [
            {title: N_('Shape and position'), options: [
                {key: 'running-indicator-style', title: N_('Style'), kind: 'choice', choices: [
                    ['rounded', N_('Rounded')],
                    ['dots', N_('Dots')],
                    ['squares', N_('Squares')],
                    ['dashes', N_('Dashes')],
                    ['segmented', N_('Segmented')],
                    ['solid', N_('Solid')],
                    ['ciliora', N_('Ciliora')],
                    ['metro', N_('Metro')],
                ]},
                {key: 'running-indicator-position', title: N_('Position'), kind: 'choice', choices: [
                    ['top', N_('Top')],
                    ['bottom', N_('Bottom')],
                    ['left', N_('Left')],
                    ['right', N_('Right')],
                ]},
                {key: 'running-indicator-size', title: N_('Size'), kind: 'int', lower: 1, upper: 10, unit: 'px'},
                {key: 'running-indicator-offset', title: N_('Indicator Offset'), kind: 'int', lower: -60, upper: 60,
                    unit: 'px'},
            ]},
            {title: N_('Length and space'), options: [
                {key: 'running-indicator-full-length', title: N_('Stretch Indicators'),
                    subtitle: N_('Run indicators the full length of the application icon'), kind: 'bool',
                    visible: value => !value('windows-10-theme-enabled') &&
                        runningIndicatorFillsLength(value('running-indicator-style'))},
                {key: 'running-indicator-reserve-enabled', title: N_('Reserve Space'),
                    subtitle: N_('Add space beside indicators for Glass and Classic effects'), kind: 'switch',
                    // Only beside indicators that run along the bar.
                    visible: value => runningIndicatorReserveIsPossible(
                        value('dock-mode') ? value('dock-position') : value('panel-position'),
                        value('running-indicator-position')),
                    children: [
                        {key: 'running-indicator-reserve-symmetrical', title: N_('Symmetrical'),
                            subtitle: N_('Add the same reserve to the opposite side'), kind: 'bool'},
                        {key: 'running-indicator-reserve-size', title: N_('Reserve Size'),
                            subtitle: N_('Reserve in pixels'), kind: 'int', lower: 1, upper: 40, unit: 'px'},
                    ]},
            ]},
        ]},
    ],
    'appButtons-badges': [
        {id: 'badges', title: N_('Badges'), groups: [
            {title: N_('Badges'), options: [
                {key: 'show-notification-badges', title: N_('Show Notification Badges'),
                    subtitle: N_('Display unread counts on application icons'), kind: 'switch', children: [
                        sliderOption({key: 'notification-badge-size', title: N_('Badge Size'),
                            subtitle: N_('Percentage of the automatic badge size'),
                            lower: 50, upper: 400, step: 5, unit: '%'}),
                        {key: 'notification-badge-position', title: N_('Badge Position'), kind: 'choice',
                            choices: [
                                ['top-right', N_('Top Right')],
                                ['top-left', N_('Top Left')],
                                ['bottom-right', N_('Bottom Right')],
                                ['bottom-left', N_('Bottom Left')],
                            ]},
                        sliderOption({key: 'notification-badge-offset-x', title: N_('X offset'),
                            lower: -64, upper: 64}),
                        sliderOption({key: 'notification-badge-offset-y', title: N_('Y offset'),
                            lower: -64, upper: 64}),
                        // 49 is the size on the taskbar.
                        {key: 'notification-badge-folder-size', title: N_('Size in the folder popup'),
                            subtitle: N_('Off uses the badge size of the taskbar'),
                            kind: 'auto-int', auto: 49, lower: 50, upper: 400, step: 5, unit: '%',
                            initialKey: 'notification-badge-size'},
                    ]},
            ]},
        ]},
    ],
    'appButtons-progress': [
        // Each page of the part is a section, so the four look alike.
        {id: 'bars', title: N_('Progress bars'), alwaysExpander: true, groups: [
            {title: N_('Progress bars'), options: [
                {key: 'show-progress-bars', title: N_('Show Progress Bars'),
                    subtitle: N_('Display file transfer and install progress on application icons'),
                    kind: 'switch', children: [
                        // The leftmost position of the slider is the
                        // automatic height (progress-bar-thickness).
                        sliderOption({key: 'progress-bar-thickness', followKey: 'progress-bar-automatic-thickness',
                            kind: 'progress-thickness', title: N_('Height on the taskbar'),
                            subtitle: N_('Automatic scales the height with the icon size'),
                            lower: 1, upper: 16}),
                        // 0 is the height of the taskbar.
                        {key: 'progress-bar-folder-thickness', title: N_('Height in the folder popup'),
                            subtitle: N_('Default uses the height of the taskbar'),
                            kind: 'auto-int', auto: 0, lower: 1, upper: 16, unit: 'px'},
                        // 0 is the automatic length, a fifth of the icon
                        // short of each side.
                        {key: 'progress-bar-length', title: N_('Length'),
                            subtitle: N_('Percentage of the icon width'),
                            kind: 'auto-int', auto: 0, lower: 10, upper: 100, step: 5, unit: '%'},
                        sliderOption({key: 'progress-bar-offset-y', title: N_('Vertical position'),
                            subtitle: N_('Negative values move the bar up'), lower: -32, upper: 32}),
                    ]},
            ]},
        ]},
        {id: 'track', title: N_('Track'), alwaysExpander: true, groups: [
            {title: N_('Track'), options: [
                {key: 'progress-bar-track-color', title: N_('Track color'), kind: 'color'},
            ]},
        ]},
        {id: 'border', title: N_('Border'), groups: [
            {title: N_('Border'), options: [
                {key: 'progress-bar-track-border-color', title: N_('Track border color'), kind: 'color',
                    transparency: TRACK_BORDER_TRANSPARENCY},
                sliderOption({key: 'progress-bar-track-border-width', title: N_('Track border width'),
                    lower: 0, upper: 16}),
                TRACK_BORDER_TRANSPARENCY,
                {key: 'progress-bar-corner-radius', title: N_('Corner radius'), kind: 'auto-int', auto: -1, lower: 0,
                    upper: 40, unit: 'px'},
            ]},
        ]},
        // Icon Dominant fills with the color of each icon, Running indicators
        // with the color of its running indicators (iconKey, followKey).
        // The gradient runs along the fill, from the fill color at its start.
        {id: 'fill', title: N_('Fill'), groups: [
            {title: N_('Fill'), options: [
                {key: 'progress-bar-color', followKey: 'progress-bar-follow-indicator-colors',
                    iconKey: 'progress-bar-fill-icon-color', title: N_('Fill color'), kind: 'source-color',
                    first: '#3584e4', transparency: FILL_TRANSPARENCY,
                    // An indicator without a Background keeps the colour of
                    // the theme, which the fill does not take
                    // (taskbarAppearanceController.js:indicatorColor).
                    subtitle: value => value('progress-bar-follow-indicator-colors') &&
                        !value('progress-bar-fill-icon-color')
                        ? N_('Background of the Indicators, or blue while it is off') : '',
                    relatedKeys: [{key: 'progress-bar-fill-icon-color', valid: value => typeof value === 'boolean'}]},
                FILL_TRANSPARENCY,
                {key: 'progress-bar-gradient-enabled', title: N_('Gradient'), kind: 'switch', children: [
                    {key: 'progress-bar-gradient-color', title: N_('Second color'), kind: 'plain-color'},
                    sliderOption({key: 'progress-bar-gradient-midpoint', title: N_('Mid point'),
                        lower: 1, upper: 99, unit: '%'}),
                ]},
                {key: 'progress-bar-fill-border-color', title: N_('Fill border color'), kind: 'color',
                    // Without a color the fill has no border.
                    transparency: FILL_BORDER_TRANSPARENCY, automaticHidden: true},
                sliderOption({key: 'progress-bar-fill-border-width', title: N_('Fill border width'),
                    lower: 0, upper: 16}),
                FILL_BORDER_TRANSPARENCY,
            ]},
        ]},
    ],
};
