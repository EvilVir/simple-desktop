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
//
// With Follow the pointer the pane also gives way under the pointer, like a
// strong elastic sheet under a fingertip: a round dent that draws what is
// behind toward the pointer, most on its slope and not at all at its centre
// and past its reach. The rim of the shape holds the pane, so near it nothing
// is drawn in from outside, and the light of the rim falls on the slope. The
// GLSL of the dent is left out while the option is off.

import {followPointerOption} from './followPointer.js';
import {STRENGTH} from './strength.js';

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
// The dent reaches a share of the smaller side of the shape around the
// pointer, less and less of a large one: at most this many logical pixels.
const PRESS_SHARE = 1;
const MAX_PRESS_REACH = 140;
// Press depth at 100 %, against the reach. With the split of the colours and
// the hold of the rim below the picture starts to fold over at about 1.1.
const MAX_PRESS = 0.95;
// How far from the edge the rim holds the pane, against the reach.
const PRESS_HOLD = 0.7;
// How much further the red and less far the blue moves in the dent, at a
// Chromatic aberration of 100 %.
const PRESS_SPLIT = 0.15;
// The largest move in the dent, against its depth (at 1 / sqrt(7) of its reach).
const PRESS_PEAK = 0.238;
// The light and the shade on the steepest slope at 100 %.
const PRESS_LIGHT = 0.2;
const PRESS_SHADE = 0.15;

const DECLARATIONS = `
    uniform float glass_bend;
    uniform float glass_band;
    uniform float glass_reach;
    uniform float glass_dispersion;
    uniform float glass_blur;
    uniform float glass_rim;

    // The lens at a position: the outward direction it bends along in xy and
    // in z how far into the band the position is, 0 in the flat middle, 1 at
    // the edge. It rounds the corners as widely as the band, so it bends the
    // picture without a seam.
    vec3 glass_lens(vec2 position, vec2 half_size, float edge) {
        vec3 inside = effect_inside(position, half_size, edge, glass_band);
        return vec3(inside.xy, clamp(1.0 - inside.z / glass_band, 0.0, 1.0));
    }

    #ifdef EFFECT_FOLLOWS
    uniform float glass_press_reach;
    uniform float glass_press;

    // How far the pane under a position is pushed out from the pointer: 0 at
    // the pointer and, smoothly, from the reach on. The picture is read from
    // there, so it shows drawn in toward the pointer. Near an edge it moves
    // along that edge only, so nothing is read from past the layer.
    vec2 glass_dent(vec2 position, vec2 half_size) {
        vec2 from = (position + half_size - effect_pointer) / glass_press_reach;
        float fall = 1.0 - dot(from, from);
        if (fall <= 0.0)
            return vec2(0.0);
        vec2 dent = from * fall * fall * fall * glass_press * effect_touch;
        vec2 hold = min(vec2(glass_press_reach * ${PRESS_HOLD.toFixed(2)}), half_size);
        return dent * smoothstep(vec2(0.0), hold, half_size - abs(position));
    }

    // The picture in the dent. Its samples are those of effect_blurred,
    // spread over the split of the colours and over the stretch of backdrop
    // a pixel covers where the dent makes it smaller, so both start at the
    // reach without a ring.
    vec3 glass_dented(vec2 point, vec2 dent, float split) {
        float distance = length(dent);
        vec2 from = (point - effect_pointer) / glass_press_reach;
        float fall = max(1.0 - dot(from, from), 0.0);
        float squeeze = max(glass_press * effect_touch / glass_press_reach *
            fall * fall * (7.0 * fall - 6.0), 0.0);
        vec2 along = dent / max(distance, 1e-4) * squeeze / effect_scale;
        float apart = clamp(2.0 * distance * split * effect_scale, 0.0, 1.0);
        float count = glass_blur < 0.5 ? 8.0 : 13.0;
        vec3 total = vec3(0.0);
        vec3 color = vec3(0.0);
        for (int i = 0; i < 13; i++) {
            float index = float(i);
            if (index >= count)
                break;
            float hue = (mod(index * 5.0, count) + 0.5) / count * 2.0 - 1.0;
            vec3 weight = mix(vec3(1.0), max(1.0 - abs(hue - vec3(0.6, 0.0, -0.6)) / 0.7, 0.0), apart);
            vec2 target = point + dent * (1.0 + hue * split) + along * (fract(index * 0.618034 + 0.5) - 0.5);
            if (glass_blur >= 0.5 && i > 0) {
                float angle = (index - 1.0) * 2.39996;
                target += vec2(cos(angle), sin(angle)) * glass_blur * sqrt((index - 0.5) / 12.0);
            }
            color += weight * effect_sample(target);
            total += weight;
        }
        return color / total;
    }
    #endif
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
    #ifdef EFFECT_FOLLOWS
    vec2 dent = glass_dent(position, half_size);
    float dent_split = glass_dispersion * ${PRESS_SPLIT.toFixed(2)};
    if (lens.z < 0.5 && dent != vec2(0.0)) {
        color = glass_dented(point - lens.xy * bend, dent, dent_split);
    } else
    #endif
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
        #ifdef EFFECT_FOLLOWS
        apart = max(apart, clamp(2.0 * length(dent) * dent_split * effect_scale, 0.0, 1.0));
        #endif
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
            #ifdef EFFECT_FOLLOWS
            target += dent * (1.0 + hue * dent_split);
            #endif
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
    #ifdef EFFECT_FOLLOWS
    // The slope that faces the light of the rim is lit, the one against it
    // lies in the shade.
    vec2 slope = glass_dent(position, half_size) / max(glass_press * ${PRESS_PEAK.toFixed(3)}, 1e-4);
    float light_on_slope = dot(slope, normalize(vec2(0.5, 0.85))) * length(slope) *
        glass_press / (glass_press_reach * ${MAX_PRESS.toFixed(2)});
    float lit = max(light_on_slope, 0.0) * ${PRESS_LIGHT.toFixed(2)};
    float shade = max(-light_on_slope, 0.0) * ${PRESS_SHADE.toFixed(2)};
    cogl_color_out += vec4(vec3(lit), lit * 0.5 + shade) * inside * effect_opacity * (1.0 - cogl_color_out.a);
    #endif
`;

