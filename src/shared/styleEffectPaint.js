// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GObject from 'gi://GObject';
import Graphene from 'gi://Graphene';
import St from 'gi://St';

import {fragmentSnippet} from './fragmentSnippets.js';
import {GeneratedStylesheet} from './generatedStylesheet.js';
import {StyleChangedHook} from './styleChangedHook.js';
import {holdCachingRedirect, releaseCachingRedirect} from './paintRedirects.js';
import {setUniforms} from './pipelineUniforms.js';
import {
    ICON_SHADOW_OUTLINE_PROPERTY,
    TEXT_SHADOW_OUTLINE_PROPERTY,
    iconShadowCss,
    readEffect,
    shadowOffset,
    textShadowCss,
} from './styleEffects.js';
import {NO_TEXT_COLOR, STYLE_PLACES} from './stylePlaces.js';
import {PAINT_LEVEL, addPainter} from './surfacePainters.js';

// Paints the shadow and the glow of a style (see styleEffects.js) around and
// inside the rounded shape of an actor's theme node. The shadow is painted
// below the actor and only outside the shape; the glow above it and only
// inside. Each is a solid outline of its size along the edge, then a blur
// of its spread that fades it out.

const EFFECT_NAME = 'simple-taskbar-style-effects';
const CORNERS = [St.Corner.TOPLEFT, St.Corner.TOPRIGHT, St.Corner.BOTTOMRIGHT, St.Corner.BOTTOMLEFT];
const UNIFORMS = `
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
`;
// The distance of a point to the edge of a rounded box, negative inside.
const boxEdge = name => `
    float ${name}(vec2 position, vec2 half_size) {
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
const DECLARATIONS = UNIFORMS + boxEdge('effect_edge');
// A shape at the rounded end of a bar (syncStyleEffects), with a shader of
// its own, so every other shape is drawn as before. It is a box cut from the
// end of a longer one: effect_end points to that end, whose curve may be
// longer than the box; effect_end_inner rounds the corners of the cut, if
// the shape has some there. effect_radii are the corners of the bar, whose box
// effect_bar (from the corner of the shape) holds the shadow.
const END_DECLARATIONS = `${UNIFORMS}
    uniform vec2 effect_end;
    uniform float effect_end_radius;
    uniform float effect_end_inner;
    uniform vec4 effect_bar;
${boxEdge('effect_bar_edge')}
    float effect_edge(vec2 position, vec2 half_size) {
        vec2 along = vec2(dot(position, effect_end), abs(dot(position, effect_end.yx)));
        vec2 extent = effect_end.x != 0.0 ? half_size : half_size.yx;
        vec2 corner = along - extent + vec2(effect_end_radius);
        float curve = length(max(corner, 0.0)) + min(max(corner.x, corner.y), 0.0) - effect_end_radius;
        if (effect_end_inner > 0.0) {
            vec2 inner = vec2(-along.x, along.y) - extent + vec2(effect_end_inner);
            return max(curve, length(max(inner, 0.0)) + min(max(inner.x, inner.y), 0.0) - effect_end_inner);
        }
        vec2 cut = vec2(curve, -along.x - extent.x);
        return length(max(cut, 0.0)) + min(max(cut.x, cut.y), 0.0);
    }
`;
const END_FRAGMENT = `${FRAGMENT}
    if (effect_inside < 0.5) {
        vec2 half_bar = effect_bar.zw * 0.5;
        float bar_edge = effect_bar_edge(position + half_size - effect_bar.xy - half_bar, half_bar);
        cogl_color_out *= 1.0 - smoothstep(-aa, 0.0, bar_edge);
    }
