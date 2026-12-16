// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Graphene from 'gi://Graphene';
import St from 'gi://St';

import {iconShadowCss, shadowOffset, textShadowCss} from './styleEffects.js';

// Paints the shadow and the glow of a style (see styleEffects.js) around and
// inside the rounded shape of an actor's theme node. The shadow is painted
// below the actor and only outside the shape; the glow above it and only
// inside. Each is a solid outline of its size along the edge, then a blur
// of its spread that fades it out.

const EFFECT_NAME = 'simple-taskbar-style-effects';
const CORNERS = [St.Corner.TOPLEFT, St.Corner.TOPRIGHT, St.Corner.BOTTOMRIGHT, St.Corner.BOTTOMLEFT];
const DECLARATIONS = `
    uniform vec2 effect_rect;
    uniform vec2 effect_size;
    uniform vec2 effect_origin;
    uniform vec4 effect_radii;
    uniform vec4 effect_color;
    uniform float effect_width;
    uniform float effect_blur;
    uniform vec2 effect_offset;
    uniform float effect_inside;
    uniform float effect_opacity;

    float effect_edge(vec2 position, vec2 half_size) {
        float radius = position.y < 0.0
            ? (position.x < 0.0 ? effect_radii.x : effect_radii.y)
            : (position.x < 0.0 ? effect_radii.w : effect_radii.z);
        vec2 corner = abs(position) - half_size + vec2(radius);
        return length(max(corner, 0.0)) + min(max(corner.x, corner.y), 0.0) - radius;
    }
`;
const FRAGMENT = `
    vec2 half_size = effect_size * 0.5;
    vec2 position = effect_origin + cogl_tex_coord0_in.st * effect_rect - half_size;
    float edge = effect_edge(position, half_size);
    float aa = max(fwidth(edge) * 0.5, 0.5);
    float blur = max(effect_blur, aa);
    float alpha;
    if (effect_inside > 0.5) {
        float inside = 1.0 - smoothstep(-aa, aa, edge);
        alpha = inside * (1.0 - smoothstep(effect_width, effect_width + blur, -edge));
    } else {
        float outside = smoothstep(-aa, aa, edge);
        float shadow_edge = effect_edge(position - effect_offset, half_size);
        float falloff = 1.0 - smoothstep(effect_width, effect_width + blur, shadow_edge);
        alpha = outside * falloff * falloff;
    }
    alpha *= effect_color.a * effect_opacity;
    cogl_color_out = vec4(effect_color.rgb * alpha, alpha);
`;

let template = null;

function createPipeline() {
    const context = (global.stage.context?.get_backend() ?? global.backend).get_cogl_context();
    const pipeline = Cogl.Pipeline.new(context);
    pipeline.set_blend('RGBA = ADD (SRC_COLOR, DST_COLOR * (1-SRC_COLOR[A]))');
    pipeline.set_layer_texture(0, Cogl.Texture2D.new_from_data(
        context, 1, 1, Cogl.PixelFormat.RGBA_8888_PRE, 4, new Uint8Array([255, 255, 255, 255])));
    pipeline.add_snippet(Cogl.Snippet.new(Cogl.SnippetHook.FRAGMENT, DECLARATIONS, FRAGMENT));
    return pipeline;
}

function uniforms(pipeline, values) {
    for (const [name, value] of Object.entries(values))
        pipeline.set_uniform_float(pipeline.get_uniform_location(name), value.length, 1, value);
}

function themeScale() {
    return St.ThemeContext.get_for_stage(global.stage).scale_factor;
}

class StyleEffect extends Clutter.Effect {
    static {
        GObject.registerClass(this);
    }

    sync(shadow, glow, shape) {
        this._shadow = shadow;
        this._shadowOffset = shadow ? shadowOffset(shadow) : [0, 0];
        this._glow = glow;
        this._shape = shape;
        // The paint volume grows and shrinks with the shadow.
        this.get_actor()?.queue_redraw();
        this.queue_repaint();
    }

