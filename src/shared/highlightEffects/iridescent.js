// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The Iridescent hover and focus effect: a thin-film sheen like a soap
// bubble or holographic foil. A soft rainbow tint lies inside the
// highlight and a stronger one along its edge, both over the layer's own
// look (before the content of a layer with children). The hues
// come from a film thickness that grows away from the pointer and toward
// the edge, so they shift as the pointer moves across the highlight. The
// base redraws only when the pointer moves. An effect that does not follow
// the pointer draws the sheen of one in the middle.

import {followPointerOption} from './followPointer.js';

const N_ = text => text;

// The alpha of the tint inside the highlight and along its edge at a
// strength of 100 %.
const MAX_BODY = 0.4;
const MAX_EDGE = 0.85;
// How far the edge sheen reaches into the highlight, in layer pixels, and
// at most which part of the smaller half side.
const EDGE_WIDTH = 10;
const EDGE_SHARE = 0.6;
// How much of the colour is white: a pale, pearly rainbow.
const PEARL = 0.3;

const DECLARATIONS = `
    uniform float iridescent_body;
    uniform float iridescent_edge;
    uniform float iridescent_spread;

    // The film thickness at a point, in hue cycles: it grows with the
    // distance from the pointer (held on the highlight, so a pointer far
    // away or off every monitor gives a steady sheen), slants across the
    // highlight and thickens toward its edge.
    float iridescent_film(vec2 point, float rim) {
        vec2 offset = (point - effect_pointer) / max(max(effect_size.x, effect_size.y), 1.0);
        return iridescent_spread * (length(offset) * 1.4 + dot(offset, vec2(0.6, -0.4)) + rim * 0.35);
    }

    // The interference colour of a thickness: a pale rainbow.
    vec3 iridescent_colour(float film) {
        vec3 hue = 0.5 + 0.5 * cos(6.28318 * (film + vec3(0.0, 0.33, 0.67)));
        return mix(hue, vec3(1.0), ${PEARL.toFixed(2)});
    }

    // 1 at the edge of the highlight, 0 past the width of the edge sheen.
    float iridescent_rim(vec2 position, vec2 half_size, float edge) {
        float width = max(min(${EDGE_WIDTH.toFixed(1)}, min(half_size.x, half_size.y) * ${EDGE_SHARE.toFixed(2)}), 1.0);
        return 1.0 - smoothstep(0.0, width, effect_inside(position, half_size, edge, width).z);
    }
`;

const BODY = `
    vec2 half_size = effect_size * 0.5;
    vec2 point = cogl_tex_coord0_in.st * effect_size;
    float edge = effect_edge(point - half_size, half_size);
    float aa = max(fwidth(edge) * 0.5, 0.5);
    float inside = 1.0 - smoothstep(-aa, aa, edge);
    float rim = iridescent_rim(point - half_size, half_size, edge);
`;

const MATERIAL = `${BODY}
    float alpha = inside * iridescent_body * effect_opacity;
    cogl_color_out = vec4(iridescent_colour(iridescent_film(point, rim)) * alpha, alpha);
`;

const RIM = `${BODY}
    float alpha = inside * rim * rim * iridescent_edge * effect_opacity;
    cogl_color_out = vec4(iridescent_colour(iridescent_film(point, rim)) * alpha, alpha);
`;

export default Object.freeze({
    id: 'iridescent',
    name: 'iridescent',
    title: N_('Iridescent'),
    description: N_('A rainbow sheen like a soap bubble'),
    options: Object.freeze([
        Object.freeze({name: 'strength', title: N_('Strength'),
            subtitle: N_('How strong the colours are, strongest at the edge'),
            kind: 'int', lower: 0, upper: 100, unit: '%', default: 40}),
        Object.freeze({name: 'hueSpread', title: N_('Hue spread'),
            subtitle: N_('How many colours show across the highlight'),
            kind: 'int', lower: 25, upper: 300, unit: '%', default: 100}),
        followPointerOption(N_('The colors shift as the pointer moves'), true),
    ]),
    needs: Object.freeze({pointer: Object.freeze({held: true})}),
    overFill: true,
    declarations: DECLARATIONS,
    material: MATERIAL,
    rim: RIM,

    uniforms({options}) {
        const strength = options.strength / 100;
        return {
            iridescent_body: [MAX_BODY * strength],
            iridescent_edge: [MAX_EDGE * strength],
            iridescent_spread: [options.hueSpread / 100],
        };
    },
});
