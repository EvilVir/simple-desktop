// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The option pages of the parts of the "Taskbar app, folder and Start menu
// buttons" group (see styleOptions.js for the shape of a page).

import {MAX_ICON_SIZE, MIN_ICON_SIZE} from '../panelSizing.js';
import {appFolderStyleOverlaps} from '../pinnedItemFormat.js';
import {runningIndicatorFillsLength, runningIndicatorReserveIsPossible} from '../runningIndicatorSettings.js';
import {isBundledStartIcon} from '../startIcons.js';
import {sliderOption} from './sliderOption.js';
import {fitIconSize, iconSizeRange, minimumIconSizeRange, minimumIconSizeShown} from './sizeRules.js';

const N_ = text => text;

// The icons of the Start button a style can pick: the bundled ones. A
// custom image file stays a stored setting.
function validStartIcon(value) {
    return value === '' || value === 'theme:app-grid' ||
        (typeof value === 'string' && isBundledStartIcon(value));
}

export const FOLDER_ICON_STYLE_CHOICES = Object.freeze([
    ['grid', N_('Grid')],
    ['stack', N_('Stack')],
    ['fan', N_('Fan')],
    ['fan-pair', N_('Fan (Two Icons)')],
    ['duo', N_('Duo')],
    ['center', N_('Center Stack')],
    ['lead', N_('First Icon with Counter')],
    ['first', N_('First Icon')],
    ['custom', N_('Custom Icon')],
    ['row', N_('Row')],
    ['column', N_('Column')],
    ['triangle', N_('Triangle')],
    ['inverted-triangle', N_('Inverted Triangle')],
    ['main-strip', N_('Main and Strip')],
    ['main-column', N_('Main and Column')],
    ['corner-peek', N_('Corner Peek')],
    ['diamond', N_('Diamond')],
    ['five', N_('Five')],
    ['carousel', N_('Carousel')],
    ['smile', N_('Smile')],
    ['crown', N_('Crown')],
    ['pair-row', N_('Pair Row')],
    ['pair-column', N_('Pair Column')],
    ['split', N_('Split')],
    ['mosaic', N_('Mosaic')],
]);

