// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

function slot(app, x, y, size, rotationZ = 0) {
    return {app, x, y, size, rotationZ};
}

// The slots of a fan, its rear icons moved from the front one by spread
// (1 = the compact fan). The Shell widens it until enough of the rear icons
// shows; the preferences draw a typical spread.
export function fanSlotsAt(count, spread) {
    if (count < 2)
        return [slot(0, 0, 0, 1)];

    return count < 3
        ? [
            slot(1, 0, 0, 1, -10),
            slot(0, 0.2 * spread, 0.14 * spread, 1, 10),
        ]
        : [
            slot(2, 0.31 * spread, -0.23 * spread, 0.82, 10),
            slot(1, -0.13 * spread, -0.23 * spread, 0.82, -10),
            slot(0, 0, 0, 1),
        ];
}

const GRID_POSITIONS = [[0.1, 0.1], [0.53, 0.1], [0.1, 0.53], [0.53, 0.53]];
const GRID_PAIR_POSITIONS = [[0.1, 0.315], [0.53, 0.315]];

// Keep the primary slot and fill the remaining slots in order. The returned
// order is still the paint order, including for partly filled folders.
function arrangement(positions, {primary = null, overlaps = false} = {}) {
    return {
        maxApps: positions.length,
        overlaps,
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

const EXTRA_FOLDER_LAYOUTS = {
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
        {overlaps: true}),
    five: arrangement([
        [0, 0, 0.34], [0.66, 0, 0.34], [0, 0.66, 0.34], [0.66, 0.66, 0.34], [0.31, 0.31, 0.38],
    ], {primary: 4, overlaps: true}),
    carousel: arrangement([[0, 0.27, 0.46, 0.6], [0.54, 0.27, 0.46, 0.6], [0.19, 0.19, 0.62]],
        {primary: 2, overlaps: true}),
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

// The folder icon arrangements by style. Slots are listed in paint order, so
// the front icon comes last. Positions and sizes are fractions of the tile,
// which keeps every style independent of the icon size and of the hover
// render scale. fanSlots(count, masks) gives the slots of the fans; each
// renderer fits the slots into its tile itself.
export function folderIconLayouts(fanSlots) {
    return {
        grid: {
            maxApps: 4,
            slots: count => (count === 2 ? GRID_PAIR_POSITIONS : GRID_POSITIONS)
                .slice(0, count)
                .map(([x, y], app) => slot(app, x, y, 0.37)),
        },
        stack: {
            overlaps: true,
            maxApps: 4,
            slots: count => {
                const slots = [];
                for (let depth = count - 1; depth >= 0; depth--) {
                    const position = 0.3 * (count - 1 - depth);
                    slots.push(slot(depth, position, position, 1));
                }
                return slots;
            },
        },
        fan: {
            overlaps: true,
            maxApps: 3,
            slots: fanSlots,
        },
        'fan-pair': {
            overlaps: true,
            maxApps: 2,
            slots: (count, masks) => fanSlots(count, masks),
        },
        duo: {
            overlaps: true,
            maxApps: 2,
            slots: count => [
                slot(1, 0, 0, 1),
                slot(0, 0.5, 0.5, 1),
            ].slice(2 - count),
        },
        center: {
            overlaps: true,
            maxApps: 5,
            slots: count => [
                slot(4, 0.25, 0.56, 0.5),
                slot(3, 0.25, -0.06, 0.5),
                slot(2, 0.62, 0.42, 0.5),
                slot(1, -0.12, 0.08, 0.5),
                slot(0, 0.15, 0.15, 0.7),
            ].slice(5 - count),
        },
        lead: {
            maxApps: 1,
            badge: true,
            slots: () => [slot(0, 0, 0, 1)],
        },
        first: {
            maxApps: 1,
            slots: () => [slot(0, 0, 0, 1)],
        },
        custom: {
            maxApps: 1,
            slots: () => [slot(0, 0, 0, 1)],
        },
        ...EXTRA_FOLDER_LAYOUTS,
    };
}
