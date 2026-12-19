// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The Acrylic hover and focus effect: a Fluent Acrylic material below the
// look of a highlight layer. The base (highlightEffectPaint.js) copies the
// backdrop below the layer, with the margin of metrics around it; Acrylic
// draws it back through the rounded shape of the layer blurred strongly,
// its colour drawn toward grey of its own brightness and that brightness
// toward the middle (the luminosity layer of Fluent), so busy content reads
// calm, and a fine grain over it that stays the same from frame to frame.
// The layer's own look paints over it and tints it, as the colour layer of
// Fluent does over the luminosity layer.

const N_ = text => text;

// The blur radius at 100 %, in framebuffer pixels.
const MAX_BLUR = 24;
const DEFAULT_BLUR_STRENGTH = 60;
const DEFAULT_LUMINOSITY = 60;
// Each framebuffer pixel of grain lifts or lowers the colour by up to this
// at 100 %.
const MAX_GRAIN = 0.08;
const DEFAULT_GRAIN = 30;
// How far, at 100 % luminosity, the brightness moves toward the middle.
const CALM = 0.35;

const DECLARATIONS = `
    uniform float acrylic_blur;
    uniform float acrylic_luminosity;
    uniform float acrylic_grain;

    // A wide blur: 32 samples on a golden-angle spiral.
    vec3 acrylic_blurred(vec2 point) {
        if (acrylic_blur < 0.5)
            return effect_sample(point);
        vec3 sum = effect_sample(point);
        for (int i = 0; i < 32; i++) {
            float angle = float(i) * 2.39996;
            float distance = acrylic_blur * sqrt((float(i) + 0.5) / 32.0);
            sum += effect_sample(point + vec2(cos(angle), sin(angle)) * distance);
        }
        return sum / 33.0;
    }

    // A value in [0, 1) for each framebuffer pixel of the layer, the same
    // every frame (no sine, so it is the same on every GPU).
    float acrylic_hash(vec2 cell) {
        vec3 p = fract(vec3(cell.xyx) * 0.1031);
        p += dot(p, p.yzx + 33.33);
        return fract((p.x + p.y) * p.z);
    }
`;

const MATERIAL = `
    vec2 half_size = effect_size * 0.5;
    vec2 point = cogl_tex_coord0_in.st * effect_size;
    vec2 position = point - half_size;
    float edge = effect_edge(position, half_size);
    float aa = max(fwidth(edge) * 0.5, 0.5);
    float inside = 1.0 - smoothstep(-aa, aa, edge);
    vec3 color = acrylic_blurred(point);
    float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
    float calm = mix(luma, 0.5, ${CALM.toFixed(2)} * acrylic_luminosity);
    color = mix(color, vec3(luma), acrylic_luminosity) + vec3(calm - luma);
    color += vec3(acrylic_grain * (acrylic_hash(floor(point * effect_scale)) - 0.5) * 2.0);
    float alpha = inside * effect_opacity;
    cogl_color_out = vec4(clamp(color, 0.0, 1.0) * alpha, alpha);
`;

export default Object.freeze({
    id: 'acrylic',
    name: 'acrylic',
    title: N_('Acrylic'),
    description: N_('Acrylic blurs and calms what is behind the highlight and adds a fine grain'),
    options: Object.freeze([
        Object.freeze({name: 'blurStrength', key: 'taskbar-acrylic-blur-strength',
            dockKey: 'dock-acrylic-blur-strength', title: N_('Blur strength'),
            subtitle: N_('How strongly what is behind is blurred'),
            kind: 'int', lower: 0, upper: 100, unit: '%', default: DEFAULT_BLUR_STRENGTH}),
        Object.freeze({name: 'luminosity', key: 'taskbar-acrylic-luminosity',
            dockKey: 'dock-acrylic-luminosity', title: N_('Luminosity'),
            subtitle: N_('How far what is behind loses its colors and contrast'),
            kind: 'int', lower: 0, upper: 100, unit: '%', default: DEFAULT_LUMINOSITY}),
        Object.freeze({name: 'grain', key: 'taskbar-acrylic-grain',
            dockKey: 'dock-acrylic-grain', title: N_('Grain'),
            subtitle: N_('Strength of the fine noise over the material'),
            kind: 'int', lower: 0, upper: 100, unit: '%', default: DEFAULT_GRAIN}),
    ]),
    needs: Object.freeze({backdrop: true}),
    declarations: DECLARATIONS,
    material: MATERIAL,

    // In framebuffer pixels: the backdrop is copied as far past the shape
    // as the blur reaches.
    metrics({options}) {
        const blur = MAX_BLUR * options.blurStrength / 100;
        return {blur, margin: Math.ceil(blur + 2)};
    },

    // In layer pixels: scale is framebuffer pixels per layer pixel.
    uniforms({metrics, scale, options}) {
        return {
            acrylic_blur: [metrics.blur / scale],
            acrylic_luminosity: [options.luminosity / 100],
            acrylic_grain: [MAX_GRAIN * options.grain / 100],
        };
    },
});
