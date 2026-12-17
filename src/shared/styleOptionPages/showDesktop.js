// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The option pages of the Show desktop button part of the "Taskbar other
// buttons" group (see styleOptions.js for the shape of a page).

const N_ = text => text;

export const PAGES = {
    'otherButtons-showDesktop': [
        {id: 'button', title: N_('Button'), groups: [
            {title: N_('Button'), options: [
                {key: 'show-desktop-button-width', title: N_('Button Width'), kind: 'int', lower: 1, upper: 40, unit: 'px',
                    subtitle: N_('Width in pixels; height is used when the taskbar or Dock is vertical')},
                {key: 'show-desktop-button-invisible', title: N_('Invisible Button'), kind: 'bool',
                    subtitle: N_('Leave the button undrawn while it stays clickable and still highlights on hover')},
            ]},
        ]},
    ],
};
