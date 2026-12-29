// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The Glass hover and focus effect: a Liquid Glass material below the look
// of a highlight layer. The base (highlightEffectPaint.js) copies the
// backdrop below the layer; Glass draws it back through the rounded shape of
// the layer as a thick lens with a flat top does: clear and straight in the
// middle, and in a band along the edge read from further inside the shape,
// more and more toward the edge. What lies in the band stretches toward the
// edge and shows a second time, mirrored, right at it. The colours split in
// the last pixels, where the light bends most; nothing is added to them, so
// an even backdrop stays even. The layer's own look paints over it, and a
// thin specular rim lit from the top left goes on top (before the content of
// a layer with children).

const N_ = text => text;

const DEFAULT_REFRACTION_WIDTH = 28;
const DEFAULT_DISTORTION = 50;
const DEFAULT_CHROMATIC_ABERRATION = 50;
// The band is as wide as Refraction width, but takes at most a share of the
// smaller side of the shape, so a clear middle remains: a quarter at the
// default width, near MAX_BAND_SHARE at the widest.
const MAX_BAND_SHARE = 0.46;
const BAND_SHARE_RATE = 0.028;
// How far the picture at the very edge is taken from inside, in widths of
// the band. No Distortion bends as far as Glass did before the option (18 px
// in a band of 28), 50 % as far as the glass of iOS, where the outer half of
// the band is the mirror image.
const MIN_BEND = 18 / 28;
const DEFAULT_BEND = 48 / 28;
// Past the default the band widens too, up to this at 100 %.
const MAX_BAND_GROWTH = 1.25;
// Nothing is read from further inside than this share of the smaller side.
const MAX_REACH = 0.9;
// Chromatic aberration at 100 %: how much further the red and less far the
// blue bends at the edge.
const MAX_DISPERSION = 1;
const MAX_BLUR = 8;
const RIM_WIDTH = 1.25;

const DECLARATIONS = `
    uniform float glass_bend;
    uniform float glass_band;
    uniform float glass_reach;
    uniform float glass_dispersion;
    uniform float glass_blur;
    uniform float glass_rim;

    // The lens at a position: the outward direction it bends along in xy and
    // in z how far into the band the position is, 0 in the flat middle, 1 at
    // the edge. The distance to the edge has a crease along the diagonal of
    // a corner, further in than its radius; there the lens follows curves
    // that round the corner as widely as the band, so it bends the picture
    // without a seam.
    vec3 glass_lens(vec2 position, vec2 half_size, float edge) {
        float radius = position.y < 0.0
            ? (position.x < 0.0 ? effect_radii.x : effect_radii.y)
            : (position.x < 0.0 ? effect_radii.w : effect_radii.z);
        float extent = min(max(radius, glass_band), min(half_size.x, half_size.y));
        vec2 inset = half_size - abs(position);
        if (min(inset.x, inset.y) >= extent)
            return vec3(0.0);
        // The curve |x|^power + |y|^power = 1 that meets a corner of the
        // radius on its diagonal; a circle for a radius as wide as the band.
        float power = -0.693147 / log(1.0 - 0.292893 * clamp(radius / extent, 0.25, 1.0));
        vec2 near = max(1.0 - inset / extent, 0.0);
        float curve = pow(max(pow(near.x, power) + pow(near.y, power), 1e-9), 1.0 / power);
        vec2 slope = vec2(pow(near.x, power - 1.0), pow(near.y, power - 1.0)) *
            vec2(position.x < 0.0 ? -1.0 : 1.0, position.y < 0.0 ? -1.0 : 1.0);
        slope /= max(length(slope), 1e-9);
        // Close to the edge the lens follows the edge itself.
        float inner = smoothstep(0.0, max(radius, 1.0), -edge);
        float distance = mix(-edge, extent * (1.0 - curve), inner);
        vec2 direction = mix(effect_normal(position, half_size), slope, inner);
        return vec3(direction / max(length(direction), 1e-4), clamp(1.0 - distance / glass_band, 0.0, 1.0));
    }
`;

