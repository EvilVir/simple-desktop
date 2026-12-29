// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// How much of the blur of a surface shows, in percent: the Transparency of
// the Background of a style fades the blur with the color over it
// (stylePlaces.js:backgroundOpacity). Every place with a blur radius has a
// key for it beside that of the radius. It is no setting: without a style it
// is at its default and the blur is whole.
export const BLUR_OPACITY_FIELD = 'blurOpacity';
export const DEFAULT_BLUR_OPACITY = 100;

export function blurOpacityKey(radiusKey) {
    return radiusKey.replace(/blur-radius$/, 'blur-opacity');
}
