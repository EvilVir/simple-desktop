// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

const DARK_TEXT = [0.25, 0.25, 0.2];
const BLUE = {
    bar: [[0, [0.25, 0.51, 0.93]], [0.12, [0.15, 0.38, 0.87]], [0.9, [0.14, 0.36, 0.85]], [1, [0.1, 0.27, 0.65]]],
    trayText: [1, 1, 1],
    buttonText: [1, 1, 1],
    frame: [0.09, 0.33, 0.76],
    programs: [1, 1, 1],
    places: [0.83, 0.9, 0.98],
    accent: [1, 0.63, 0.28],
    text: [1, 1, 1],
    line: [0.6, 0.62, 0.66],
    placeLine: [0.35, 0.45, 0.68],
    folder: [0.95, 0.77, 0.3],
    logOff: [0.95, 0.7, 0.2],
    shutDown: [0.86, 0.27, 0.2],
    arrow: [0.24, 0.6, 0.22],
};
const COLOR_SCHEMES = {
    olive: {
        bar: [[0, [0.92, 0.96, 0.79]], [0.15, [0.66, 0.71, 0.5]], [0.9, [0.76, 0.8, 0.58]], [1, [0.59, 0.66, 0.4]]],
        trayText: DARK_TEXT,
        buttonText: DARK_TEXT,
        frame: [0.73, 0.77, 0.58],
        places: [0.95, 0.95, 0.89],
        accent: [0.86, 0.46, 0],
        placeLine: [0.6, 0.6, 0.44],
    },
    silver: {
        bar: [[0, [1, 1, 1]], [0.13, [0.6, 0.6, 0.69]], [0.9, [0.93, 0.92, 0.93]], [1, [0.51, 0.51, 0.62]]],
        trayText: DARK_TEXT,
        buttonText: DARK_TEXT,
        frame: [0.73, 0.73, 0.81],
        places: [0.89, 0.91, 0.92],
        accent: [0.42, 0.43, 0.45],
        placeLine: [0.48, 0.53, 0.66],
    },
    royale: {
        bar: [[0, [0.6, 0.78, 0.95]], [0.53, [0.35, 0.59, 0.88]], [0.54, [0.22, 0.49, 0.82]], [1, [0.17, 0.33, 0.69]]],
        trayText: DARK_TEXT,
        frame: [0.44, 0.6, 0.85],
        programs: [0.06, 0.22, 0.49],
        places: [0.33, 0.45, 0.75],
        accent: [0.19, 0.33, 0.59],
        line: [0.64, 0.67, 0.68],
        placeLine: [1, 1, 1],
    },
    'royale-noir': {
        bar: [[0, [0.45, 0.49, 0.52]], [0.53, [0.3, 0.35, 0.41]], [0.54, [0.2, 0.25, 0.32]], [1, [0.14, 0.16, 0.24]]],
        frame: [0.16, 0.2, 0.27],
        programs: [0.21, 0.25, 0.3],
        places: [0.35, 0.38, 0.44],
        accent: [0.31, 0.34, 0.4],
        line: [0.64, 0.67, 0.68],
        placeLine: [1, 1, 1],
    },
    zune: {
        bar: [[0, [0.52, 0.52, 0.52]], [0.53, [0.33, 0.33, 0.33]], [0.54, [0.24, 0.24, 0.24]], [1, [0.16, 0.16, 0.16]]],
        frame: [0.08, 0.08, 0.08],
        programs: [0.18, 0.18, 0.18],
        places: [0.4, 0.4, 0.4],
        accent: [0.27, 0.27, 0.27],
        line: [0.64, 0.67, 0.68],
        placeLine: [1, 1, 1],
        arrow: [0.9, 0.42, 0.1],
    },
    embedded: {
        bar: [[0, [0.3, 0.58, 0.8]], [0.53, [0.11, 0.39, 0.61]], [0.54, [0.02, 0.3, 0.52]], [1, [0, 0.2, 0.36]]],
        frame: [0.02, 0.3, 0.52],
        programs: [0, 0.24, 0.42],
        places: [0.18, 0.46, 0.68],
        accent: [0.05, 0.33, 0.55],
        line: [0.64, 0.67, 0.68],
        placeLine: [1, 1, 1],
    },
};

export function windowsXpPreviewColors(colorScheme) {
    return {...BLUE, ...COLOR_SCHEMES[colorScheme]};
}

export function windowsXpColorSchemeChoices() {
    return [
        {value: 'blue', label: _('Blue')},
        {value: 'olive', label: _('Olive Green')},
        {value: 'silver', label: _('Silver')},
        {value: 'royale', label: 'Royale'},
        {value: 'royale-noir', label: 'Royale Noir'},
        {value: 'zune', label: 'Zune'},
        {value: 'embedded', label: 'Embedded'},
    ];
}
