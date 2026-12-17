// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The option pages of the "Taskbar and dock" group (see styleOptions.js for
// the shape of a page).

import {MAX_PANEL_HEIGHT, MIN_PANEL_HEIGHT} from '../panelSizing.js';
import {sliderOption} from './sliderOption.js';
import {dockThicknessRange, fitDockThickness, fitThickness, thicknessRange} from './sizeRules.js';

const N_ = text => text;

const WINDOWS_THAT_TOUCH = [
    ['all-windows', N_('All windows')],
    ['focused-application', N_('Only focused application’s windows')],
    ['focused-window', N_('Only focused window')],
    ['maximized-windows', N_('Only maximized windows')],
];

export const PAGES = {
    'taskbar-bar': [
        // The theme heads the look of the bar.
        {id: 'theme', title: N_('Theme'), bars: true, look: 'first', groups: [
            {title: N_('Theme'), options: [
                {key: 'panel-theme', followKey: 'panel-theme-follow-system', title: N_('Theme'), kind: 'theme',
                    dock: {key: 'dock-panel-theme', followKey: 'dock-panel-theme-follow-system'}},
            ]},
        ]},
        {id: 'blur', title: N_('Blur'), bars: true, look: 'effects', groups: [
            {title: N_('Blur'), options: [
                {key: 'dock-panel-blur-enabled', title: N_('Blur Dock with Blur My Shell'), kind: 'bool',
                    bars: ['dock']},
            ]},
        ]},
        {id: 'size', title: N_('Size'), bars: true, groups: [
            {title: N_('Size'), options: [
                // Thickness is not used while it matches the icon size.
                sliderOption({key: 'panel-height', followKey: 'panel-height-follow-icon-size',
                    title: N_('Thickness'), followTitle: N_('Match Thickness to Icon Size'),
                    kind: 'thickness', lower: MIN_PANEL_HEIGHT, upper: MAX_PANEL_HEIGHT, curve: 2,
                    range: thicknessRange, fit: fitThickness,
                    // The dock has a thickness only while it spans the screen.
                    dock: {key: 'dock-panel-height', followKey: 'dock-panel-height-follow-icon-size',
                        range: dockThicknessRange, fit: fitDockThickness,
                        visible: value => value('dock-panel-mode')}}),
            ]},
        ]},
        {id: 'spacing', title: N_('Spacing'), groups: [
            {title: N_('Spacing'), options: [
                {key: 'panel-group-spacing', title: N_('Between groups'),
                    subtitle: N_('Space between the groups of items on the panels. Off keeps the space of the theme.'),
                    kind: 'auto-int', auto: -1, lower: 0, upper: 48, unit: 'px'},
                {key: 'locations-spacing', title: N_('Between locations'),
                    subtitle: N_('Space between the locations. Off keeps the spacing of the application icons.'),
                    kind: 'auto-int', auto: -1, lower: 0, upper: 48, unit: 'px'},
            ]},
        ]},
        // While a window touches the bar it takes the Window touching style:
        // the switch leads that state and turns its look on.
        {id: 'transparency', title: N_('Transparency'), state: 'touched', bars: true, lead: true, gates: true,
            groups: [
            {title: N_('Transparency'), options: [
                {key: 'transparency-on-unmaximized', title: N_('Dynamic Transparency'), kind: 'switch',
                    dock: {key: 'dock-transparency-on-unmaximized'}, children: [
                        {key: 'transparency-dynamic-behavior', title: N_('Windows That Touch It'),
                            kind: 'choice', choices: WINDOWS_THAT_TOUCH,
                            dock: {key: 'dock-transparency-dynamic-behavior'}},
                        // Maximized windows touch the bar whatever their distance.
                        sliderOption({key: 'transparency-dynamic-distance', title: N_('Window Distance'),
                            lower: 0, upper: 200,
                            visible: value => value('transparency-dynamic-behavior') !== 'maximized-windows',
                            dock: {key: 'dock-transparency-dynamic-distance',
                                visible: value => value('dock-transparency-dynamic-behavior') !==
                                    'maximized-windows'}}),
                        sliderOption({key: 'transparency-dynamic-animation-time', title: N_('Animation Duration'),
                            lower: 0, upper: 2000, curve: 2, step: 10, unit: 'ms',
                            dock: {key: 'dock-transparency-dynamic-animation-time'}}),
                    ]},
            ]},
        ]},
    ],
};
