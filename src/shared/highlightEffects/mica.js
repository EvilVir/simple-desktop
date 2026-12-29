// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The Mica hover and focus effect: a Windows 11 Mica material below the
// look of a highlight layer. The base (highlightEffectSources.js) gives the
// desktop wallpaper behind the layer, without the windows over it, blurred
// by Wallpaper blur; Mica softens its saturation toward its luminance and
// blends it under the layer's own style tint with a subtle top-edge sheen.

const N_ = text => text;

// Default tint strength in percent and maximum opacity of the Mica
// material below the layer's own look.
const DEFAULT_TINT_STRENGTH = 50;
const MAX_TINT_ALPHA = 0.8;
// Default blur of the desktop wallpaper, in framebuffer pixels (two
// standard deviations of a Gaussian).
const DEFAULT_WALLPAPER_BLUR = 24;

const DECLARATIONS = `
    uniform float mica_tint;
`;

const MATERIAL = `
    vec2 half_size = effect_size * 0.5;
    vec2 point = cogl_tex_coord0_in.st * effect_size;
    vec2 position = point - half_size;
    float edge = effect_edge(position, half_size);
    float aa = max(fwidth(edge) * 0.5, 0.5);
    float inside = 1.0 - smoothstep(-aa, aa, edge);
    vec3 wallpaper = effect_wallpaper(point);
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
        Object.freeze({name: 'tintStrength', title: N_('Tint strength'),
            subtitle: N_('How strongly the desktop wallpaper tints the highlight'),
            kind: 'int', lower: 0, upper: 100, unit: '%', default: DEFAULT_TINT_STRENGTH}),
        Object.freeze({name: 'wallpaperBlur', title: N_('Wallpaper blur'),
            subtitle: N_('How softly the desktop wallpaper is blurred'),
            kind: 'int', lower: 0, upper: 200, unit: 'px', default: DEFAULT_WALLPAPER_BLUR}),
    ]),
    needs: Object.freeze({wallpaper: true}),
    declarations: DECLARATIONS,
    material: MATERIAL,

    // No backdrop copy, so no margin: the paint volume stays the shape.
    metrics({options}) {
        return {
            wallpaperBlur: options.wallpaperBlur,
            margin: 0,
        };
    },

    // How much of what is below it an even material covers, 0 to 1
    // (index.js:effectCoverage).
    coverage(options) {
        return options.tintStrength / 100 * MAX_TINT_ALPHA;
    },

    uniforms({options}) {
        return {
            mica_tint: [this.coverage(options)],
        };
    },
});
