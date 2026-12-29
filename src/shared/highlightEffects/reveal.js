// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The Reveal light hover and focus effect: a soft light inside the
// highlight that follows the pointer and a brighter light along the edge of
// the highlight near the pointer, both over the layer's own look (before
// the content of a layer with children). Highlights at rest
// light their edge faintly while the pointer comes within reach, so the
// light spills onto the neighbours of a hovered item. Nothing draws away
// from the pointer, and the base redraws only when the pointer moves.
// Without following the pointer it is a calm light: softly from the middle
// and even along the whole edge, only while the highlight shows.

import {followPointerOption} from './followPointer.js';
import {STRENGTH} from './strength.js';

const N_ = text => text;

// How far from a highlight at rest the pointer lights its edge, in logical
// pixels: the edge light fades out within it.
const REACH = 96;
// The alpha of white at the pointer at a light strength of 100 %.
const MAX_LIGHT = 0.6;
// How much further than the inner light the edge light reaches.
const EDGE_REACH = 1.6;
// The edge light of a highlight at rest, against one that shows.
const REST_EDGE = 0.55;
// The light that does not follow the pointer, against the light at it: in the
// middle, in the corners and along the edge.
const CALM_MIDDLE = 0.4;
const CALM_CORNER = 0.2;
const CALM_EDGE = 0.5;

const DECLARATIONS = `
    uniform float reveal_light;
    uniform float reveal_size;
    uniform float reveal_border;
    uniform float reveal_reach;
    uniform float reveal_line;

    #ifdef EFFECT_FOLLOWS
    // 1 at the pointer, falling smoothly to 0 at radius.
    float reveal_falloff(vec2 point, float radius) {
        float t = clamp(length(point - effect_pointer) / max(radius, 1.0), 0.0, 1.0);
        return (1.0 - t) * (1.0 - t);
    }

    float reveal_inner(vec2 point) {
        return reveal_falloff(point, reveal_size);
    }

    // Full while the highlight shows, fainter at rest near the pointer.
    float reveal_edge(vec2 point) {
        return mix(${REST_EDGE.toFixed(2)}, 1.0, effect_strength) * reveal_falloff(point, reveal_reach) *
            effect_paint_opacity;
    }
    #else
    float reveal_inner(vec2 point) {
        vec2 from = (point - effect_pointer) / max(effect_size * 0.5, 1.0);
        return mix(${CALM_MIDDLE.toFixed(2)}, ${CALM_CORNER.toFixed(2)}, smoothstep(0.0, 1.0, dot(from, from) * 0.5));
    }

    float reveal_edge(vec2 point) {
        return ${CALM_EDGE.toFixed(2)} * effect_opacity;
    }
    #endif
`;

const MATERIAL = `
    vec2 half_size = effect_size * 0.5;
    vec2 point = cogl_tex_coord0_in.st * effect_size;
    float edge = effect_edge(point - half_size, half_size);
    float aa = max(fwidth(edge) * 0.5, 0.5);
    float inside = 1.0 - smoothstep(-aa, aa, edge);
    float alpha = inside * reveal_light * reveal_inner(point) * effect_opacity;
    cogl_color_out = vec4(vec3(alpha), alpha);
`;

// The light along the edge, drawn over the look of the layer.
const RIM = `
    vec2 half_size = effect_size * 0.5;
    vec2 point = cogl_tex_coord0_in.st * effect_size;
    float edge = effect_edge(point - half_size, half_size);
    float aa = max(fwidth(edge) * 0.5, 0.5);
    float inside = 1.0 - smoothstep(-aa, aa, edge);
    float line = inside * (1.0 - smoothstep(reveal_line, reveal_line * 2.0, -edge));
    float alpha = line * reveal_border * reveal_edge(point);
    cogl_color_out = vec4(vec3(alpha), alpha);
`;

export default Object.freeze({
    id: 'reveal',
    name: 'reveal',
    title: N_('Reveal light'),
    description: N_('A soft light inside the highlight and along its edge'),
    options: Object.freeze([
        STRENGTH,
        Object.freeze({name: 'lightStrength', title: N_('Light strength'),
            subtitle: N_('How bright the light inside the highlight is'),
            kind: 'int', lower: 0, upper: 100, unit: '%', default: 50}),
        Object.freeze({name: 'lightSize', title: N_('Light size'),
            subtitle: N_('Radius of the light around the pointer'),
            kind: 'int', lower: 16, upper: 96, unit: 'px', default: 56, under: 'followPointer'}),
        Object.freeze({name: 'borderGlow', title: N_('Border glow'),
            subtitle: N_('How bright the light along the edge is'),
            kind: 'int', lower: 0, upper: 100, unit: '%', default: 60}),
        followPointerOption(N_('The light moves with the pointer and reaches neighboring items'), true),
    ]),
    needs: Object.freeze({pointer: Object.freeze({reach: REACH})}),
    overFill: true,
    declarations: DECLARATIONS,
    material: MATERIAL,
    rim: RIM,

    // Lengths in layer pixels; the edge line is 1.5 framebuffer pixels.
    uniforms({scale, options}) {
        return {
            reveal_light: [MAX_LIGHT * options.lightStrength / 100],
            reveal_size: [options.lightSize],
            reveal_border: [options.borderGlow / 100],
            reveal_reach: [Math.min(options.lightSize * EDGE_REACH, REACH)],
            reveal_line: [1.5 / scale],
        };
    },
});
