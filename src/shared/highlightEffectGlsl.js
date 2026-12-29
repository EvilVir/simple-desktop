// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The GLSL every Hover and Focus Effect (highlightEffects/index.js) gets
// before its own declarations, by what it needs. All lengths are in layer
// pixels (the layer's own size, whatever its zoom or the monitor scale);
// effect_scale gives framebuffer pixels per layer pixel.
//
// Always:
//   effect_size, effect_radii (top left, top right, bottom right, bottom
//   left), effect_opacity (paint opacity × fade), effect_strength (the fade,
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
// needs.pointer: effect_pointer, the pointer in layer pixels (far away
//   while it is on no monitor).
// needs.clock: effect_time, seconds (wraps every hour); the base redraws
//   each frame while the effect shows and stops when it does not.
// needs.wallpaper: effect_wallpaper(point), the desktop background (not
//   the windows) under a point of the layer, also past its shape, blurred
//   by metrics().wallpaperBlur framebuffer pixels.

const BASE = `
    uniform vec2 effect_size;
    uniform vec4 effect_radii;
    uniform float effect_opacity;
    uniform float effect_strength;
    uniform float effect_paint_opacity;
    uniform float effect_scale;

    float effect_edge(vec2 position, vec2 half_size) {
        float radius = position.y < 0.0
            ? (position.x < 0.0 ? effect_radii.x : effect_radii.y)
            : (position.x < 0.0 ? effect_radii.w : effect_radii.z);
        vec2 corner = abs(position) - half_size + vec2(radius);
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
        vec2 inset = half_size - abs(position);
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
    uniform vec2 effect_pointer;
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

// The material of an effect under a gradient whose ends have different
// alphas, on a background its Transparency fades: at each pixel it shows as
// layerFade.js:fadedLayerOpacity gives for the alpha the gradient
// (gradientPaint.js) has there.
export const FILL_FADE_DECLARATIONS = `
    uniform float effect_fade_over;
    uniform vec2 effect_fade_alphas;
    uniform vec2 effect_fade_direction;
    uniform float effect_fade_midpoint;

    float effect_fill_fade(vec2 position) {
        float t = clamp(0.5 + dot(position, effect_fade_direction) /
            dot(effect_size, abs(effect_fade_direction)), 0.0, 1.0);
        float blend = t < effect_fade_midpoint
            ? 0.5 * t / effect_fade_midpoint
            : 0.5 + 0.5 * (t - effect_fade_midpoint) / (1.0 - effect_fade_midpoint);
        float covered = mix(effect_fade_alphas.x, effect_fade_alphas.y, blend);
        return effect_fade_over * (1.0 - covered) / max(1.0 - effect_fade_over * covered, 1e-4);
    }
`;
export const FILL_FADE = `
    cogl_color_out *= effect_fill_fade((cogl_tex_coord0_in.st - 0.5) * effect_size);
`;

// The texture layer of the wallpaper; layer 0 holds the backdrop copy.
export const WALLPAPER_LAYER = 1;

export function effectGlsl(needs) {
    return BASE +
        (needs.backdrop ? BACKDROP : '') +
        (needs.pointer ? POINTER : '') +
        (needs.clock ? CLOCK : '') +
        (needs.wallpaper ? WALLPAPER : '');
}
