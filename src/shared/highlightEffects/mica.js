// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The Mica hover and focus effect: a Windows 11 Mica material below the
// look of a highlight layer. The base (highlightEffectPaint.js) draws the
// desktop wallpaper behind the layer into a texture without copying the
// windows over it; Mica heavily blurs that wallpaper, softens its
// saturation toward its luminance and blends it under the layer's own
// style tint with a subtle top-edge sheen.

const N_ = text => text;

// Default tint strength in percent and maximum opacity of the Mica
// material below the layer's own look.
const DEFAULT_TINT_STRENGTH = 50;
const MAX_TINT_ALPHA = 0.8;
// Default blur radius of the desktop wallpaper, in framebuffer pixels.
const DEFAULT_WALLPAPER_BLUR = 24;

const DECLARATIONS = `
    uniform float mica_tint;
    uniform float mica_blur;

    vec4 mica_sample(vec2 point) {
        vec2 uv = clamp(point * effect_wallpaper_map.xy + effect_wallpaper_map.zw, vec2(0.0), vec2(1.0));
        return texture2D(cogl_sampler1, uv);
    }

    // 9-tap two-ring blur with precomputed offsets (no trig in the fragment
    // shader). Weighting each tap by its alpha ignores any cleared
    // transparent area outside a monitor edge.
    vec3 mica_wallpaper(vec2 point) {
        vec4 center = mica_sample(point);
        if (mica_blur < 0.5)
            return center.a > 1e-4 ? center.rgb / center.a : center.rgb;
        float r1 = mica_blur * 0.38;
        float r2 = mica_blur;
        vec4 s1 = mica_sample(point + vec2( r1,  r1));
        vec4 s2 = mica_sample(point + vec2(-r1,  r1));
        vec4 s3 = mica_sample(point + vec2( r1, -r1));
        vec4 s4 = mica_sample(point + vec2(-r1, -r1));
        vec4 s5 = mica_sample(point + vec2( r2, 0.0));
        vec4 s6 = mica_sample(point + vec2(-r2, 0.0));
        vec4 s7 = mica_sample(point + vec2(0.0,  r2));
        vec4 s8 = mica_sample(point + vec2(0.0, -r2));
        vec3 sum = center.rgb * 1.4 + (s1.rgb + s2.rgb + s3.rgb + s4.rgb) +
            (s5.rgb + s6.rgb + s7.rgb + s8.rgb) * 0.65;
        float weight = center.a * 1.4 + (s1.a + s2.a + s3.a + s4.a) +
            (s5.a + s6.a + s7.a + s8.a) * 0.65;
        return sum / max(weight, 1e-4);
    }
`;

const MATERIAL = `
    vec2 half_size = effect_size * 0.5;
    vec2 point = cogl_tex_coord0_in.st * effect_size;
    vec2 position = point - half_size;
    float edge = effect_edge(position, half_size);
    float aa = max(fwidth(edge) * 0.5, 0.5);
    float inside = 1.0 - smoothstep(-aa, aa, edge);
    vec3 wallpaper = mica_wallpaper(point);
    float luma = dot(wallpaper, vec3(0.2126, 0.7152, 0.0722));
    vec3 color = mix(wallpaper, vec3(luma), 0.25);
    // Subtle top-down ambient sheen and inner top highlight typical of Mica.
    float v = clamp(point.y / max(effect_size.y, 1.0), 0.0, 1.0);
    float inner_edge = 1.0 - smoothstep(0.0, 1.5 / effect_scale, -edge);
    float top_sheen = inner_edge * clamp(1.0 - v * 2.5, 0.0, 1.0);
    color += vec3(0.05 * (1.0 - v) + 0.10 * top_sheen);
    float alpha = inside * effect_opacity * mica_tint;
    cogl_color_out = vec4(min(color, 1.0) * alpha, alpha);
`;

export default Object.freeze({
    id: 'mica',
    name: 'mica',
    title: N_('Mica'),
    description: N_('Mica tints the highlight with the blurred desktop wallpaper'),
    options: Object.freeze([
        Object.freeze({name: 'tintStrength', key: 'taskbar-mica-tint-strength',
            dockKey: 'dock-mica-tint-strength', title: N_('Tint strength'),
            subtitle: N_('How strongly the desktop wallpaper tints the highlight'),
            kind: 'int', lower: 0, upper: 100, unit: '%', default: DEFAULT_TINT_STRENGTH}),
        Object.freeze({name: 'wallpaperBlur', key: 'taskbar-mica-wallpaper-blur',
            dockKey: 'dock-mica-wallpaper-blur', title: N_('Wallpaper blur'),
            subtitle: N_('How softly the desktop wallpaper is blurred'),
            kind: 'int', lower: 0, upper: 48, unit: 'px', default: DEFAULT_WALLPAPER_BLUR}),
    ]),
    needs: Object.freeze({wallpaper: true}),
    declarations: DECLARATIONS,
    material: MATERIAL,

    // Keep margin 0 so the wallpaper offscreen texture and Clutter damage
    // volume stay tightly bounded to the highlight box.
    metrics({options}) {
        return {
            blur: options.wallpaperBlur,
            margin: 0,
        };
    },

    uniforms({metrics, scale, options}) {
        return {
            mica_tint: [options.tintStrength / 100 * MAX_TINT_ALPHA],
            mica_blur: [metrics.blur / scale],
        };
    },
});
