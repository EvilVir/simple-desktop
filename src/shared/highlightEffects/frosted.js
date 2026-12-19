// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The Frosted hover and focus effect: textured bathroom glass below the look
// of a highlight layer. The base (highlightEffectPaint.js) copies the
// backdrop below the layer, with the margin of metrics around it; Frosted
// draws it back through a stable procedural pebbled normal map that ripples
// what is behind, softened by a light blur and subtle micro-relief shading.
// The layer's own look mixes on top.

const N_ = text => text;

const DEFAULT_RIPPLE_SIZE = 12;
const DEFAULT_DISTORTION = 50;
const DEFAULT_BLUR = 3;
// Maximum backdrop refraction displacement at 100 % distortion, in
// framebuffer pixels.
const MAX_DISTORTION = 16;
const MAX_BLUR = 8;

const DECLARATIONS = `
    uniform float frosted_ripple;
    uniform float frosted_distortion;
    uniform float frosted_strength;
    uniform float frosted_blur;
    uniform float frosted_frost;
    uniform float frosted_rim;

    float frosted_hash(vec2 cell) {
        vec3 p3 = fract(vec3(cell.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
    }

    // Quintic-interpolated value noise and its analytic 2D gradient in yz.
    vec3 frosted_noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
        vec2 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
        float a = frosted_hash(i);
        float b = frosted_hash(i + vec2(1.0, 0.0));
        float c = frosted_hash(i + vec2(0.0, 1.0));
        float d = frosted_hash(i + vec2(1.0, 1.0));
        float k1 = b - a;
        float k2 = c - a;
        float k3 = a - b - c + d;
        return vec3(
            a + k1 * u.x + k2 * u.y + k3 * u.x * u.y,
            du.x * (k1 + k3 * u.y),
            du.y * (k2 + k3 * u.x));
    }

    // Two rotated pebble octaves so no grid axis aligns with screen edges.
    vec2 frosted_gradient(vec2 point) {
        vec2 p = (point + vec2(3.7, 5.1)) / max(frosted_ripple, 1.0);
        mat2 rot1 = mat2(0.96, 0.28, -0.28, 0.96);
        mat2 rot2 = mat2(0.6, 0.8, -0.8, 0.6);
        vec2 g1 = frosted_noise(rot1 * p).yz;
        vec2 g2 = frosted_noise(rot2 * p * 1.9 + vec2(17.3, 9.1)).yz;
        return (g1 * rot1) * 0.8 + (g2 * rot2) * 0.45;
    }
`;

const MATERIAL = `
    vec2 half_size = effect_size * 0.5;
    vec2 point = cogl_tex_coord0_in.st * effect_size;
    vec2 position = point - half_size;
    float edge = effect_edge(position, half_size);
    float aa = max(fwidth(edge) * 0.5, 0.5);
    float inside = 1.0 - smoothstep(-aa, aa, edge);

    vec2 grad = frosted_gradient(point);
    // 3D surface normal of the pebbled glass: xy length stays strictly < 1 so
    // refraction never reaches past frosted_distortion (metrics.margin).
    float slope = 2.4 * smoothstep(0.0, 0.25, frosted_strength);
    vec3 surface_n = normalize(vec3(-grad * slope, 1.0));
    vec2 offset = surface_n.xy * frosted_distortion;

    vec3 color = effect_blurred(point + offset, frosted_blur);

    // Subtle micro-relief shading on the pebble slopes so the pattern reads
    // even over dark or even surfaces, vanishing cleanly at Distortion 0.
    vec3 light_dir = normalize(vec3(-0.55, -0.8, 0.7));
    float relief = (dot(surface_n, light_dir) - light_dir.z) * 0.09 * frosted_strength;
    vec3 half_vec = normalize(light_dir + vec3(0.0, 0.0, 1.0));
    float flat_spec = pow(max(half_vec.z, 0.0), 16.0);
    float spec = max(pow(max(dot(surface_n, half_vec), 0.0), 16.0) - flat_spec, 0.0) *
        0.13 * frosted_strength;

    // Gentle etched-glass haze and a soft frosted edge catchlight.
    color = mix(color, vec3(0.92, 0.95, 0.98), 0.04 + 0.08 * frosted_frost);
    color += vec3(relief + spec);

    vec2 edge_n = effect_normal(position, half_size);
    float rim = 1.0 - smoothstep(0.0, frosted_rim, -edge);
    float rim_lit = 0.22 * pow(max(dot(edge_n, normalize(vec2(-0.5, -0.85))), 0.0), 2.0) +
        0.08 * pow(max(dot(edge_n, normalize(vec2(0.5, 0.85))), 0.0), 2.0) + 0.04;
    color += vec3(rim * rim_lit);

    float alpha = inside * effect_opacity;
    cogl_color_out = vec4(clamp(color, 0.0, 1.0) * alpha, alpha);
`;

export default Object.freeze({
    id: 'frosted',
    name: 'frosted',
    title: N_('Frosted'),
    description: N_('Frosted ripples and softly blurs what is behind the highlight'),
    options: Object.freeze([
        Object.freeze({name: 'rippleSize', key: 'taskbar-frosted-ripple-size',
            dockKey: 'dock-frosted-ripple-size', title: N_('Ripple size'),
            subtitle: N_('Size of the pebbles in the frosted glass texture'),
            kind: 'int', lower: 4, upper: 32, unit: 'px', default: DEFAULT_RIPPLE_SIZE}),
        Object.freeze({name: 'distortion', key: 'taskbar-frosted-distortion',
            dockKey: 'dock-frosted-distortion', title: N_('Distortion'),
            subtitle: N_('How strongly the texture bends what is behind'),
            kind: 'int', lower: 0, upper: 100, unit: '%', default: DEFAULT_DISTORTION}),
        Object.freeze({name: 'blur', key: 'taskbar-frosted-blur',
            dockKey: 'dock-frosted-blur', title: N_('Blur'),
            subtitle: N_('How softly the frosted glass blurs what is behind'),
            kind: 'int', lower: 0, upper: MAX_BLUR, unit: 'px', default: DEFAULT_BLUR}),
    ]),
    needs: Object.freeze({backdrop: true}),
    declarations: DECLARATIONS,
    material: MATERIAL,

    // In framebuffer pixels.
    metrics({options}) {
        const distortion = MAX_DISTORTION * options.distortion / 100;
        const blur = options.blur;
        return {
            distortion,
            blur,
            margin: Math.ceil(distortion + blur + 2),
        };
    },

    // In layer pixels: scale is framebuffer pixels per layer pixel.
    uniforms({metrics, scale, options}) {
        return {
            frosted_ripple: [options.rippleSize],
            frosted_distortion: [metrics.distortion / scale],
            frosted_strength: [options.distortion / 100],
            frosted_blur: [metrics.blur / scale],
            frosted_frost: [options.blur / MAX_BLUR],
            frosted_rim: [1.5 / scale],
        };
    },
});
