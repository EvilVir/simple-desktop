// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The option pages of the "Taskbar" and "Dock" groups (see styleOptions.js
// for the shape of a page). Both come from one list: an option's `dock`
// gives the dock its own keys, and `bars` names the bars that show it.

import {MAX_PANEL_HEIGHT, MIN_PANEL_HEIGHT} from '../panelSizing.js';
import {barOption, barShows} from '../styleOptionBars.js';
import {sliderOption} from './sliderOption.js';
import {dockThicknessRange, fitDockThickness, fitThickness, thicknessRange} from './sizeRules.js';

const N_ = text => text;

const WINDOWS_THAT_TOUCH = [
    ['all-windows', N_('All windows')],
    ['focused-application', N_('Only focused application’s windows')],
    ['focused-window', N_('Only focused window')],
    ['maximized-windows', N_('Only maximized windows')],
];

const BAR_PAGES = [
        // The theme heads the look of the bar.
        {id: 'theme', title: N_('Theme'), bars: true, look: 'first', groups: [
            {title: N_('Theme'), options: [
                {key: 'panel-theme', followKey: 'panel-theme-follow-system', title: N_('Theme'), kind: 'theme',
                    dock: {key: 'dock-panel-theme', followKey: 'dock-panel-theme-follow-system'}},
            ]},
        ]},
        // The effect of every highlight of the bar: its buttons, window
        // previews and tray items, and of Alt-Tab and the Start menu while
        // the bar is in use.
        {id: 'effect', title: N_('Hover and Focus Effect'), bars: true, look: 'first', groups: [
            {title: N_('Hover and Focus Effect'), options: [
                {key: 'taskbar-highlight-style', title: N_('Hover and Focus Effect'),
                    subtitle: N_('Glass bends what is behind the highlight at its edge'), kind: 'choice',
                    choices: [['none', N_('None')], ['liquid-glass', N_('Glass')], ['classic', N_('Classic')]],
                    dock: {key: 'dock-highlight-style'}},
                {key: 'taskbar-glass-refraction-width', title: N_('Refraction width'),
                    subtitle: N_('Width of the band at the edge that bends what is behind'),
                    kind: 'int', lower: 4, upper: 96, unit: 'px',
                    visible: value => value('taskbar-highlight-style') === 'liquid-glass',
                    dock: {key: 'dock-glass-refraction-width',
                        visible: value => value('dock-highlight-style') === 'liquid-glass'}},
                {key: 'taskbar-glass-chromatic-aberration', title: N_('Chromatic aberration'),
                    subtitle: N_('How far the colors split at the edge'),
                    kind: 'int', lower: 0, upper: 100, unit: '%',
                    visible: value => value('taskbar-highlight-style') === 'liquid-glass',
                    dock: {key: 'dock-glass-chromatic-aberration',
                        visible: value => value('dock-highlight-style') === 'liquid-glass'}},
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
                    kind: 'auto-int', auto: -1, lower: 0, upper: 96, unit: 'px',
                    dock: {key: 'dock-panel-group-spacing'}},
                {key: 'locations-spacing', title: N_('Between locations'),
                    subtitle: N_('Space between the locations. Off keeps the spacing of the application icons.'),
                    kind: 'auto-int', auto: -1, lower: 0, upper: 96, unit: 'px',
                    dock: {key: 'dock-locations-spacing'}},
            ]},
        ]},
        // While a window touches the bar it takes the Window touching style,
        // whenever that state has a style of its own.
        {id: 'transparency', title: N_('Transparency'), state: 'touched', bars: true, lead: true,
            groups: [
            {title: N_('Transparency'), options: [
                {key: 'transparency-dynamic-behavior', title: N_('Windows That Touch It'),
                    kind: 'choice', choices: WINDOWS_THAT_TOUCH,
                    dock: {key: 'dock-transparency-dynamic-behavior'}},
                // Maximized windows touch the bar whatever their distance.
                sliderOption({key: 'transparency-dynamic-distance', title: N_('Window Distance'),
                    lower: 0, upper: 400,
                    visible: value => value('transparency-dynamic-behavior') !== 'maximized-windows',
                    dock: {key: 'dock-transparency-dynamic-distance',
                        visible: value => value('dock-transparency-dynamic-behavior') !==
                            'maximized-windows'}}),
                sliderOption({key: 'transparency-dynamic-animation-time', title: N_('Animation Duration'),
                    lower: 0, upper: 4000, curve: 2, step: 10, unit: 'ms',
                    dock: {key: 'dock-transparency-dynamic-animation-time'}}),
            ]},
        ]},
];

// An object without some of its fields.
function without(object, ...keys) {
    return Object.fromEntries(Object.entries(object).filter(([key]) => !keys.includes(key)));
}

// The options of a list as a bar shows them, with that bar's keys.
function barOptions(options, bar) {
    return options.filter(option => barShows(option, bar)).map(option => {
        const shown = without(barOption(option, bar), 'bars', 'dock');
        return option.children ? {...shown, children: barOptions(option.children, bar)} : shown;
    });
}

function barPages(bar) {
    return BAR_PAGES.map(page => ({
        ...without(page, 'bars'),
        groups: page.groups.map(group => ({...group, options: barOptions(group.options, bar)})),
    })).filter(page => page.groups.some(group => group.options.length));
}

export const PAGES = {
    'taskbar-bar': barPages('taskbar'),
    'dock-bar': barPages('dock'),
};
