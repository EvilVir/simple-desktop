// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The measuring of "Normalize icon sizes" (src/shared/iconContentBounds.js):
// where the content of an icon image is, and how far it grows in its slot.

import {
    MAX_CONTENT_SCALE,
    alphaBounds,
    contentFit,
    contentTransform,
    squareBounds,
    unionBounds,
} from '../src/shared/iconContentBounds.js';

function check(condition, message) {
    if (!condition)
        throw new Error(message);
}

const close = (value, wanted) => Math.abs(value - wanted) < 1e-9;

// An alpha plane of the size with rectangles [left, top, right, bottom, alpha].
function plane(width, height, ...rectangles) {
    const alpha = new Uint8Array(width * height);
    for (const [left, top, right, bottom, value] of rectangles) {
        for (let y = top; y < bottom; y++)
            alpha.fill(value, y * width + left, y * width + right);
    }
    return alpha;
}

// The fit of a square image of side 64 in a 32 px slot.
const fitOf = (alpha, side = 32) => contentFit(squareBounds(alphaBounds(alpha, 64, 64), 64, 64), side);

// Padded: an opaque square with an eighth of margin on each side fills the
// slot at 4/3 its size, around the middle.
{
    const fit = fitOf(plane(64, 64, [8, 8, 56, 56, 255]));
    check(fit && close(fit.scale, 4 / 3) && close(fit.x, 0.5) && close(fit.y, 0.5),
        `Padded icon: ${JSON.stringify(fit)}`);
    const transform = contentTransform(fit, {x: 0, y: 0, side: 32});
    // The content (8..56 of 64 = 4..28 of 32) then spans the whole slot, give
    // or take the half pixel that puts the image on a whole pixel.
    const near = (value, wanted) => Math.abs(value - wanted) <= 0.5;
    check(near(transform.x + fit.scale * 4, 0) && near(transform.x + fit.scale * 28, 32),
        `Padded icon transform: ${JSON.stringify(transform)}`);
}

// Full: an icon that fills its image (or all but under a pixel of the
// slot) is left as it is.
check(fitOf(plane(64, 64, [0, 0, 64, 64, 255])) === null, 'A full icon grows');
check(fitOf(plane(64, 64, [0, 1, 63, 64, 255])) === null, 'An icon under a pixel short of its 32 px slot grows');

// Wide: the longer side decides. Content as wide as the image stays; with a
// margin it grows by that margin and is centred across.
check(fitOf(plane(64, 64, [0, 24, 64, 40, 255])) === null, 'Wide content filling the width grows');
{
    const fit = fitOf(plane(64, 64, [8, 4, 56, 20, 255]));
    check(fit && close(fit.scale, 4 / 3) && close(fit.x, 0.5) && close(fit.y, 12 / 64),
        `Wide icon: ${JSON.stringify(fit)}`);
    const transform = contentTransform(fit, {x: 0, y: 0, side: 32});
    const middle = transform.y + fit.scale * (12 / 64 * 32);
    check(Math.abs(middle - 16) <= 0.5, `Wide icon is centred across: middle at ${middle}`);
}

// Off-centre: the middle of the content goes to the middle of the slot.
{
    const fit = fitOf(plane(64, 64, [0, 0, 40, 40, 255]));
    check(fit && close(fit.scale, 64 / 40) && close(fit.x, 20 / 64) && close(fit.y, 20 / 64),
        `Off-centre icon: ${JSON.stringify(fit)}`);
    const square = {x: 2, y: 3, side: 32};
    const transform = contentTransform(fit, square);
    const centre = [transform.x + fit.scale * (2 + 10), transform.y + fit.scale * (3 + 10)];
    check(Math.abs(centre[0] - 18) <= 0.5 && Math.abs(centre[1] - 19) <= 0.5,
        `Off-centre content lands at ${centre}`);
    // The enlarged image starts on a whole pixel.
    const origin = [transform.x + fit.scale * 2, transform.y + fit.scale * 3];
    check(origin.every(value => close(value, Math.round(value))), `The image starts at ${origin}`);
}

// Empty and unknown: nothing to measure, nothing to change.
check(alphaBounds(plane(64, 64), 64, 64) === null, 'An empty icon has bounds');
check(fitOf(plane(64, 64)) === null, 'An empty icon grows');
check(contentFit(null, 32) === null, 'An unknown icon grows');

// Soft shadow: a faint shadow around the artwork is margin.
{
    const alpha = plane(64, 64, [4, 4, 60, 60, 12], [8, 8, 58, 58, 30], [12, 12, 52, 52, 255]);
    const bounds = alphaBounds(alpha, 64, 64);
    check(JSON.stringify(bounds) === '{"left":12,"top":12,"right":52,"bottom":52}',
        `Soft shadow counted: ${JSON.stringify(bounds)}`);
}

// Cap: a tiny glyph grows at most twice.
{
    const fit = fitOf(plane(64, 64, [30, 30, 34, 34, 255]));
    check(fit && fit.scale === MAX_CONTENT_SCALE, `Tiny icon grows by ${fit?.scale}`);
}

// A non-square image sits in the middle of its square.
{
    const bounds = squareBounds(alphaBounds(plane(32, 16, [0, 0, 32, 16, 255]), 32, 16), 32, 16);
    check(JSON.stringify(bounds) === '{"left":0,"top":0.25,"right":1,"bottom":0.75}',
        `A 32×16 image: ${JSON.stringify(bounds)}`);
}

// The frames of an animated icon join.
{
    const union = unionBounds({left: 0.2, top: 0.3, right: 0.6, bottom: 0.7},
        {left: 0.4, top: 0.1, right: 0.8, bottom: 0.5});
    check(JSON.stringify(union) === '{"left":0.2,"top":0.1,"right":0.8,"bottom":0.7}',
        `Union: ${JSON.stringify(union)}`);
    check(unionBounds(null, union) === union && unionBounds(null, null) === null, 'Union with nothing');
}

globalThis.print('PASS iconContentBounds');