    // How far the shadow reaches past the shape, in actor pixels.
    _reach() {
        const shadow = this._shadow;
        if (!shadow)
            return 0;
        const [x, y] = this._shadowOffset;
        return (shadow.size + shadow.spread + Math.max(Math.abs(x), Math.abs(y))) * themeScale();
    }

    vfunc_modify_paint_volume(volume) {
        const reach = this._reach();
        if (reach > 0) {
            const origin = volume.get_origin();
            origin.x -= reach;
            origin.y -= reach;
            volume.set_origin(origin);
            volume.set_width(volume.get_width() + 2 * reach);
            volume.set_height(volume.get_height() + 2 * reach);
        }
        return true;
    }

    // The box the effect follows, in the coordinates of the actor: its own,
    // or that of the child it takes the shape of, as the child shows after
    // its scale and translation (a highlight drawn at the hover zoom's scale
    // shows scaled down). The scale also applies to the child's corners.
    _box(actor) {
        const shape = this._shape;
        if (shape && shape.get_parent() === actor) {
            const [width, height] = shape.get_size();
            const point = (x, y) => shape.apply_relative_transform_to_point(actor,
                new Graphene.Point3D({x, y, z: 0}));
            const start = point(0, 0);
            const end = point(width, height);
            return {
                x: start.x,
                y: start.y,
                width: end.x - start.x,
                height: end.y - start.y,
                scale: width > 0 ? (end.x - start.x) / width : 1,
                node: shape,
            };
        }
        const [width, height] = actor.get_size();
        return {x: 0, y: 0, width, height, scale: 1, node: actor};
    }

    _node(effect, inside, {x, y, width, height}, reach, radii, opacity) {
        const scale = themeScale();
        template ??= createPipeline();
        const pipeline = template.copy();
        const [red, green, blue, alpha] = effect.color;
        uniforms(pipeline, {
            effect_rect: [width + 2 * reach, height + 2 * reach],
            effect_size: [width, height],
            effect_origin: [-reach, -reach],
            effect_radii: radii,
            effect_color: [red / 255, green / 255, blue / 255, alpha],
            effect_width: [effect.size * scale],
            effect_blur: [effect.spread * scale],
            effect_offset: inside ? [0, 0] : this._shadowOffset.map(value => value * scale),
            effect_inside: [inside ? 1 : 0],
            effect_opacity: [opacity],
        });
        const node = Clutter.PipelineNode.new(pipeline);
        node.add_texture_rectangle(new Clutter.ActorBox({
            x1: x - reach, y1: y - reach, x2: x + width + reach, y2: y + height + reach,
        }), 0, 0, 1, 1);
        return node;
    }

    vfunc_paint_node(node, paintContext, flags) {
        const actor = this.get_actor();
        const box = this._box(actor);
        const drawn = box.width > 0 && box.height > 0 && box.node.get_stage();
        let radii, opacity;
        if (drawn) {
            const theme = box.node.get_theme_node();
            radii = CORNERS.map(corner =>
                Math.min(theme.get_border_radius(corner) * box.scale, box.width / 2, box.height / 2));
            opacity = actor.get_paint_opacity() / 255;
            if (this._shadow)
                node.add_child(this._node(this._shadow, false, box, this._reach(), radii, opacity));
        }
        super.vfunc_paint_node(node, paintContext, flags);
        if (drawn && this._glow)
            node.add_child(this._node(this._glow, true, box, 0, radii, opacity));
    }
}

// Every actor given an effect or a shadow, also those of the shell and of
// other extensions, so disabling takes them all back. Destroying an actor
// forgets it.
const touched = new Map();
// The shadow class each actor has.
const shadowClasses = new Map();

function touch(actor) {
    if (touched.has(actor))
        return;

    touched.set(actor, actor.connect('destroy', () => {
        touched.delete(actor);
        shadowClasses.delete(actor);
    }));
}

