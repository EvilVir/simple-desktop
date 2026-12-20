// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The option pages of the "Taskbar other buttons" group, the Show desktop
// button included (see styleOptions.js for the shape of a page).

const N_ = text => text;

export const PAGES = {
    'otherButtons-buttons': [
        // The spacing is part of the look of the buttons.
        {id: 'spacing', title: N_('Spacing'), look: 'last', groups: [
            {title: N_('Spacing'), options: [
                {key: 'tray-icon-spacing', title: N_('Between tray icons'), kind: 'popup-spacing',
                    subtitle: N_('Space between neighbouring tray icons on the panel. Default keeps the space of the theme.'),
                    upper: 96, initial: 0, valid: value => Number.isInteger(value) && value >= -1 && value <= 96,
                    // Tray overflow collects every tray icon behind its arrow.
                    visible: value => !value('tray-overflow-enabled')},
                {key: 'quick-settings-icon-spacing', title: N_('Between Quick Settings icons'), kind: 'popup-auto-size',
                    subtitle: N_('Space between the Quick Settings status icons. Default keeps the space of the theme.'),
                    upper: 40, initial: 4,
                    valid: value => Number.isInteger(value) && value >= -1 && value <= 40},
            ]},
        ]},
        {id: 'icon-size', title: N_('Icon size'), look: 'last', groups: [
            {title: N_('Icon size'), options: [
                {key: 'other-button-icon-size', title: N_('Icon size'), kind: 'popup-size',
                    subtitle: N_('Size of the status, tray and other symbolic icons in these buttons'),
                    lower: 0, upper: 128, defaultLabel: N_('Default'),
                    valid: value => Number.isInteger(value) && value >= 0 && value <= 128},
            ]},
        ]},
        {id: 'clock', title: N_('Clock'), groups: [
            {title: N_('Clock'), options: [
                {key: 'clock-custom-alignment', title: N_('Clock text alignment'), kind: 'clock-alignment',
                    subtitle: N_('How the clock text lines up within its button'),
                    valid: value => ['left', 'center', 'right'].includes(value),
                    choices: [['left', N_('Left')], ['center', N_('Center')], ['right', N_('Right')]]},
            ]},
        ]},
        {id: 'focused-app', title: N_('Focused app'), groups: [
            {title: N_('Focused app'), options: [
                {key: 'focused-app-max-width', title: N_('Focused app maximum width'), kind: 'popup-size',
                    subtitle: N_('Longer labels are shortened with an ellipsis'),
                    lower: 80, upper: 1600, step: 10, curve: 2,
                    valid: value => Number.isInteger(value) && value >= 80 && value <= 1600,
                    visible: value => value('focused-app-visible')},
            ]},
        ]},
    ],
    'otherButtons-showDesktop': [
        {id: 'button', title: N_('Button'), groups: [
            {title: N_('Button'), options: [
                {key: 'show-desktop-button-width', title: N_('Button Width'), kind: 'int', lower: 1, upper: 80, unit: 'px',
                    subtitle: N_('Width in pixels; height is used when the taskbar or Dock is vertical')},
            ]},
        ]},
    ],
};