const MATERIAL = `
    vec2 half_size = effect_size * 0.5;
    vec2 point = cogl_tex_coord0_in.st * effect_size;
    vec2 position = point - half_size;
    float edge = effect_edge(position, half_size);
    float aa = max(fwidth(edge) * 0.5, 0.5);
    float inside = 1.0 - smoothstep(-aa, aa, edge);
    vec3 lens = glass_lens(position, half_size, edge);
    // The slope of a circular profile bends the light.
    float flatness = sqrt(max(1.0 - lens.z * lens.z, 0.0));
    float bend = glass_bend * (1.0 - flatness);
    vec3 color;
    if (lens.z < 0.5) {
        color = effect_blurred(point - lens.xy * bend, glass_blur);
    } else {
        // Toward the edge each pixel shows a longer and longer stretch of
        // the backdrop, and each colour another one: the samples spread
        // over both, and over the blur of the style.
        float split = glass_dispersion * pow(lens.z, 8.0);
        float stretch = min(abs(1.0 - glass_bend / glass_band * lens.z / max(flatness, 0.01)), 8.0) / effect_scale;
        float count = glass_blur < 0.5 ? 8.0 : 13.0;
        // Colours that move less apart than the samples lie stay together,
        // or each would show another part of a sharp line.
        float apart = clamp(2.0 * bend * split / max(stretch, 0.01), 0.0, 1.0);
        vec3 total = vec3(0.0);
        color = vec3(0.0);
        for (int i = 0; i < 13; i++) {
            float index = float(i);
            if (index >= count)
                break;
            float hue = (index + 0.5) / count * 2.0 - 1.0;
            vec3 weight = mix(vec3(1.0), max(1.0 - abs(hue - vec3(0.6, 0.0, -0.6)) / 0.7, 0.0), apart);
            float shift = clamp(bend * (1.0 + hue * split) +
                (fract(index * 0.618034 + 0.5) - 0.5) * stretch, 0.0, glass_reach);
            vec2 target = point - lens.xy * shift;
            if (glass_blur >= 0.5) {
                float angle = index * 2.39996;
                target += vec2(cos(angle), sin(angle)) * glass_blur *
                    sqrt(fract(index * 0.381966 + 0.25));
            }
            color += weight * effect_sample(target);
            total += weight;
        }
        color /= total;
    }
    float alpha = inside * effect_opacity;
    cogl_color_out = vec4(color * alpha, alpha);
`;

// The specular rim, drawn over the look of the layer: light that adds to
// what is below, so it keeps some of its colour.
const RIM = `
    vec2 half_size = effect_size * 0.5;
    vec2 position = cogl_tex_coord0_in.st * effect_size - half_size;
    float edge = effect_edge(position, half_size);
    float aa = max(fwidth(edge) * 0.5, 0.5);
    float inside = 1.0 - smoothstep(-aa, aa, edge);
    vec2 normal = effect_normal(position, half_size);
    float rim = inside * (1.0 - smoothstep(0.0, glass_rim, -edge));
    float facing = dot(normal, normalize(vec2(-0.5, -0.85)));
    float light = 0.12 + 0.43 * pow(max(facing, 0.0), 2.0) + 0.28 * pow(max(-facing, 0.0), 2.0);
    float alpha = rim * light * effect_opacity;
    cogl_color_out = vec4(vec3(alpha), alpha * 0.5);
`;

export default Object.freeze({
    id: 'liquid-glass',
    // Also names the retired taskbar-glass-* option keys that
    // legacyHighlightEffect.js migrates, so it stays 'glass'.
    name: 'glass',
    title: N_('Glass'),
    description: N_('Glass bends what is behind the highlight at its edge'),
    options: Object.freeze([
        // The widest band at the edge that bends, in logical pixels.
        Object.freeze({name: 'refractionWidth', title: N_('Refraction width'),
            subtitle: N_('Width of the band at the edge that bends what is behind'),
            kind: 'int', lower: 4, upper: 96, unit: 'px', default: DEFAULT_REFRACTION_WIDTH}),
        Object.freeze({name: 'distortion', title: N_('Distortion'),
            subtitle: N_('How strongly the edge bends what is behind'),
            kind: 'int', lower: 0, upper: 100, unit: '%', default: DEFAULT_DISTORTION}),
        // How far the colours split at the edge, in percent.
        Object.freeze({name: 'chromaticAberration', title: N_('Chromatic aberration'),
            subtitle: N_('How far the colors split at the edge'),
            kind: 'int', lower: 0, upper: 100, unit: '%', default: DEFAULT_CHROMATIC_ABERRATION}),
    ]),
    needs: Object.freeze({backdrop: true}),
    // Under the painted gradient of every layer, as under a plain fill.
    underFill: true,
    declarations: DECLARATIONS,
    material: MATERIAL,
    rim: RIM,

    // In framebuffer pixels, from the smaller side of the shape; unit is
    // framebuffer pixels per logical pixel. The picture comes from inside
    // the shape, so the margin only holds the blur and the linear reads.
    metrics({side, unit, blurRadius, options}) {
        const width = options.refractionWidth;
        const distortion = options.distortion / 100;
        const share = MAX_BAND_SHARE * (1 - Math.exp(-BAND_SHARE_RATE * width));
        const growth = 1 + (MAX_BAND_GROWTH - 1) * Math.max(2 * distortion - 1, 0);
        const band = Math.max(Math.min(Math.min(side * share, width * unit) * growth, side * MAX_BAND_SHARE), 0.5);
        const blur = Math.min(blurRadius / 4, MAX_BLUR) * unit;
        return {
            band,
            bend: band * (MIN_BEND + (DEFAULT_BEND - MIN_BEND) * 2 * distortion),
            reach: side * MAX_REACH,
            blur,
            rim: RIM_WIDTH * unit,
            dispersion: MAX_DISPERSION * options.chromaticAberration / 100,
            margin: Math.ceil(blur + 2),
        };
    },

    // In layer pixels: scale is framebuffer pixels per layer pixel.
    uniforms({metrics, scale}) {
        return {
            glass_bend: [metrics.bend / scale],
            glass_band: [metrics.band / scale],
            glass_reach: [metrics.reach / scale],
            glass_dispersion: [metrics.dispersion],
            glass_blur: [metrics.blur / scale],
            glass_rim: [metrics.rim / scale],
        };
    },
});
