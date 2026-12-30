// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The GLSL every Hover and Focus Effect (highlightEffects/index.js) gets
// before its own declarations, by what it needs. All lengths are in layer
// pixels (the layer's own size, whatever its zoom or the monitor scale);
// effect_scale gives framebuffer pixels per layer pixel.
//
// Always:
//   effect_size, effect_radii (top left, top right, bottom right, bottom
//   left), effect_flat (top, right, bottom, left: 1 for a side without an
//   edge, as those of a bar on the edge of the screen), effect_opacity (paint opacity × fade), effect_strength (the fade,
//   0 at rest, 1 while hovered, pressed, focused or open),
//   effect_paint_opacity, effect_scale;
//   effect_edge(position, half_size): signed distance to the rounded shape
//   from position relative to its centre, negative inside;
//   effect_normal(position, half_size): the outward direction of the edge;
//   effect_inside(position, half_size, edge, reach): the same for a light
//   that runs up to reach pixels inside: its outward direction in xy and how
//   deep inside the edge the position is in z, along curves that stay round
//   in the corners where the band is wider than their radius.
// needs.backdrop (material pass only):
//   effect_sample(point), effect_blurred(point, radius): what is behind the
//   layer, read up to the margin of metrics past its shape.
// needs.pointer: effect_pointer, the pointer in layer pixels: far away while
//   it is past the reach or on no monitor, or held on the layer
//   (pointer.held). EFFECT_FOLLOWS is defined. An effect whose option to
//   follow the pointer is off gets the middle of the layer instead.
//   pointer.touch: effect_touch, 0 to 1, how far the pointer is on the layer:
//   it fades as the pointer enters and leaves.
// needs.clock: effect_time, seconds (wraps every hour); the base redraws
//   each frame while the effect shows and stops when it does not.
// needs.wallpaper: effect_wallpaper(point), the desktop background (not
//   the windows) under a point of the layer, also past its shape, blurred
//   by metrics().wallpaperBlur framebuffer pixels.

const BASE = `
    uniform vec2 effect_size;
    uniform vec4 effect_flat;
    uniform vec4 effect_radii;
    uniform float effect_opacity;
    uniform float effect_strength;
    uniform float effect_paint_opacity;
    uniform float effect_scale;
    uniform float effect_share;

    // Whether the side of the layer nearest to a position is flat: left or
    // right in x, top or bottom in y.
    vec2 effect_flat_sides(vec2 position) {
        return vec2(position.x < 0.0 ? effect_flat.w : effect_flat.y,
            position.y < 0.0 ? effect_flat.x : effect_flat.z);
    }

    float effect_edge(vec2 position, vec2 half_size) {
        float radius = position.y < 0.0
            ? (position.x < 0.0 ? effect_radii.x : effect_radii.y)
            : (position.x < 0.0 ? effect_radii.w : effect_radii.z);
        vec2 corner = abs(position) - half_size + vec2(radius);
        vec2 flat_sides = effect_flat_sides(position);
        if (flat_sides.x + flat_sides.y > 0.5) {
            // A flat side is as deep inside as the middle, up to where a
            // free side or a round corner begins.
            float middle = -min(half_size.x, half_size.y);
            if (radius < 0.5 && flat_sides.x * flat_sides.y > 0.5)
                return middle;
            corner += flat_sides * min(corner.yx, 0.0);
            return max(length(max(corner, 0.0)) + min(max(corner.x, corner.y), 0.0) - radius, middle);
        }
        return length(max(corner, 0.0)) + min(max(corner.x, corner.y), 0.0) - radius;
    }

    vec2 effect_normal(vec2 position, vec2 half_size) {
        vec2 step_x = vec2(0.5, 0.0);
        vec2 normal = vec2(
            effect_edge(position + step_x, half_size) - effect_edge(position - step_x, half_size),
            effect_edge(position + step_x.yx, half_size) - effect_edge(position - step_x.yx, half_size));
        normal /= max(length(normal), 1e-4);
        return normal;
    }

    // The distance to the edge has a crease along the diagonal of a corner,
    // further in than its radius: a band wider than the radius ended there
    // in a sharp corner. Here the depth follows curves that round the corner
    // as widely as the band.
    vec3 effect_inside(vec2 position, vec2 half_size, float edge, float reach) {
        float radius = position.y < 0.0
            ? (position.x < 0.0 ? effect_radii.x : effect_radii.y)
            : (position.x < 0.0 ? effect_radii.w : effect_radii.z);
        float extent = min(max(radius, reach), min(half_size.x, half_size.y));
        vec2 inset = max(half_size - abs(position), effect_flat_sides(position) * min(half_size.x, half_size.y));
        if (min(inset.x, inset.y) >= extent)
            return vec3(0.0, 0.0, min(inset.x, inset.y));
        // The curve |x|^power + |y|^power = 1 that meets a corner of the
        // radius on its diagonal; a circle for a radius as wide as the band.
        float power = -0.693147 / log(1.0 - 0.292893 * clamp(radius / extent, 0.25, 1.0));
        vec2 near = max(1.0 - inset / extent, 0.0);
        float curve = pow(max(pow(near.x, power) + pow(near.y, power), 1e-9), 1.0 / power);
        vec2 slope = vec2(pow(near.x, power - 1.0), pow(near.y, power - 1.0)) *
            vec2(position.x < 0.0 ? -1.0 : 1.0, position.y < 0.0 ? -1.0 : 1.0);
        slope /= max(length(slope), 1e-9);
        // Close to the edge the curves follow the edge itself.
        float inner = smoothstep(0.0, max(radius, 1.0), -edge);
        float depth = mix(-edge, extent * (1.0 - curve), inner);
        vec2 direction = mix(effect_normal(position, half_size), slope, inner);
        return vec3(direction / max(length(direction), 1e-4), depth);
    }
`;

