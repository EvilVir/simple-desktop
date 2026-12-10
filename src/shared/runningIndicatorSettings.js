// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {panelApplicationsEnabled} from './panelApplicationVisibility.js';
import {positionIsVertical} from './panelPositionUtils.js';

export const RUNNING_INDICATOR_STYLES = [
    'rounded',
    'dots',
    'squares',
    'dashes',
    'segmented',
    'solid',
    'ciliora',
    'metro',
];

export const RUNNING_INDICATOR_POSITIONS = [
    'top',
    'bottom',
    'left',
    'right',
];

export const RUNNING_INDICATOR_APPEARANCE_KEYS = Object.freeze([
    'running-indicator-position',
    'running-indicator-style',
    'running-indicator-size',
    'running-indicator-full-length',
    'running-indicator-offset',
    'custom-indicator-colors-enabled',
    'custom-indicator-colors-enabled-light',
    'match-icon-color',
    'focused-indicator-color',
    'focused-indicator-color-light',
    'unfocused-indicator-color',
    'unfocused-indicator-color-light',
]);

export const RUNNING_INDICATOR_RESERVE_SETTINGS = Object.freeze({
    enabled: 'running-indicator-reserve-enabled',
    symmetrical: 'running-indicator-reserve-symmetrical',
    size: 'running-indicator-reserve-size',
});

export const RUNNING_INDICATOR_RESERVE_SETTING_KEYS = Object.freeze(
    Object.values(RUNNING_INDICATOR_RESERVE_SETTINGS)
);

export const MAX_RUNNING_INDICATORS = 4;

export const RUNNING_INDICATOR_LENGTH_RATIO = 0.55;

export function runningIndicatorIsPill(style) {
    return style === 'rounded';
}

export function runningIndicatorFillsLength(style) {
    return style === 'solid' || style === 'metro' ||
        style === 'segmented' || style === 'ciliora';
}

export function runningIndicatorPositionIsHorizontal(position) {
    return position === 'top' || position === 'bottom';
}

export function runningIndicatorReserveIsPossible(
    panelPosition,
    indicatorPosition
) {
    return positionIsVertical(panelPosition) ===
        runningIndicatorPositionIsHorizontal(indicatorPosition);
}

function runningIndicatorReserveSize(settings) {
    if (settings.get_boolean('windows-xp-theme-enabled') ||
        !panelApplicationsEnabled(settings) ||
        !settings.get_boolean(RUNNING_INDICATOR_RESERVE_SETTINGS.enabled)) {
        return 0;
    }

    return settings.get_int(RUNNING_INDICATOR_RESERVE_SETTINGS.size);
}

function runningIndicatorOppositeReserve(settings, position, side) {
    const reserve = runningIndicatorReserveSize(settings);
    return position === side ||
        settings.get_boolean(RUNNING_INDICATOR_RESERVE_SETTINGS.symmetrical)
        ? reserve
        : 0;
}

export function runningIndicatorTopReserve(settings, position) {
    if (!runningIndicatorPositionIsHorizontal(position))
        return 0;

    return runningIndicatorOppositeReserve(settings, position, 'top');
}

export function runningIndicatorBottomReserve(settings, position) {
    if (!runningIndicatorPositionIsHorizontal(position))
        return 0;

    return runningIndicatorOppositeReserve(settings, position, 'bottom');
}

export function runningIndicatorLeftReserve(settings, position) {
    if (runningIndicatorPositionIsHorizontal(position))
        return 0;

    return runningIndicatorOppositeReserve(settings, position, 'left');
}

export function runningIndicatorRightReserve(settings, position) {
    if (runningIndicatorPositionIsHorizontal(position))
        return 0;

    return runningIndicatorOppositeReserve(settings, position, 'right');
}

export function runningIndicatorReserveOffset(startReserve, endReserve) {
    const difference = startReserve - endReserve;
    return Math.sign(difference) * Math.round(Math.abs(difference) / 2);
}

export function runningIndicatorHorizontalOffset(settings, position) {
    return runningIndicatorReserveOffset(
        runningIndicatorLeftReserve(settings, position),
        runningIndicatorRightReserve(settings, position)
    );
}

export function runningIndicatorVerticalOffset(settings, position) {
    return runningIndicatorReserveOffset(
        runningIndicatorTopReserve(settings, position),
        runningIndicatorBottomReserve(settings, position)
    );
}

function markRectangle(cr, horizontal, distance, length, size) {
    cr.newSubPath();
    if (horizontal)
        cr.rectangle(distance, 0, length, size);
    else
        cr.rectangle(0, distance, size, length);
}

function markSpacing(length, size, number) {
    const spacing = Math.max(Math.ceil(size / 2), Math.ceil(length / 18));
    if (number < 2)
        return spacing;

    return Math.max(1, Math.min(spacing, Math.floor((length - number) / (number - 1))));
}

