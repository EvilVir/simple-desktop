// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The line the attention spark runs along on the icon edge
// (src/shared/iconOutline.js), and that the spark keeps to the button edge
// unless a style says otherwise.

import Gio from 'gi://Gio';

import {iconOutline, outlinePoint} from '../src/shared/iconOutline.js';
import {ATTENTION_PLACE_KEYS, SPARK_PATH} from '../src/shared/windowAttentionSettings.js';

const SIZE = 48;

function check(condition, message) {
    if (!condition)
        throw new Error(message);
}

const picture = inside => Uint8Array.from({length: SIZE * SIZE},
    (_value, index) => inside(index % SIZE + 0.5, Math.floor(index / SIZE) + 0.5) ? 255 : 0);
const within = (left, top, right, bottom) => (x, y) => x > left && x < right && y > top && y < bottom;
const area = points => points.slice(1).reduce((sum, [x, y], index) =>
    sum + (points[index][0] * y - x * points[index][1]) / 2, 0);

// Traces a picture, checks what every outline keeps to, and returns it.
// wantedArea: of the outline, as a fraction of the square.
function trace(name, inside, wantedArea) {
    const outline = iconOutline(picture(inside), SIZE, SIZE);
    check(outline, `${name}: no outline`);
    const {points, distances, length} = outline;
    check(points.length > 20 && points.length <= 101, `${name}: ${points.length} points`);
    check(points[0].every((value, axis) => value === points.at(-1)[axis]), `${name}: not closed`);
    check(points.every(point => point.every(value => value >= 0 && value <= 1)), `${name}: outside of 0..1`);
    check(distances.length === points.length && distances.at(-1) === length, `${name}: wrong distances`);
    // Clockwise is a positive area with y down.
    check(Math.abs(area(points) - wantedArea) < 0.02, `${name}: area ${area(points)}, not ${wantedArea}`);
    const xs = points.map(([x]) => x);
    const middle = (Math.min(...xs) + Math.max(...xs)) / 2;
    check(Math.abs(points[0][0] - middle) < 0.02, `${name}: starts at x ${points[0][0]}, not ${middle}`);
    check(points[1][0] > points[0][0], `${name}: does not start to the right`);
    const half = outlinePoint(outline, length / 2);
    check(half.every(value => value >= 0 && value <= 1), `${name}: no point half way`);
    for (const [distance, index] of [[0, 0], [length, points.length - 1]]) {
        check(outlinePoint(outline, distance).every((value, axis) => Math.abs(value - points[index][axis]) < 1e-9),
            `${name}: wrong point at ${distance}`);
    }
    return outline;
}

const square = SIZE * SIZE;
const circle = trace('circle', (x, y) => Math.hypot(x - 24, y - 24) < 20, Math.PI * 400 / square);
check(circle.points.every(([x, y]) => Math.abs(Math.hypot(x - 0.5, y - 0.5) * SIZE - 20) < 0.6),
    'circle: a point is off the circle');
trace('circle with a hole', (x, y) => {
    const distance = Math.hypot(x - 24, y - 24);
    return distance < 20 && distance > 8;
}, Math.PI * 400 / square);
const box = trace('square', within(8, 8, 40, 40), 32 * 32 / square);
check(Math.abs(box.points[0][1] * SIZE - 8) < 0.5, 'square: does not start at the top');
trace('L shape', (x, y) => within(8, 8, 20, 40)(x, y) || within(8, 28, 40, 40)(x, y), (12 * 32 + 20 * 12) / square);
// Two shapes far apart: the line around both. A small gap closes.
trace('two shapes', (x, y) => within(4, 14, 16, 34)(x, y) || within(32, 14, 44, 34)(x, y), 40 * 20 / square);
trace('small gap', (x, y) => within(6, 8, 23, 40)(x, y) || within(25, 8, 42, 40)(x, y), 36 * 32 / square);
// An image that touches its edges stays inside the square.
trace('full circle', (x, y) => Math.hypot(x - 24, y - 24) < 24, Math.PI / 4);
check(iconOutline(picture(() => false), SIZE, SIZE) === null, 'An empty picture has an outline');
check(iconOutline(picture(() => true), SIZE, SIZE) === null, 'A full square has an outline');

// The button edge stays the default of every place with a spark.
const source = Gio.SettingsSchemaSource.new_from_directory(
    Gio.File.new_for_uri(import.meta.url).get_parent().get_parent().get_child('schemas').get_path(), null, false);
const schema = source.lookup('org.gnome.shell.extensions.simple-taskbar', false);
const places = Object.values(ATTENTION_PLACE_KEYS).filter(keys => keys.spark);
check(places.length === 2 && places.every(keys =>
    schema.get_key(keys.sparkPath).get_default_value().unpack() === SPARK_PATH.BUTTON),
'The spark does not keep to the button edge by default');
