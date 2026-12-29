// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The Transparency of a Background fades its layers (the blur, the surface
// effect, the color or gradient) as one piece, though each is drawn on its
// own. A layer of the alpha a under layers that cover c of it adds a (1 - c)
// of itself to the whole background, and so over times that to one faded to
// over. The layers above it already draw at the strength that makes them
// cover over times c, so what this layer still needs is this:

// How much of a layer shows under layers that cover it by covered (0 to 1)
// while the background is faded to over.
export function fadedLayerOpacity(over, covered) {
    return over < 1 ? over * (1 - covered) / (1 - over * covered) : 1;
}
