// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GObject from 'gi://GObject';
import Shell from 'gi://Shell';

import * as Config from 'resource:///org/gnome/shell/misc/config.js';

const SHELL_VERSION = parseInt(Config.PACKAGE_VERSION);
const DECLARATIONS = 'uniform vec3 preview_shape;';
const CLIP_FRAGMENT = `
    // Clutter pads the offscreen texture by two units before and one after the allocation.
    vec2 preview_size = preview_shape.xy;
    vec2 position = cogl_tex_coord0_in.st * (preview_size + 3.0) - 2.0;
    vec2 half_size = preview_size * 0.5;
    float radius = min(preview_shape.z, min(half_size.x, half_size.y));
    vec2 corner = abs(position - half_size) - (half_size - radius);
    float distance_to_edge = length(max(corner, 0.0)) - radius;
    float antialias = max(fwidth(distance_to_edge) * 0.5, 0.01);
    cogl_color_out *= 1.0 - smoothstep(-antialias, antialias, distance_to_edge);
`;

const PreviewThumbnailClip = SHELL_VERSION >= 51
    ? GObject.registerClass(class PreviewThumbnailClip extends Clutter.ShaderEffect {
        vfunc_get_static_snippet() {
            return Cogl.Snippet.new(Cogl.SnippetHook.FRAGMENT, DECLARATIONS, CLIP_FRAGMENT);
        }
    })
    : GObject.registerClass(class PreviewThumbnailClip extends Shell.GLSLEffect {
        vfunc_build_pipeline() {
            this.add_glsl_snippet(Cogl.SnippetHook.FRAGMENT, DECLARATIONS, CLIP_FRAGMENT, false);
        }
    });

export function clipPreviewThumbnail(thumbnail, width, height, radius) {
    const effect = new PreviewThumbnailClip();
    const uniform = SHELL_VERSION >= 51
        ? 'preview_shape'
        : effect.get_uniform_location('preview_shape');
    effect.set_uniform_float(uniform, 3, [width, height, radius]);
    thumbnail.add_effect_with_name('simple-taskbar-preview-round-clip', effect);
}