`;

let template = null;
let endTemplate = null;

function createPipeline(declarations, fragment) {
    const context = (global.stage.context?.get_backend() ?? global.backend).get_cogl_context();
    const pipeline = Cogl.Pipeline.new(context);
    pipeline.set_blend('RGBA = ADD (SRC_COLOR, DST_COLOR * (1-SRC_COLOR[A]))');
    pipeline.set_layer_texture(0, Cogl.Texture2D.new_from_data(
        context, 1, 1, Cogl.PixelFormat.RGBA_8888_PRE, 4, new Uint8Array([255, 255, 255, 255])));
    pipeline.add_snippet(fragmentSnippet(declarations, fragment));
    return pipeline;
}

function themeScale() {
    return St.ThemeContext.get_for_stage(global.stage).scale_factor;
}

class StyleEffect extends Clutter.Effect {
    static {
        GObject.registerClass(this);
    }

    sync(shadow, glow, shape, end) {
        this._shadow = shadow;
        this._shadowOffset = shadow ? shadowOffset(shadow) : [0, 0];
        this._glow = glow;
        this._shape = shape;
        if (Boolean(end) !== Boolean(this._end))
            this._pipelines = null;
        this._end = end;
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
    // or that of the descendant it takes the shape of, as it shows after
    // its scale and translation (a highlight drawn at the hover zoom's scale
    // shows scaled down). The scale also applies to the child's corners.
    _box(actor) {
        const shape = this._shape;
        if (shape && actor.contains(shape)) {
            const [width, height] = shape.get_size();
            const point = (x, y) => shape.apply_relative_transform_to_point(actor,
                new Graphene.Point3D({x, y, z: 0}));
            const start = point(0, 0);
            const end = point(width, height);
            const box = {
                x: start.x,
                y: start.y,
                width: end.x - start.x,
                height: end.y - start.y,
                scale: width > 0 ? (end.x - start.x) / width : 1,
                node: shape,
            };
            return this._end ? this._shownBox(actor, box) : box;
        }
        const [width, height] = actor.get_size();
        return {x: 0, y: 0, width, height, scale: 1, node: actor};
    }

    // The part of the box that the parent of the shape, which clips it, shows.
    _shownBox(actor, box) {
        const clip = this._shape.get_parent();
        const {x, y} = clip.apply_relative_transform_to_point(actor, new Graphene.Point3D());
        const [width, height] = clip.get_size();
        const left = Math.max(box.x, x);
        const top = Math.max(box.y, y);
        return {
            ...box,
            x: left,
            y: top,
            width: Math.min(box.x + box.width, x + width) - left,
            height: Math.min(box.y + box.height, y + height) - top,
        };
    }

    _endUniforms({x, y}) {
        const {direction, radius, innerRadius = 0, bar} = this._end;
        const [width, height] = bar.get_size();
        const origin = this.get_actor().apply_relative_transform_to_point(bar, new Graphene.Point3D());
        const theme = bar.get_theme_node();
        return {
            effect_end: direction,
            effect_end_radius: [radius],
            effect_end_inner: [innerRadius],
            effect_bar: [-origin.x - x, -origin.y - y, width, height],
            effect_radii: CORNERS.map(corner =>
                Math.min(theme.get_border_radius(corner), width / 2, height / 2)),
        };
    }

    _node(effect, inside, {x, y, width, height}, reach, radii, opacity) {
        const scale = themeScale();
        const source = this._end
            ? endTemplate ??= createPipeline(END_DECLARATIONS, END_FRAGMENT)
            : template ??= createPipeline(DECLARATIONS, FRAGMENT);
        // A copy of the template for the shadow and one for the glow, kept
        // and given the uniforms of each paint.
        this._pipelines ??= {};
        const pipeline = this._pipelines[inside] ??= source.copy();
        const [red, green, blue, alpha] = effect.color;
        setUniforms(pipeline, {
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
            ...this._end ? this._endUniforms({x, y}) : {},
        }, source);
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
// Actors whose offscreen cache is held off so their outer shadow is not cropped.
const shadowRedirects = new Set();

function touch(actor) {
    if (touched.has(actor))
        return;

    touched.set(actor, actor.connect('destroy', () => {
        touched.delete(actor);
        shadowClasses.delete(actor);
        shadowRedirects.delete(actor);
    }));
}

// Gives the actor the shadow and the glow, or takes them away when both are
// null. With a shape, a descendant of the actor, they follow the box and corners
// of that descendant, so they show while the child itself is faded out. A
// shape at the rounded end of a bar ({direction, radius, innerRadius, bar}: the
// unit vector to that end, the radius of its two corners there and of the two
// others, and the actor of the bar) counts only as far as its parent, which
// clips it, shows it, and its shadow stays inside the bar. bottom puts the
// shadow under the surface effect and the gradient of the actor, for an actor
// that draws an effect: one that copies what is behind it then holds the
// shadow, as on every element.
export function syncStyleEffects(actor, {shadow = null, glow = null, bottom = false} = {}, shape = null, end = null) {
    if (!shadow && shadowRedirects.delete(actor))
        releaseCachingRedirect(actor);
    const effect = actor.get_effect(EFFECT_NAME);
    if (!shadow && !glow) {
        if (effect)
            actor.remove_effect(effect);
        return;
    }

    touch(actor);
    if (shadow && !shadowRedirects.has(actor) && holdCachingRedirect(actor))
        shadowRedirects.add(actor);
    const painter = effect ?? new StyleEffect();
    if (!effect)
        addPainter(actor, EFFECT_NAME, painter, bottom ? PAINT_LEVEL.BOTTOM : PAINT_LEVEL.FILL);
    painter.sync(shadow, glow, shape, end);
}

function scaleStyleEffect(effect, scale) {
    return effect && scale !== 1
        ? {
            ...effect,
            size: effect.size * scale,
            spread: effect.spread * scale,
            offset: effect.offset * scale,
        }
        : effect;
}

// Mirrors the shadow and glow of an actor onto a clone copy, scaled with its zoom.
export function mirrorStyleEffects(source, copy, scale = 1) {
    const effect = source.get_effect(EFFECT_NAME);
    if (!effect) {
        syncStyleEffects(copy, {});
        return;
    }

    syncStyleEffects(copy, {
        shadow: scaleStyleEffect(effect._shadow, scale),
        glow: scaleStyleEffect(effect._glow, scale),
    });
}

// The icon and text shadows come from a stylesheet of their own, one class
// for each pair of shadows in use, so the inline style of an actor, which
// the shell and other code write, is left alone. The text shadow is
// inherited; the icon shadow is not, so it names the icons.
const SHADOW_CLASS_PREFIX = 'simple-taskbar-content-shadow-';
const shadowRules = new Map();
let stylesheet = null;

function writeStylesheet() {
    stylesheet ??= new GeneratedStylesheet('content-shadows.css');
    stylesheet.update([...shadowRules].map(([className, {icon, text}]) =>
        (text ? `.${className}, .${className} StLabel { ${text} }\n` : '') +
        (icon ? `StIcon.${className}, .${className} StIcon { ${icon} }\n` : '')).join(''));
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

const important = css => css.replace(/;(\s*)/g, ' !important;$1');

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
        if (iconShadow?.size > 0 || textShadow?.size > 0 || textShadow?.outlined)
            outlineHook?.start();
    } else {
        shadowClasses.delete(actor);
    }
}

// Paints a content shadow whose size > 0 around the glyphs of a label/entry
// or the texture of an icon, matching StyleEffect's solid outline + blur.
const CONTENT_OUTLINE_EFFECT = 'simple-taskbar-content-shadow-outline';
const OUTLINE_KEYS = [...new Set(STYLE_PLACES.flatMap(place => place.entries
    .filter(([, field]) => ['textShadow', 'iconShadow', 'element:textShadow', 'element:iconShadow'].includes(field))
    .map(([key]) => key)))];
const CONTENT_DECLARATIONS = `
    uniform vec2 tex_step;
    uniform vec2 shadow_offset;
    uniform float shadow_size;
    uniform float shadow_blur;
    uniform vec4 shadow_color;
    uniform float actor_opacity;
    uniform float letters;

    vec4 sample_tex(vec2 uv) {
        if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0)
            return vec4(0.0);
        return texture2D(cogl_sampler0, uv);
    }