const BACKDROP = `
    uniform vec2 effect_texture_size;
    uniform vec4 effect_texture_bounds;
    uniform vec2 effect_origin;

    vec3 effect_sample(vec2 point) {
        vec2 position = clamp(point + effect_origin, effect_texture_bounds.xy, effect_texture_bounds.zw);
        return texture2D(cogl_sampler0, position / effect_texture_size).rgb;
    }

    vec3 effect_blurred(vec2 point, float radius) {
        if (radius < 0.5)
            return effect_sample(point);
        vec3 sum = effect_sample(point);
        for (int i = 0; i < 12; i++) {
            float angle = float(i) * 2.39996;
            float distance = radius * sqrt((float(i) + 0.5) / 12.0);
            sum += effect_sample(point + vec2(cos(angle), sin(angle)) * distance);
        }
        return sum / 13.0;
    }
`;

const POINTER = `
    #define EFFECT_FOLLOWS
    uniform vec2 effect_pointer;
`;

const TOUCH = `
    uniform float effect_touch;
`;

const NO_POINTER = `
    #define effect_pointer (effect_size * 0.5)
`;

const CLOCK = `
    uniform float effect_time;
`;

const WALLPAPER = `
    uniform vec4 effect_wallpaper_map;

    vec3 effect_wallpaper(vec2 point) {
        vec2 uv = clamp(point * effect_wallpaper_map.xy + effect_wallpaper_map.zw, vec2(0.0), vec2(1.0));
        return texture2D(cogl_sampler1, uv).rgb;
    }
`;

// The texture layer of the wallpaper; layer 0 holds the backdrop copy.
export const WALLPAPER_LAYER = 1;

// The pass of an effect that draws both its passes over the look of its layer,
// in one, so that the Strength fades the two as the one picture they make.
export function lightPass({material, rim}) {
    return `
    {${material}}
    vec4 effect_below = cogl_color_out;
    {${rim}}
    cogl_color_out += effect_below * (1.0 - cogl_color_out.a);
`;
}

// Ends each pass: the Strength of the effect fades all it drew, premultiplied.
export const EFFECT_SHARE = `
    cogl_color_out *= effect_share;
`;

