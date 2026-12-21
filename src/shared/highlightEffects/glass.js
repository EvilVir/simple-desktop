// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The Glass hover and focus effect: a Liquid Glass material below the look
// of a highlight layer. The base (highlightEffectPaint.js) copies the
// backdrop below the layer, with the margin of metrics around it; Glass
// draws it back through the rounded shape of the layer: bent outward at the
// rim as through the edge of a thick lens, its colours split there,
// blurred with the blur of the style. The layer's own look paints over it,
// and a specular rim lit from the top left goes on top (before the content
// of a layer with children).

const N_ = text => text;

// Chromatic aberration at 100 %: how much further the red and less far the
// blue bend (0.35 at the default 50 %, as before the option)...
const MAX_DISPERSION = 0.7;
// ...and how far apart, in framebuffer pixels, the edge brightens in red,
// green and blue, so the colours split also over an even backdrop.
const MAX_FRINGE = 4;
const DEFAULT_CHROMATIC_ABERRATION = 50;
const MAX_BLUR = 8;
// The widest refraction band by default, in framebuffer pixels: the band
// grows with the shape up to it.
const DEFAULT_REFRACTION_WIDTH = 28;
// The band takes this share of the smaller side at the default width, and
// a share in proportion at other widths: past half the side it bends the
// whole surface, as a dome lens does.
const BAND_SHARE = 0.4;
// How far the rim bends at most at the default width, in framebuffer
// pixels. A wider band bends further in proportion: along the circular
// profile the bend falls off fast inward, so at 18 a band of 96 on a large
// surface (a popup) moved what is behind by about 2 px halfway in and showed
// it straight through. Narrower bands keep 18.
const MAX_BEND = 18;

const DECLARATIONS = `
    uniform float glass_bend;
    uniform float glass_band;
    uniform float glass_dispersion;
    uniform float glass_blur;
    uniform float glass_rim;
    uniform float glass_fringe;
    uniform float glass_chroma;

    // A line of light of one colour along the edge, depth into the shape,
    // centred offset in.
    float glass_fringe_line(float depth, float offset) {
        float width = glass_rim + glass_fringe * 0.5;
        return 1.0 - smoothstep(0.0, width, abs(depth - offset));
    }
`;

const MATERIAL = `
    vec2 half_size = effect_size * 0.5;
    vec2 point = cogl_tex_coord0_in.st * effect_size;
    vec2 position = point - half_size;
    float edge = effect_edge(position, half_size);
    float aa = max(fwidth(edge) * 0.5, 0.5);
    float inside = 1.0 - smoothstep(-aa, aa, edge);
    vec2 normal = effect_normal(position, half_size);
    // 0 inside the flat middle, 1 at the edge, along a circular profile.
    float depth = clamp(1.0 + edge / glass_band, 0.0, 1.0);
    vec2 bend = normal * glass_bend * (1.0 - sqrt(max(1.0 - depth * depth, 0.0)));
    vec3 color = vec3(
        effect_blurred(point + bend * (1.0 + glass_dispersion), glass_blur).r,
        effect_blurred(point + bend, glass_blur).g,
        effect_blurred(point + bend * (1.0 - glass_dispersion), glass_blur).b);
    color += vec3(0.06) * depth * depth;
    // Chromatic aberration also splits the light at the edge: blue just
    // inside the specular rim, green and red further in, as through the
    // edge of a prism. It shows over an even backdrop too, under the look
    // of the layer and its content.
    float lit = 0.4 + 0.9 * pow(max(dot(normal, normalize(vec2(-0.5, -0.85))), 0.0), 3.0) +
        0.4 * pow(max(dot(normal, normalize(vec2(0.5, 0.85))), 0.0), 3.0);
    color += glass_chroma * lit * vec3(
        glass_fringe_line(-edge, glass_rim + glass_fringe),
        glass_fringe_line(-edge, glass_rim + 0.5 * glass_fringe),
        glass_fringe_line(-edge, glass_rim));
    float alpha = inside * effect_opacity;
    cogl_color_out = vec4(min(color, 1.0) * alpha, alpha);
`;

// The specular rim, drawn over the look of the layer.
const RIM = `
    vec2 half_size = effect_size * 0.5;
    vec2 position = cogl_tex_coord0_in.st * effect_size - half_size;
    float edge = effect_edge(position, half_size);
    float aa = max(fwidth(edge) * 0.5, 0.5);
    float inside = 1.0 - smoothstep(-aa, aa, edge);
    vec2 normal = effect_normal(position, half_size);
    float rim = inside * (1.0 - smoothstep(0.0, glass_rim, -edge));
    float light = 0.9 * pow(max(dot(normal, normalize(vec2(-0.5, -0.85))), 0.0), 3.0) +
        0.4 * pow(max(dot(normal, normalize(vec2(0.5, 0.85))), 0.0), 3.0);
    float alpha = rim * light * effect_opacity;
    cogl_color_out = vec4(vec3(alpha), alpha);
`;

export default Object.freeze({
    id: 'liquid-glass',
    // Also names the retired taskbar-glass-* option keys that
    // legacyHighlightEffect.js migrates, so it stays 'glass'.
    name: 'glass',
    title: N_('Glass'),
    description: N_('Glass bends what is behind the highlight at its edge'),
    options: Object.freeze([
        // Caps the band at the edge that bends, in framebuffer pixels.
        Object.freeze({name: 'refractionWidth', title: N_('Refraction width'),
            subtitle: N_('Width of the band at the edge that bends what is behind'),
            kind: 'int', lower: 4, upper: 96, unit: 'px', default: DEFAULT_REFRACTION_WIDTH}),
        // How far the colours split at the edge, in percent.
        Object.freeze({name: 'chromaticAberration', title: N_('Chromatic aberration'),
            subtitle: N_('How far the colors split at the edge'),
            kind: 'int', lower: 0, upper: 100, unit: '%', default: DEFAULT_CHROMATIC_ABERRATION}),
    ]),
    needs: Object.freeze({backdrop: true}),
    declarations: DECLARATIONS,
    material: MATERIAL,
    rim: RIM,

    // In framebuffer pixels, from the smaller side of the shape. The
    // refraction width scales the share of the smaller side the band takes
    // (0.4 at the default 28) and caps it, and past the default it raises
    // the cap of the bend with it.
    metrics({side, blurRadius, options}) {
        const width = options.refractionWidth;
        const bend = Math.min(Math.max(side * 0.28, 3),
            MAX_BEND * Math.max(width / DEFAULT_REFRACTION_WIDTH, 1));
        const blur = Math.min(blurRadius / 4, MAX_BLUR);
        const share = BAND_SHARE * width / DEFAULT_REFRACTION_WIDTH;
        const chroma = options.chromaticAberration / 100;
        return {
            bend,
            band: Math.min(Math.max(side * share, Math.min(5, width)), width),
            blur,
            dispersion: MAX_DISPERSION * chroma,
            fringe: MAX_FRINGE * chroma,
            margin: Math.ceil(bend * (1 + MAX_DISPERSION * chroma) + blur + 2),
        };
    },

    // In layer pixels: scale is framebuffer pixels per layer pixel.
    uniforms({metrics, scale, options}) {
        return {
            glass_bend: [metrics.bend / scale],
            glass_band: [metrics.band / scale],
            glass_dispersion: [metrics.dispersion],
            glass_blur: [metrics.blur / scale],
            glass_rim: [1.5 / scale],
            glass_fringe: [metrics.fringe / scale],
            glass_chroma: [options.chromaticAberration / 100],
        };
    },
});