`;
// The shadow of the alpha in sampler 0, in sh; tex_step is the texture
// coordinate step of one unit of the shadow's sizes.
const CONTENT_SHADOW = `
    vec2 uv = cogl_tex_coord0_in.st;
    vec2 base = uv - shadow_offset * tex_step;
    float blur = max(shadow_blur, 1.0);
    float total = shadow_size + blur;
    float alpha = sample_tex(base).a;
    const int DIRS = 16;
    int rings = int(clamp(ceil(total), 1.0, 16.0));
    for (int r = 1; r <= 16; r++) {
        if (r > rings)
            break;
        float dist = total * float(r) / float(rings);
        float falloff = dist <= shadow_size ? 1.0 : 1.0 - (dist - shadow_size) / blur;
        float weight = falloff * falloff;
        for (int d = 0; d < DIRS; d++) {
            float angle = 6.2831853 * float(d) / float(DIRS);
            vec2 off = vec2(cos(angle), sin(angle)) * dist * tex_step;
            alpha = max(alpha, sample_tex(base + off).a * weight);
        }
    }
    float sa = alpha * shadow_color.a;
    vec4 sh = vec4(shadow_color.rgb * sa, sa);
`;
// The offscreen copy of a label with its shadow below it; letters is 0 for
// a text of the color None, of which only the shadow draws.
const CONTENT_FRAGMENT = `${CONTENT_SHADOW}
    vec4 fg = sample_tex(uv) * letters;
    cogl_color_out = (fg + sh * (1.0 - fg.a)) * actor_opacity;
