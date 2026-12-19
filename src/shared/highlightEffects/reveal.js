// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The Reveal light hover and focus effect: a soft light inside the
// highlight that follows the pointer, below the layer's own look, and a
// brighter light along the edge of the highlight near the pointer, over the
// look (before the content of a layer with children). Highlights at rest
// light their edge faintly while the pointer comes within reach, so the
// light spills onto the neighbours of a hovered item. Nothing draws away
// from the pointer, and the base redraws only when the pointer moves.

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

const DECLARATIONS = `
    uniform float reveal_light;
    uniform float reveal_size;
    uniform float reveal_border;
    uniform float reveal_reach;
    uniform float reveal_line;

    // 1 at the pointer, falling smoothly to 0 at radius.
    float reveal_falloff(vec2 point, float radius) {
        float t = clamp(length(point - effect_pointer) / max(radius, 1.0), 0.0, 1.0);
        return (1.0 - t) * (1.0 - t);
    }
`;

const MATERIAL = `
    vec2 half_size = effect_size * 0.5;
    vec2 point = cogl_tex_coord0_in.st * effect_size;
    float edge = effect_edge(point - half_size, half_size);
    float aa = max(fwidth(edge) * 0.5, 0.5);
    float inside = 1.0 - smoothstep(-aa, aa, edge);
    float alpha = inside * reveal_light * reveal_falloff(point, reveal_size) * effect_opacity;
    cogl_color_out = vec4(vec3(alpha), alpha);
`;

// The light along the edge, drawn over the look of the layer: full while
// the highlight shows, fainter at rest near the pointer.
const RIM = `
    vec2 half_size = effect_size * 0.5;
    vec2 point = cogl_tex_coord0_in.st * effect_size;
    float edge = effect_edge(point - half_size, half_size);
    float aa = max(fwidth(edge) * 0.5, 0.5);
    float inside = 1.0 - smoothstep(-aa, aa, edge);
    float line = inside * (1.0 - smoothstep(reveal_line, reveal_line * 2.0, -edge));
    float level = mix(${REST_EDGE.toFixed(2)}, 1.0, effect_strength);
    float alpha = line * reveal_border * level * reveal_falloff(point, reveal_reach) * effect_paint_opacity;
    cogl_color_out = vec4(vec3(alpha), alpha);
`;

export default Object.freeze({
    id: 'reveal',
    name: 'reveal',
    title: N_('Reveal light'),
    description: N_('A light follows the pointer inside the highlight and along its edge'),
    options: Object.freeze([
        Object.freeze({name: 'lightStrength', key: 'taskbar-reveal-light-strength',
            dockKey: 'dock-reveal-light-strength', title: N_('Light strength'),
            subtitle: N_('How bright the light inside the highlight is'),
            kind: 'int', lower: 0, upper: 100, unit: '%', default: 50}),
        Object.freeze({name: 'lightSize', key: 'taskbar-reveal-light-size',
            dockKey: 'dock-reveal-light-size', title: N_('Light size'),
            subtitle: N_('Radius of the light around the pointer'),
            kind: 'int', lower: 16, upper: 96, unit: 'px', default: 56}),
        Object.freeze({name: 'borderGlow', key: 'taskbar-reveal-border-glow',
            dockKey: 'dock-reveal-border-glow', title: N_('Border glow'),
            subtitle: N_('How bright the edges near the pointer light up, also on neighboring items'),
            kind: 'int', lower: 0, upper: 100, unit: '%', default: 60}),
    ]),
    needs: Object.freeze({pointer: Object.freeze({reach: REACH})}),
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