export default Object.freeze({
    id: 'liquid-glass',
    // Also names the retired taskbar-glass-* option keys that
    // legacyHighlightEffect.js migrates, so it stays 'glass'.
    name: 'glass',
    title: N_('Glass'),
    description: N_('Glass bends what is behind the highlight at its edge'),
    options: Object.freeze([
        STRENGTH,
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
        followPointerOption(N_('The glass gives way under the pointer, as if you pressed it'), false),
        Object.freeze({name: 'pressDepth', title: N_('Press depth'),
            subtitle: N_('How deep the pointer presses into the glass'),
            kind: 'int', lower: 0, upper: 100, unit: '%', default: 50, leftOut: true, under: 'followPointer'}),
    ]),
    needs: Object.freeze({backdrop: true, pointer: Object.freeze({held: true, touch: true})}),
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
        const pressReach = MAX_PRESS_REACH * unit * (1 - Math.exp(-PRESS_SHARE * side / (MAX_PRESS_REACH * unit)));
        return {
            band,
            bend: band * (MIN_BEND + (DEFAULT_BEND - MIN_BEND) * 2 * distortion),
            reach: side * MAX_REACH,
            blur,
            rim: RIM_WIDTH * unit,
            dispersion: MAX_DISPERSION * options.chromaticAberration / 100,
            pressReach: Math.max(pressReach, 1),
            press: pressReach * MAX_PRESS * options.pressDepth / 100,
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
            glass_press_reach: [metrics.pressReach / scale],
            glass_press: [metrics.press / scale],
        };
    },
});