export const PAGES = {
    'appButtons-buttons': [
        {id: 'icons', title: N_('Icons'), groups: [
            {title: N_('Icons'), options: [
                {key: 'icon-size', title: N_('Icon Size'), kind: 'int', lower: MIN_ICON_SIZE,
                    upper: MAX_ICON_SIZE, unit: 'px', range: iconSizeRange, fit: fitIconSize},
                {key: 'app-alignment', title: N_('Icon Alignment'), kind: 'choice',
                    choices: [['left', N_('Left')], ['center', N_('Center')]]},
                {key: 'dock-min-icon-size', title: N_('Minimum Icon Size'),
                    subtitle: N_('Smallest application icon size used when space is limited'),
                    kind: 'int', lower: MIN_ICON_SIZE, upper: MAX_ICON_SIZE, unit: 'px',
                    range: minimumIconSizeRange, clamp: true, visible: minimumIconSizeShown},
            ]},
        ]},
        {id: 'spacing', title: N_('Spacing'), bars: true, groups: [
            {title: N_('Spacing'), options: [
                {key: 'icon-spacing', title: N_('Icon Spacing'), kind: 'int', lower: 0, upper: 16, unit: 'px'},
                // The gap counts on the dynamic taskbar and on the dock that
                // does not span the screen.
                {key: 'taskbar-highlight-edge-gap', title: N_('Highlight Edge Gap'), kind: 'int', lower: 0,
                    upper: 16, unit: 'px',
                    visible: value => value('taskbar-dynamic') && !value('default-gnome-panel'),
                    dock: {key: 'dock-highlight-edge-gap', visible: value => !value('dock-panel-mode')}},
            ]},
        ]},
        {id: 'highlight', title: N_('Highlight'), groups: [
            {title: N_('Highlight'), options: [
                {key: 'taskbar-highlight-style', title: N_('Hover and Focus Effect'), kind: 'choice',
                    choices: [['glass', N_('Glass')], ['classic', N_('Classic')]]},
                {key: 'panel-buttons-follow-app-highlight', title: N_('Match Application Highlight'),
                    subtitle: N_('Give the clock, Quick Settings and extension indicators the hover highlight style, size and corner radius of application icons'),
                    kind: 'bool'},
            ]},
            // How strongly a highlight without a color of the style shows.
            {title: N_('Classic'), visible: value => value('taskbar-highlight-style') === 'classic', options: [
                sliderOption({key: 'classic-highlight-appicon-hover-opacity', title: N_('Hover Highlight Strength'),
                    subtitle: N_('100% is the normal highlight'), lower: 5, upper: 400, step: 5, unit: '%'}),
                sliderOption({key: 'classic-highlight-appicon-pressed-opacity', title: N_('Pressed Highlight Strength'),
                    subtitle: N_('100% is the normal highlight'), lower: 5, upper: 400, step: 5, unit: '%'}),
                sliderOption({key: 'classic-focus-highlight-opacity', title: N_('Focus Highlight Strength'),
                    subtitle: N_('100% is the normal highlight'), lower: 4, upper: 400, step: 4, scale: 4, unit: '%'}),
            ]},
            {title: N_('Glass'), visible: value => value('taskbar-highlight-style') === 'glass', options: [
                sliderOption({key: 'glass-focus-highlight-opacity', title: N_('Focus Highlight Strength'),
                    subtitle: N_('100% is the normal highlight'), lower: 5, upper: 400, step: 5, unit: '%'}),
            ]},
            // The size of the highlight of the application buttons, the
            // same in each state.
            {title: N_('Highlight size'), options: [
                {key: 'taskbar-highlight-size-follow-icon', title: N_('Fit Highlight to Icon'), kind: 'bool'},
                {key: 'taskbar-highlight-size', enabledKey: 'taskbar-highlight-size-enabled',
                    title: N_('Custom Highlight Thickness'), kind: 'switch-int', lower: 8, upper: 176, unit: 'px'},
                {key: 'taskbar-highlight-length', enabledKey: 'taskbar-highlight-length-enabled',
                    title: N_('Custom Highlight Length'), kind: 'switch-int', lower: 8, upper: 256, unit: 'px'},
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
                    lower: 30, upper: 1000, curve: 2, step: 10}),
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
    ],
    'appButtons-folderIcons': [
        {id: 'arrangement', title: N_('Arrangement'), groups: [
            {title: N_('Arrangement'), options: [
                {key: 'app-folder-icon-style', title: N_('Arrangement'), kind: 'choice',
                    choices: FOLDER_ICON_STYLE_CHOICES},
                {key: 'app-folder-icon-depth', title: N_('Depth'), kind: 'choice', choices: [
                    ['none', N_('None')],
                    ['tilt', N_('Tilt')],
                    ['depth-stack', N_('Depth stack')],
                    ['floating-shadows', N_('Floating shadows')],
                    ['bevel', N_('Bevel tile')],
                ]},
                {key: 'app-folder-icon-hover-motion', title: N_('Hover motion'), kind: 'choice', choices: [
                    ['none', N_('None')],
                    ['spread', N_('Spread')],
                    ['spin', N_('Carousel spin')],
                ]},
            ]},
        ]},
        {id: 'folderIcons', title: N_('Folder icons'), groups: [
            {title: N_('Folder icons'), options: [
                {key: 'app-folder-icon-padding', title: N_('Padding'),
                    subtitle: N_('Space between the folder icon edge and the applications'),
                    kind: 'int', lower: 0, upper: 30, unit: '%'},
                {key: 'app-folder-icon-cutout', title: N_('Outline Overlapping Icons'),
                    subtitle: N_('Cut a transparent outline around front icons so the panel shows through'),
                    kind: 'switch', children: [
                        sliderOption({key: 'app-folder-icon-cutout-width', title: N_('Outline Width'),
                            subtitle: N_('Thickness of the transparent outline in pixels'),
                            lower: 0.25, upper: 12, step: 0.25, digits: 2}),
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
    'appButtons-attention': [
        {id: 'mark', title: N_('Mark the Icon'), groups: [
            {title: N_('Mark the Icon'), options: [
                {key: 'window-attention-highlight-enabled', title: N_('Mark the Icon'),
                    subtitle: N_('Mark the icon until its window is focused'), kind: 'switch', children: [
                        {key: 'window-attention-highlight-effect', title: N_('Extra Effect'),
                            subtitle: N_('Drawn on top of the mark'), kind: 'choice', choices: [
                                ['none', N_('None')],
                                ['glow', N_('Glow')],
                                ['line', N_('Line')],
                                ['border', N_('Border')],
                            ]},
                    ]},
            ]},
        ]},
        {id: 'spark', title: N_('Spark'), groups: [
            {title: N_('Spark'), options: [
                {key: 'window-attention-spark-size', title: N_('Spark size'), kind: 'int', lower: 1, upper: 20,
                    unit: 'px'},
                {key: 'window-attention-spark-trail', title: N_('Trail length'), kind: 'int', lower: 0, upper: 100,
                    unit: '%'},
                {key: 'window-attention-spark-glow', title: N_('Spark glow'), kind: 'int', lower: 0, upper: 100,
                    unit: '%'},
                {key: 'window-attention-border-width', title: N_('Border width'), kind: 'int', lower: 1, upper: 8,
                    unit: 'px'},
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
                {key: 'running-indicator-size', title: N_('Size'), kind: 'int', lower: 1, upper: 5, unit: 'px'},
                {key: 'running-indicator-offset', title: N_('Indicator Offset'), kind: 'int', lower: -30, upper: 30,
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
                            subtitle: N_('Reserve in pixels'), kind: 'int', lower: 1, upper: 20, unit: 'px'},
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
                            lower: 50, upper: 200, step: 5, unit: '%'}),
                        {key: 'notification-badge-position', title: N_('Badge Position'), kind: 'choice',
                            choices: [
                                ['top-right', N_('Top Right')],
                                ['top-left', N_('Top Left')],
                                ['bottom-right', N_('Bottom Right')],
                                ['bottom-left', N_('Bottom Left')],
                            ]},
                        // 49 is the size on the taskbar.
                        {key: 'notification-badge-folder-size', title: N_('Size in the folder popup'),
                            subtitle: N_('Off uses the badge size of the taskbar'),
                            kind: 'auto-int', auto: 49, lower: 50, upper: 200, step: 5, unit: '%',
                            initialKey: 'notification-badge-size'},
                    ]},
            ]},
        ]},
    ],
    'appButtons-progress': [
        {id: 'bars', title: N_('Progress bars'), groups: [
            {title: N_('Progress bars'), options: [
                {key: 'show-progress-bars', title: N_('Show Progress Bars'),
                    subtitle: N_('Display file transfer and install progress on application icons'),
                    kind: 'switch', children: [
                        // The leftmost position of the slider is the
                        // automatic thickness.
                        sliderOption({key: 'progress-bar-thickness', followKey: 'progress-bar-automatic-thickness',
                            kind: 'progress-thickness', title: N_('Thickness on the taskbar'),
                            subtitle: N_('Automatic scales the thickness with the icon size'),
                            lower: 1, upper: 8}),
                        // 0 is the thickness of the taskbar.
                        {key: 'progress-bar-folder-thickness', title: N_('Thickness in the folder popup'),
                            subtitle: N_('Default uses the thickness of the taskbar'),
                            kind: 'auto-int', auto: 0, lower: 1, upper: 8, unit: 'px'},
                    ]},
            ]},
        ]},
        {id: 'track', title: N_('Track and borders'), groups: [
            {title: N_('Track and borders'), options: [
                {key: 'progress-bar-track-color', title: N_('Track color'), kind: 'color'},
                {key: 'progress-bar-track-border-color', title: N_('Track border color'), kind: 'color'},
                {key: 'progress-bar-fill-border-color', title: N_('Fill border color'), kind: 'color'},
                {key: 'progress-bar-corner-radius', title: N_('Corner radius'), kind: 'auto-int', auto: -1, lower: 0,
                    upper: 20, unit: 'px'},
            ]},
        ]},
    ],
};
