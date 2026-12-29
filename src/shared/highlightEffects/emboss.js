// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

const N_ = text => text;

const DECLARATIONS = `
    uniform vec2 emboss_light;
    uniform float emboss_depth;
    uniform float emboss_softness;
`;

const RIM = `
    vec2 half_size = effect_size * 0.5;
    vec2 position = cogl_tex_coord0_in.st * effect_size - half_size;
    float edge = effect_edge(position, half_size);
    float aa = max(fwidth(edge) * 0.5, 0.5 / effect_scale);
    float inside = 1.0 - smoothstep(-aa, aa, edge);
    float width = min(emboss_softness, min(half_size.x, half_size.y) * 0.8);
    vec3 bevel = effect_inside(position, half_size, edge, width * 1.2);
    float depth = max(bevel.z, 0.0);
    float rim = 1.0 - smoothstep(0.0, width, depth);
    float shade = 1.0 - smoothstep(0.0, width * 1.2, depth);
    float facing = dot(bevel.xy, emboss_light);
    float strength = inside * effect_opacity * emboss_depth;
    float light_alpha = 0.68 * max(facing, 0.0) * rim * strength;
    float shadow_alpha = (0.62 * max(-facing, 0.0) * rim + 0.12 * shade) * strength;
    // Composite the directional light over the broader inner shadow.
    cogl_color_out = vec4(vec3(light_alpha), light_alpha + shadow_alpha * (1.0 - light_alpha));
`;

export default Object.freeze({
    id: 'emboss',
    name: 'emboss',
    title: N_('Emboss'),
    description: N_('Emboss lights and shades the inside edges of the highlight'),
    options: Object.freeze([
        Object.freeze({name: 'depth', title: N_('Depth'),
            subtitle: N_('Strength of the light and shadow'),
            kind: 'int', lower: 0, upper: 100, unit: '%', default: 60}),
        Object.freeze({name: 'softness', title: N_('Softness'),
            subtitle: N_('Distance the bevel fades toward the center'),
            kind: 'int', lower: 2, upper: 20, unit: 'px', default: 8}),
        Object.freeze({name: 'lightAngle', title: N_('Light angle'),
            kind: 'int', lower: 0, upper: 359, unit: '°', default: 135}),
        Object.freeze({name: 'inset', title: N_('Inset'),
            subtitle: N_('Reverse the light and shadow for a pressed-in look'),
            kind: 'bool', default: false}),
    ]),
    declarations: DECLARATIONS,
    // Draw the bevel over the fill and behind the content, even on an opaque surface.
    material: 'cogl_color_out = vec4(0.0);',
    rim: RIM,

    uniforms({options}) {
        const angle = options.lightAngle * Math.PI / 180;
        const direction = options.inset ? -1 : 1;
        return {
            emboss_light: [direction * Math.cos(angle), -direction * Math.sin(angle)],
            emboss_depth: [options.depth / 100],
            emboss_softness: [options.softness],
        };
    },
});