`;
// The shadow alone, below an icon that paints itself.
const ICON_FRAGMENT = `${CONTENT_SHADOW}
    cogl_color_out = sh * actor_opacity;
`;

let contentTemplate = null;
let iconTemplate = null;

function createContentPipeline(fragment = CONTENT_FRAGMENT) {
    const context = (global.stage.context?.get_backend() ?? global.backend).get_cogl_context();
    const pipeline = Cogl.Pipeline.new(context);
    pipeline.set_blend('RGBA = ADD (SRC_COLOR, DST_COLOR * (1-SRC_COLOR[A]))');
    pipeline.set_layer_filters(0, Cogl.PipelineFilter.LINEAR, Cogl.PipelineFilter.LINEAR);
    pipeline.set_layer_wrap_mode(0, Cogl.PipelineWrapMode.CLAMP_TO_EDGE);
    pipeline.add_snippet(fragmentSnippet(CONTENT_DECLARATIONS, fragment));
    return pipeline;
}

// The outline of an St shadow parsed from the outline properties, where the
// blur holds the style's spread and the spread its weight.
function shadowOutline(shadow) {
    const {red, green, blue, alpha} = shadow.color;
    return {
        dx: shadow.xoffset,
        dy: shadow.yoffset,
        blur: shadow.blur,
        size: shadow.spread,
        color: [red / 255, green / 255, blue / 255, alpha / 255],
    };
}

function outlineReach(outline) {
    if (!outline)
        return 0;
    return outline.size + outline.blur + Math.max(Math.abs(outline.dx), Math.abs(outline.dy)) + 2;
}

function growPaintVolume(volume, reach) {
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

// A rectangle of the shadow pipeline over the box, grown by the reach, with
// the texture spread over the box.
function shadowRectangle(pipeline, x, y, width, height, reach) {
    const paintNode = Clutter.PipelineNode.new(pipeline);
    paintNode.add_texture_rectangle(new Clutter.ActorBox({
        x1: x - reach, y1: y - reach, x2: x + width + reach, y2: y + height + reach,
    }), -reach / width, -reach / height, 1 + reach / width, 1 + reach / height);
    return paintNode;
}

// The shadow of a label, drawn from an offscreen copy of its glyphs.
class ContentShadowEffect extends Clutter.OffscreenEffect {
    static {
        GObject.registerClass(this);
    }

    sync(shadow, letters = true) {
        this._letters = letters;
        this.syncOutline(shadowOutline(shadow));
    }

    syncOutline(outline) {
        this._outline = outline;
        this.get_actor()?.queue_redraw();
        this.queue_repaint();
    }

    vfunc_modify_paint_volume(volume) {
        return growPaintVolume(volume, outlineReach(this._outline));
    }

    vfunc_paint_target(node, paintContext) {
        const texture = this.get_texture();
        const outline = this._outline;
        if (!texture || !outline) {
            super.vfunc_paint_target(node, paintContext);
            return;
        }

        const [hasRect, rect] = this.get_target_rect ? this.get_target_rect() : [false, null];
        const width = hasRect ? rect.size.width : texture.get_width();
        const height = hasRect ? rect.size.height : texture.get_height();
        const x = hasRect ? rect.origin.x : 0;
        const y = hasRect ? rect.origin.y : 0;
        const texWidth = texture.get_width();
        const texHeight = texture.get_height();
        if (width <= 0 || height <= 0 || texWidth <= 0 || texHeight <= 0)
            return;

        contentTemplate ??= createContentPipeline();
        // A copy of the template, kept and given the texture and uniforms of
        // each paint.
        const pipeline = this._pipeline ??= contentTemplate.copy();
        pipeline.set_layer_texture(0, texture);
        const scaleX = texWidth / width;
        const scaleY = texHeight / height;
        setUniforms(pipeline, {
            tex_step: [1 / texWidth, 1 / texHeight],
            shadow_offset: [outline.dx * scaleX, outline.dy * scaleY],
            shadow_size: [outline.size * scaleX],
            shadow_blur: [outline.blur * scaleX],
            shadow_color: outline.color,
            letters: [this._letters === false ? 0 : 1],
            actor_opacity: [this.get_actor().get_paint_opacity() / 255],
        }, contentTemplate);
        node.add_child(shadowRectangle(pipeline, x, y, width, height, outlineReach(outline)));
    }
}

// Shell 48 to 51 give an icon's image its texture; the label effect stands
// in where they would not.
const ICON_TEXTURES = typeof St.ImageContent?.prototype.get_texture === 'function';

// The shadow of an icon, drawn from the icon's own texture below the icon,
// which then paints itself. An offscreen copy has the size of the icon at
// rest, so a hover zoom or a clone blew it up blurred and jagged; the
// texture is as large as the hover render scale makes it, as the icon
// itself is.
class IconShadowEffect extends Clutter.Effect {
    static {
        GObject.registerClass(this);
    }

    sync(shadow) {
        this._outline = shadowOutline(shadow);
        this.get_actor()?.queue_redraw();
        this.queue_repaint();
    }

    vfunc_modify_paint_volume(volume) {
        return growPaintVolume(volume, outlineReach(this._outline));
    }

    _shadowNode() {
        const icon = this.get_actor();
        const image = icon.get_first_child();
        const content = image?.get_content();
        const texture = content instanceof St.ImageContent ? content.get_texture() : null;
        const outline = this._outline;
        if (!texture || !outline)
            return null;

        const allocation = image.get_allocation_box();
        const box = image.get_content_box();
        let rect = new Graphene.Rect().init(allocation.x1 + box.x1, allocation.y1 + box.y1,
            box.get_width(), box.get_height());
        // A normalized icon draws its image enlarged (taskbar/iconNormalizer.js).
        if (icon.child_transform_set)
            rect = icon.get_child_transform().transform_bounds(rect);
        const {width, height} = rect.size;
        if (width <= 0 || height <= 0)
            return null;

        iconTemplate ??= createContentPipeline(ICON_FRAGMENT);
        const pipeline = this._pipeline ??= iconTemplate.copy();
        pipeline.set_layer_texture(0, texture);
        setUniforms(pipeline, {
            tex_step: [1 / width, 1 / height],
            shadow_offset: [outline.dx, outline.dy],
            shadow_size: [outline.size],
            shadow_blur: [outline.blur],
            shadow_color: outline.color,
            actor_opacity: [icon.get_paint_opacity() / 255],
        }, iconTemplate);
        return shadowRectangle(pipeline, rect.origin.x, rect.origin.y, width, height,
            outlineReach(outline));
    }

    vfunc_paint_node(node, paintContext, flags) {
        const shadow = this._shadowNode();
        if (shadow)
            node.add_child(shadow);
        super.vfunc_paint_node(node, paintContext, flags);
    }
}

// A layer that draws a picture of icons, such as the outlined folder icon,
// takes the icon shadow of its element as a whole, at the scale it is drawn
// at (the layer is drawn larger and scaled down for the hover zoom).
const LAYER_SHADOW_EFFECT = 'simple-taskbar-layer-icon-shadow';
const layerShadows = new Map();

function removeLayerShadow(actor) {
    const destroyId = layerShadows.get(actor);
    if (destroyId === undefined)
        return;

    layerShadows.delete(actor);
    actor.disconnect(destroyId);
    const effect = actor.get_effect(LAYER_SHADOW_EFFECT);
    if (effect) {
        effect._pipeline = null;
        actor.remove_effect(effect);
    }
}

// The effect is a style effect (styleEffects.js:readEffect) or null.
export function syncLayerShadow(actor, effect, scale = 1) {
    if (!effect) {
        removeLayerShadow(actor);
        return;
    }

    if (!layerShadows.has(actor))
        layerShadows.set(actor, actor.connect('destroy', () => layerShadows.delete(actor)));
    const factor = themeScale() * scale;
    const [dx, dy] = shadowOffset(effect);
    const [red, green, blue, alpha] = effect.color;
    let painter = actor.get_effect(LAYER_SHADOW_EFFECT);
    if (!painter) {
        painter = new ContentShadowEffect();
        actor.add_effect_with_name(LAYER_SHADOW_EFFECT, painter);
    }
    painter.syncOutline({
        dx: dx * factor,
        dy: dy * factor,
        blur: effect.spread * factor,
        size: effect.size * factor,
        color: [red / 255, green / 255, blue / 255, alpha],
    });
}

let outlineHook = null;

function isContentShadowWidget(actor) {
    return actor instanceof St.Label || actor instanceof St.Entry || actor instanceof St.Icon;
}

function resolveTextShadowOutline(widget) {
    for (let actor = widget; actor instanceof St.Widget; actor = actor.get_parent()) {
        const node = actor.get_theme_node();
        const [hasOutline, outline] = node.lookup_shadow(TEXT_SHADOW_OUTLINE_PROPERTY, false);
        if (hasOutline)
            return outline ?? null;
        const [hasPlain] = node.lookup_shadow('text-shadow', false);
        if (hasPlain)
            return null;
    }
    return null;
}

function resolveIconShadowOutline(widget) {
    const [hasOutline, outline] = widget.get_theme_node().lookup_shadow(ICON_SHADOW_OUTLINE_PROPERTY, false);
    return hasOutline && outline && outline.spread > 0 ? outline : null;
}

// The letters of a text of the color None, for the copy its shadow is drawn
// from.
const SHADOW_LETTERS = 'rgb(0,0,0)';

// Labels of the color None that get it from outside their theme node
// (setLetterless).
const letterless = new WeakSet();

function drawsNoLetters(widget) {
    const [, none] = Cogl.Color.from_string(NO_TEXT_COLOR);
    return widget.get_theme_node().get_foreground_color().equal(none);
}

// Draws the Weight of icon and text shadows (the outline St cannot) on the
// labels, entries and icons whose style asks for it, while some style does,
// and the shadow of a text of the color None: its letters are transparent and
// would give none, so the copy the shadow is drawn from has opaque ones.
class ContentOutlineHook extends StyleChangedHook {
    constructor(settings) {
        super(settings, {walkStage: true});
    }

    _isActive() {
        return OUTLINE_KEYS.some(key => {
            const effect = readEffect(this._settings.get_string(key));
            return effect && (effect.size > 0 || effect.outlined);
        });
    }

    _accepts(widget) {
        return isContentShadowWidget(widget);
    }

    _apply(widget) {
        const isIcon = widget instanceof St.Icon;
        const target = isIcon ? widget : widget.clutter_text;
        const shadow = target ? (isIcon ? resolveIconShadowOutline(widget) : resolveTextShadowOutline(widget)) : null;
        const state = this._stateOf(widget);
        if (!shadow) {
            if (state)
                this._forget(widget, state);
            return;
        }

        if (!state)
            this._track(widget, {target, heldRedirect: holdCachingRedirect(widget)});
        const transparent = !isIcon && drawsNoLetters(widget);
        const letters = !transparent && !letterless.has(widget);
        if (transparent)
            target.set_color(Cogl.Color.from_string(SHADOW_LETTERS)[1]);
        const existing = target.get_effect(CONTENT_OUTLINE_EFFECT);
        const painter = existing ?? (isIcon && ICON_TEXTURES ? new IconShadowEffect() : new ContentShadowEffect());
        if (!existing)
            target.add_effect_with_name(CONTENT_OUTLINE_EFFECT, painter);
        painter.sync(shadow, letters);
    }

    _restore(widget, {target, heldRedirect}) {
        const effect = target.get_effect(CONTENT_OUTLINE_EFFECT);
        if (effect) {
            effect._pipeline = null;
            target.remove_effect(effect);
        }
        if (target !== widget && widget.get_stage() && drawsNoLetters(widget))
            target.set_color(widget.get_theme_node().get_foreground_color());
        if (heldRedirect)
            releaseCachingRedirect(widget);
    }
}

// Tells whether a label takes the color None as an attribute of its text
// (panelButtonHighlightLayer.js), which its theme node does not know. Returns
// whether its shadow is drawn all the same: then its letters have to be opaque
// for the shadow, and are left out.
export function setLetterless(label, on) {
    if (on !== letterless.has(label)) {
        if (on)
            letterless.add(label);
        else
            letterless.delete(label);
        if (label.get_stage())
            outlineHook?.queue(label);
    }
    return on && Boolean(outlineHook && label.get_stage() && resolveTextShadowOutline(label));
}

export function watchContentShadowOutlines(settings) {
    outlineHook?.destroy();
    outlineHook = new ContentOutlineHook(settings);
}

// Takes every effect and shadow back, when the extension is disabled.
export function clearStyleEffects() {
    outlineHook?.destroy();
    outlineHook = null;
    for (const actor of [...layerShadows.keys()])
        removeLayerShadow(actor);
    for (const actor of shadowRedirects)
        releaseCachingRedirect(actor);
    shadowRedirects.clear();
    for (const [actor, destroyId] of [...touched]) {
        actor.disconnect(destroyId);
        const effect = actor.get_effect(EFFECT_NAME);
        if (effect) {
            effect._pipelines = null;
            actor.remove_effect(effect);
        }
        const className = shadowClasses.get(actor);
        if (className)
            actor.remove_style_class_name(className);
    }
    touched.clear();
    shadowClasses.clear();
    shadowRules.clear();
    stylesheet?.unload();
    stylesheet = null;
    template = null;
    endTemplate = null;
    contentTemplate = null;
    iconTemplate = null;
}