// Draws the background of the style over a material in its Blend mode
// (backgroundBlend.js:BLEND_MODES by number, 0 for none), as the compositing
// specification of the W3C mixes a color over a translucent one. The fill of
// the layer is transparent then.
export const EFFECT_TINT_DECLARATIONS = `
    uniform float effect_tint_mode;
    uniform vec4 effect_tint_start;
    uniform vec4 effect_tint_end;
    uniform vec2 effect_tint_direction;
    uniform float effect_tint_midpoint;

    float effect_luminance(vec3 color) {
        return dot(color, vec3(0.3, 0.59, 0.11));
    }

    // The color with another luminance, kept within what can be shown.
    vec3 effect_with_luminance(vec3 color, float luminance) {
        color += luminance - effect_luminance(color);
        float low = min(color.r, min(color.g, color.b));
        float high = max(color.r, max(color.g, color.b));
        if (low < 0.0)
            color = luminance + (color - luminance) * luminance / max(luminance - low, 1e-5);
        if (high > 1.0)
            color = luminance + (color - luminance) * (1.0 - luminance) / max(high - luminance, 1e-5);
        return color;
    }

    vec3 effect_mixed(vec3 below, vec3 tint) {
        if (effect_tint_mode < 1.5)
            return below * tint;
        if (effect_tint_mode < 2.5)
            return below + tint - below * tint;
        if (effect_tint_mode < 3.5)
            return mix(2.0 * below * tint, 1.0 - 2.0 * (1.0 - below) * (1.0 - tint), step(0.5, below));
        if (effect_tint_mode < 4.5) {
            vec3 curve = mix(((16.0 * below - 12.0) * below + 4.0) * below, sqrt(below), step(0.25, below));
            return mix(below - (1.0 - 2.0 * tint) * below * (1.0 - below),
                below + (2.0 * tint - 1.0) * (curve - below), step(0.5, tint));
        }
        if (effect_tint_mode < 5.5)
            return min(below / max(1.0 - tint, 1e-5), 1.0);
        if (effect_tint_mode < 6.5)
            return 1.0 - min((1.0 - below) / max(tint, 1e-5), 1.0);
        if (effect_tint_mode < 7.5)
            return effect_with_luminance(below, effect_luminance(tint));
        return effect_with_luminance(tint, effect_luminance(below));
    }
`;

export const EFFECT_TINT = `
    if (effect_tint_mode > 0.5) {
        vec2 tint_position = (cogl_tex_coord0_in.st - 0.5) * effect_size;
        float tint_edge = effect_edge(tint_position, effect_size * 0.5);
        float tint_aa = max(fwidth(tint_edge) * 0.5, 0.5);
        // How much of the pixel the material covered, at least a trace.
        float tinted = max((1.0 - smoothstep(-tint_aa, tint_aa, tint_edge)) * effect_opacity, 1e-4);
        // The gradient of gradientPaint.js.
        float t = clamp(0.5 + dot(tint_position, effect_tint_direction) /
            dot(effect_size, abs(effect_tint_direction)), 0.0, 1.0);
        vec4 tint = mix(effect_tint_start, effect_tint_end, t < effect_tint_midpoint
            ? 0.5 * t / effect_tint_midpoint
            : 0.5 + 0.5 * (t - effect_tint_midpoint) / (1.0 - effect_tint_midpoint));
        vec4 below = cogl_color_out / tinted;
        vec3 mixed = effect_mixed(clamp(below.rgb / max(below.a, 1e-4), 0.0, 1.0), tint.rgb);
        cogl_color_out = tinted * vec4(
            tint.a * (mix(tint.rgb, mixed, below.a)) + (1.0 - tint.a) * below.rgb,
            tint.a + below.a - tint.a * below.a);
    }
`;

export function effectGlsl(needs) {
    return BASE +
        (needs.backdrop ? BACKDROP : '') +
        (needs.pointer ? POINTER : NO_POINTER) +
        (needs.pointer?.touch ? TOUCH : '') +
        (needs.clock ? CLOCK : '') +
        (needs.wallpaper ? WALLPAPER : '');
}
