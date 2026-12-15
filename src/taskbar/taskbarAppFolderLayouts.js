// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// Keep the primary slot and fill the remaining slots in order. The returned
// order is still the paint order, including for partly filled folders.
function arrangement(positions, {primary = null, overlaps = false, spin = false} = {}) {
    return {
        maxApps: positions.length,
        overlaps,
        spin,
        slots: count => {
            if (!count)
                return [];

            const first = primary ?? count - 1;
            let app = 1;
            return positions.flatMap(([x, y, size, brightness], index) => {
                if (index === first)
                    return [{app: 0, x, y, size, rotationZ: 0, brightness}];
                if (app >= count)
                    return [];
                return [{app: app++, x, y, size, rotationZ: 0, brightness}];
            });
        },
    };
}

export const EXTRA_FOLDER_LAYOUTS = {
    row: arrangement([[0, 0.32, 0.34], [0.33, 0.32, 0.34], [0.66, 0.32, 0.34]], {overlaps: true}),
    column: arrangement([[0.32, 0, 0.34], [0.32, 0.33, 0.34], [0.32, 0.66, 0.34]], {overlaps: true}),
    triangle: arrangement([[0.30, 0.04, 0.42], [0.04, 0.54, 0.42], [0.54, 0.54, 0.42]]),
    'inverted-triangle': arrangement([[0.04, 0.04, 0.42], [0.54, 0.04, 0.42], [0.30, 0.54, 0.42]]),
    'main-strip': arrangement([
        [0.17, 0, 0.66], [0.04, 0.70, 0.28], [0.36, 0.70, 0.28], [0.68, 0.70, 0.28],
    ], {primary: 0}),
    'main-column': arrangement([
        [0, 0.16, 0.68], [0.70, 0.02, 0.29], [0.70, 0.36, 0.29], [0.70, 0.70, 0.29],
    ], {primary: 0}),
    'corner-peek': arrangement([[0.50, 0, 0.48, 0.55], [0, 0.20, 0.80]], {primary: 1, overlaps: true}),
    diamond: arrangement([[0.32, 0, 0.36], [0, 0.32, 0.36], [0.64, 0.32, 0.36], [0.32, 0.64, 0.36]],
        {overlaps: true, spin: true}),
    five: arrangement([
        [0, 0, 0.34], [0.66, 0, 0.34], [0, 0.66, 0.34], [0.66, 0.66, 0.34], [0.31, 0.31, 0.38],
    ], {primary: 4, overlaps: true, spin: true}),
    carousel: arrangement([[0, 0.27, 0.46, 0.6], [0.54, 0.27, 0.46, 0.6], [0.19, 0.19, 0.62]],
        {primary: 2, overlaps: true, spin: true}),
    smile: arrangement([[0, 0.30, 0.28], [0.24, 0.55, 0.28], [0.48, 0.55, 0.28], [0.72, 0.30, 0.28]],
        {overlaps: true}),
    crown: arrangement([[0.02, 0.08, 0.30], [0.35, 0, 0.30], [0.68, 0.08, 0.30], [0.21, 0.37, 0.58]],
        {primary: 3, overlaps: true}),
    'pair-row': arrangement([[0.01, 0.26, 0.48], [0.51, 0.26, 0.48]]),
    'pair-column': arrangement([[0.26, 0.01, 0.48], [0.26, 0.51, 0.48]]),
    split: {
        maxApps: 2,
        slots: count => Array.from({length: count}, (_unused, app) => ({
            app, x: 0, y: 0, size: 1, rotationZ: 0,
            clip: count === 2 ? {start: app ? 0.52 : 0, width: 0.48} : null,
        })),
    },
    mosaic: arrangement([
        [0, 0, 0.62], [0.68, 0.04, 0.30], [0.68, 0.36, 0.30], [0.68, 0.68, 0.30], [0.36, 0.68, 0.30],
    ], {primary: 0}),
};