// Gives the actor the shadow and the glow, or takes them away when both are
// null. With a shape, a child of the actor, they follow the box and corners
// of that child, so they show while the child itself is faded out.
export function syncStyleEffects(actor, {shadow = null, glow = null} = {}, shape = null) {
    const effect = actor.get_effect(EFFECT_NAME);
    if (!shadow && !glow) {
        if (effect)
            actor.remove_effect(effect);
        return;
    }

    touch(actor);
    const painter = effect ?? new StyleEffect();
    if (!effect)
        actor.add_effect_with_name(EFFECT_NAME, painter);
    painter.sync(shadow, glow, shape);
}

// The icon and text shadows come from a stylesheet of their own, one class
// for each pair of shadows in use, so the inline style of an actor, which
// the shell and other code write, is left alone. The text shadow is
// inherited; the icon shadow is not, so it names the icons.
const SHADOW_CLASS_PREFIX = 'simple-taskbar-content-shadow-';
const shadowRules = new Map();
let stylesheet = null;

function stylesheetFile() {
    // The directory of the extension is three levels up.
    const uuid = Gio.File.new_for_uri(import.meta.url).get_parent().get_parent().get_parent().get_basename();
    return Gio.File.new_for_path(GLib.build_filenamev([GLib.get_user_runtime_dir(), uuid, 'content-shadows.css']));
}

function theme() {
    return St.ThemeContext.get_for_stage(global.stage).get_theme();
}

function unloadStylesheet() {
    if (!stylesheet)
        return;

    theme().unload_stylesheet(stylesheet);
    try {
        stylesheet.delete(null);
    } catch (error) {
        logError(error, 'Simple Taskbar: could not remove the shadow stylesheet');
    }
    stylesheet = null;
}

function writeStylesheet() {
    unloadStylesheet();
    const css = [...shadowRules].map(([className, {icon, text}]) =>
        (text ? `.${className}, .${className} StLabel { ${text} }\n` : '') +
        (icon ? `StIcon.${className}, .${className} StIcon { ${icon} }\n` : '')).join('');
    if (!css)
        return;

    const file = stylesheetFile();
    try {
        file.get_parent().make_directory_with_parents(null);
    } catch (error) {
        if (!error.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.EXISTS))
            throw error;
    }
    file.replace_contents(new TextEncoder().encode(css), null, false, Gio.FileCreateFlags.REPLACE_DESTINATION, null);
    theme().load_stylesheet(file);
    stylesheet = file;
}

function shadowClass(icon, text) {
    for (const [className, rule] of shadowRules) {
        if (rule.icon === icon && rule.text === text)
            return className;
    }
    const className = `${SHADOW_CLASS_PREFIX}${shadowRules.size}`;
    shadowRules.set(className, {icon, text});
    writeStylesheet();
    return className;
}

const important = css => css.replace(/;\s*$/, ' !important;');

// Gives every icon in the actor the icon shadow and every label the text
// shadow.
export function syncContentShadows(actor, {iconShadow = null, textShadow = null} = {}) {
    const icon = iconShadow ? important(iconShadowCss(iconShadow)) : '';
    const text = textShadow ? important(textShadowCss(textShadow)) : '';
    const className = icon || text ? shadowClass(icon, text) : null;
    const last = shadowClasses.get(actor) ?? null;
    if (className === last)
        return;

    if (last)
        actor.remove_style_class_name(last);
    if (className) {
        touch(actor);
        actor.add_style_class_name(className);
        shadowClasses.set(actor, className);
    } else {
        shadowClasses.delete(actor);
    }
}

// Takes every effect and shadow back, when the extension is disabled.
export function clearStyleEffects() {
    for (const [actor, destroyId] of [...touched]) {
        actor.disconnect(destroyId);
        const effect = actor.get_effect(EFFECT_NAME);
        if (effect)
            actor.remove_effect(effect);
        const className = shadowClasses.get(actor);
        if (className)
            actor.remove_style_class_name(className);
    }
    touched.clear();
    shadowClasses.clear();
    shadowRules.clear();
    unloadStylesheet();
    template = null;
}