function markLength(length, size, number, spacing, preferred) {
    const spaced = Math.floor((length - (number + 1) * spacing) / number);
    if (spaced >= Math.min(preferred, size))
        return Math.min(preferred, spaced);

    return Math.max(1, Math.min(preferred, Math.floor((length - (number - 1) * spacing) / number)));
}

function drawMetroMarks(cr, horizontal, length, size, focused, setSource) {
    const blackened = length / 48;
    const darkened = (focused ? 2 : 10) * length / 48;
    const solidDark = length - darkened;
    const solid = solidDark - blackened;
    markRectangle(cr, horizontal, 0, solid, size);
    setSource(1);
    cr.fill();
    markRectangle(cr, horizontal, solid, blackened, size);
    setSource(0.3);
    cr.fill();
    markRectangle(cr, horizontal, solidDark, darkened, size);
    setSource(0.7);
    cr.fill();
}

// Draws the whole indicator once per window, each time clipped to that
// window's share of the length and in that window's color.
function drawSplitMarks(cr, horizontal, length, size, number, draw) {
    for (let index = 0; index < number; index++) {
        const start = Math.round(index * length / number);
        const end = Math.round((index + 1) * length / number);
        cr.save();
        markRectangle(cr, horizontal, start, end - start, size);
        cr.clip();
        draw(index);
        cr.restore();
    }
}

function drawCilioraMarks(cr, horizontal, length, size, number, fillMark) {
    const mark = number > 1
        ? Math.max(1, Math.min(size, Math.floor(length / (4 * (number - 1)))))
        : size;
    const main = length - mark * 2 * (number - 1);
    markRectangle(cr, horizontal, 0, main, size);
    fillMark(0);
    for (let index = 1; index < number; index++) {
        markRectangle(cr, horizontal, main + index * 2 * mark - mark, mark, size);
        fillMark(index);
    }
}

function drawDotMarks(cr, horizontal, length, size, number, spacing, fillMark) {
    const radius = size / 2;
    const offset = Math.floor((length - number * size - (number - 1) * spacing) / 2);
    cr.translate(horizontal ? offset : 0, horizontal ? 0 : offset);
    for (let index = 0; index < number; index++) {
        cr.newSubPath();
        const distance = (2 * index + 1) * radius + index * spacing;
        cr.arc(horizontal ? distance : radius, horizontal ? radius : distance, radius, 0, 2 * Math.PI);
        fillMark(index);
    }
}

function drawSpacedMarks(cr, style, horizontal, length, size, number, spacing, fillMark) {
    let markSize;
    let offset = 0;
    if (style === 'segmented') {
        markSize = Math.ceil((length - (number - 1) * spacing) / number);
    } else {
        const preferred = style === 'dashes'
            ? Math.max(size * 2, Math.floor(length / 4) - spacing)
            : size;
        markSize = markLength(length, size, number, spacing, preferred);
        offset = Math.floor((length - number * markSize - (number - 1) * spacing) / 2);
    }
    for (let index = 0; index < number; index++) {
        markRectangle(cr, horizontal, offset + index * (markSize + spacing), markSize, size);
        fillMark(index);
    }
}

// setSource(scale, index) sets the source for the mark of the window at
// index. With colorCount above 1 each window's mark is filled on its own, so
// it can take its own color; otherwise all marks are filled at once.
export function drawRunningIndicatorMarks(cr, {style, horizontal, length, size, number, focused, colorCount = 1},
    setSource) {
    cr.save();
    const split = colorCount > 1 && number > 1;
    if (style === 'metro' && number > 1) {
        if (split) {
            drawSplitMarks(cr, horizontal, length, size, number, index =>
                drawMetroMarks(cr, horizontal, length, size, focused, scale => setSource(scale, index)));
        } else {
            drawMetroMarks(cr, horizontal, length, size, focused, scale => setSource(scale, 0));
        }
        cr.restore();
        return;
    }

    const fillMark = index => {
        if (!split)
            return;
        setSource(1, index);
        cr.fill();
    };
    const spacing = markSpacing(length, size, number);
    if (style === 'solid' || style === 'metro') {
        if (split) {
            drawSplitMarks(cr, horizontal, length, size, number, index => {
                markRectangle(cr, horizontal, 0, length, size);
                fillMark(index);
            });
        } else {
            markRectangle(cr, horizontal, 0, length, size);
        }
    } else if (style === 'ciliora') {
        drawCilioraMarks(cr, horizontal, length, size, number, fillMark);
    } else if (style === 'dots') {
        drawDotMarks(cr, horizontal, length, size, number, spacing, fillMark);
    } else {
        drawSpacedMarks(cr, style, horizontal, length, size, number, spacing, fillMark);
    }
    if (!split) {
        setSource(1, 0);
        cr.fill();
    }
    cr.restore();
}
