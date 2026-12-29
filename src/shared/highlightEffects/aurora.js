// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The Aurora surface effect: a slowly rotating conic colour gradient of
// soft northern-lights hues along the border of a highlight or surface,
// animated with the base's clock (needs.clock). A subtle translucent wash
// (material) and the rotating border with its soft inward glow (rim) paint
// over the layer's own look and before any child content. The base runs the clock only while an Aurora layer is
// visible and stops it otherwise.

import {STRENGTH} from './strength.js';

const N_ = text => text;

const DEFAULT_SPEED = 30;
// Revolutions per second at 100 % speed; 3600 * (s / 100) * 0.5 = 18 * s
// is an exact integer for every integer speed, so the hourly clock wrap
// has no jump.
const MAX_SPEED = 0.5;
const DEFAULT_BORDER_WIDTH = 2;
const DEFAULT_GLOW = 50;

const DECLARATIONS = `
    uniform float aurora_speed;
    uniform float aurora_width;
    uniform float aurora_glow;

    // Five soft aurora stops wrapping seamlessly around [0, 1):
    // emerald-mint -> glacier cyan -> twilight indigo -> aurora orchid ->
    // arctic blue-teal -> emerald-mint.
    vec3 aurora_palette(float t) {
        vec3 c0 = vec3(0.20, 0.90, 0.68);
        vec3 c1 = vec3(0.24, 0.78, 0.96);
        vec3 c2 = vec3(0.52, 0.45, 0.96);
        vec3 c3 = vec3(0.84, 0.44, 0.86);
        vec3 c4 = vec3(0.28, 0.68, 0.92);
        float u = fract(t) * 5.0;
        float f = smoothstep(0.0, 1.0, fract(u));
        if (u < 1.0)
            return mix(c0, c1, f);
        if (u < 2.0)
            return mix(c1, c2, f);
        if (u < 3.0)
            return mix(c2, c3, f);
        if (u < 4.0)
            return mix(c3, c4, f);
        return mix(c4, c0, f);
    }

    vec3 aurora_color(vec2 position, vec2 half_size) {
        vec2 p = position / max(half_size, vec2(1.0));
        float angle = (abs(p.x) + abs(p.y) > 1e-4) ? atan(p.y, p.x) : 0.0;
        float phase = effect_time * aurora_speed;
        float t = fract(angle / 6.2831853 + 0.5 - phase);
        float shimmer = 0.90 + 0.10 * sin(angle * 2.0 + phase * 6.2831853);
        return min(aurora_palette(t) * shimmer, vec3(1.0));
    }
`;

// Soft translucent aurora wash inside the shape.
const MATERIAL = `
    vec2 half_size = effect_size * 0.5;
    vec2 position = cogl_tex_coord0_in.st * effect_size - half_size;
    float edge = effect_edge(position, half_size);
    float aa = max(fwidth(edge) * 0.5, 0.5 / effect_scale);
    float inside = 1.0 - smoothstep(-aa, aa, edge);
    float middle = min(half_size.x, half_size.y);
    float dist = max(effect_inside(position, half_size, edge, middle).z, 0.0);
    float span = max(middle * 0.85, 8.0);
    float wash = exp(-dist / span) * 0.20 * aurora_glow;
    vec3 color = aurora_color(position, half_size);
    float alpha = inside * wash * effect_opacity;
    cogl_color_out = vec4(color * alpha, alpha);
`;

// Rotating conic gradient border and soft inner halo, drawn over the look
// and before any child content.
const RIM = `
    vec2 half_size = effect_size * 0.5;
    vec2 position = cogl_tex_coord0_in.st * effect_size - half_size;
    float edge = effect_edge(position, half_size);
    float aa = max(fwidth(edge) * 0.5, 0.5 / effect_scale);
    float inside = 1.0 - smoothstep(-aa, aa, edge);
    float dist = max(-edge, 0.0);
    float border = 1.0 - smoothstep(max(aurora_width - aa, 0.0), aurora_width + aa, dist);
    float glow_span = min(min(half_size.x, half_size.y) * 0.65,
        6.0 + aurora_width * 2.5 + 14.0 * aurora_glow);
    float depth = max(effect_inside(position, half_size, edge, glow_span * 2.0).z, 0.0);
    float halo = exp(-max(depth - aurora_width * 0.5, 0.0) / max(glow_span * 0.45, 1.0)) *
        0.42 * aurora_glow;
    float border_alpha = border * 0.92;
    float rim_alpha = border_alpha + halo * (1.0 - border_alpha);
    vec3 base_color = aurora_color(position, half_size);
    vec3 rim_color = mix(base_color, min(base_color * 1.16 + vec3(0.08), vec3(1.0)), border * 0.6);
    float alpha = inside * rim_alpha * effect_opacity;
    cogl_color_out = vec4(rim_color * alpha, alpha);
`;

export default Object.freeze({
    id: 'aurora',
    name: 'aurora',
    title: N_('Aurora'),
    description: N_('A rotating aurora gradient glows along the highlight border'),
    options: Object.freeze([
        STRENGTH,
        Object.freeze({name: 'speed', title: N_('Speed'),
            subtitle: N_('How fast the gradient rotates around the border'),
            kind: 'int', lower: 0, upper: 100, unit: '%', default: DEFAULT_SPEED}),
        Object.freeze({name: 'borderWidth', title: N_('Border width'),
            subtitle: N_('Thickness of the colored border along the edge'),
            kind: 'int', lower: 1, upper: 8, unit: 'px', default: DEFAULT_BORDER_WIDTH}),
        Object.freeze({name: 'glow', title: N_('Glow'),
            subtitle: N_('Strength of the soft colored glow inside the border'),
            kind: 'int', lower: 0, upper: 100, unit: '%', default: DEFAULT_GLOW}),
    ]),
    needs: Object.freeze({clock: true}),
    overFill: true,
    declarations: DECLARATIONS,
    material: MATERIAL,
    rim: RIM,

    uniforms({options}) {
        return {
            aurora_speed: [MAX_SPEED * options.speed / 100],
            aurora_width: [options.borderWidth],
            aurora_glow: [options.glow / 100],
        };
    },
});
