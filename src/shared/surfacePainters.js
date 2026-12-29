// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The painters of a surface: its shadow and glow (styleEffectPaint.js), its
// surface effect (highlightEffectPaint.js) and its gradient
// (gradientPaint.js). Each is a Clutter effect of its own on the actor, comes
// and goes alone with the style and the state, and draws over those added
// before it. A surface effect with a backdrop also blurs whatever was drawn
// before it. So a painter takes its place by its level, whatever was on the
// actor first: the Windows 10 theme takes only the surface effect off a bar,
// and back on after it, the effect drew over the gradient of the bar.

// From the bottom up; painters of one level stay in the order they came.
export const PAINT_LEVEL = Object.freeze({
    // The shadow and glow of an actor that may draw a surface effect: a
    // bar, a popup, a window card and an attention mark.
    BOTTOM: 0,
    EFFECT: 1,
    // The gradient, and every other shadow and glow.
    FILL: 2,
});

// Adds a painter to the actor under those of a higher level. Clutter only
// adds effects at the end, so these are taken off and added again; lifted
// tells them that they stay on the actor.
export function addPainter(actor, name, painter, level) {
    const above = actor.get_effects().filter(effect => effect.paintLevel > level);
    painter.paintLevel = level;
    actor.add_effect_with_name(name, painter);
    for (const effect of above) {
        effect.lifted = true;
        actor.remove_effect(effect);
        actor.add_effect_with_name(effect.get_name(), effect);
        effect.lifted = false;
    }
}
