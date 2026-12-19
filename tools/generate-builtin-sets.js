// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// Generates src/shared/builtinStyleSets.js from a dconf dump of
// /org/gnome/shell/extensions/simple-taskbar/. Resolves the user's effective
// Midnight Glass set with the extension's own style modules, resets fields
// that are off (and drops children of off switches), stores minimal diffs from
// newStyle(), and derives Midday Glass by perceptual OKLCH light-mode
// transformation.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import System from 'system';

import {
    COLOR_SOURCE,
    SET_PARTS_REVISION,
    librarySet,
    newStyle,
    normalizeSet,
    parseLibrary,
    sameValue,
    splitStyleRef,
} from '../src/shared/styles.js';
import {effectiveStyle} from '../src/shared/styleInheritance.js';
import {STYLE_GROUPS} from '../src/shared/styleGroupData.js';
import {barOption, optionKeys, partOptionPages} from '../src/shared/styleOptions.js';
import {EFFECT_FIELDS} from '../src/shared/styleEffects.js';
import {THEME_SURFACE, parseColor} from '../src/shared/surfaceStyle.js';

const REPO_ROOT = Gio.File.new_for_uri(import.meta.url).get_parent().get_parent().get_path();
const DEFAULT_OUTPUT_PATH = GLib.build_filenamev([REPO_ROOT, 'src', 'shared', 'builtinStyleSets.js']);
const SCHEMA_XML_PATH = GLib.build_filenamev([
    REPO_ROOT, 'schemas', 'org.gnome.shell.extensions.simple-taskbar.gschema.xml',
]);

// Reference backdrops used when estimating perceptual contrast of translucent
// surfaces over a dark or light desktop.
const DARK_BACKDROP = Object.freeze([36, 36, 41]);
const LIGHT_BACKDROP = Object.freeze([236, 238, 244]);
const WCAG_AA_TEXT_CONTRAST = 4.5;

// --- Perceptual color space (sRGB <-> Oklab <-> OKLCH) and WCAG contrast ---

function clamp(value, lower, upper) {
    return Math.min(Math.max(value, lower), upper);
}

function srgbToLinear(channel) {
    const normalized = clamp(channel, 0, 255) / 255;
    return normalized <= 0.04045
        ? normalized / 12.92
        : ((normalized + 0.055) / 1.055) ** 2.4;
}

function linearToSrgb(linear) {
    const clamped = clamp(linear, 0, 1);
    const gamma = clamped <= 0.0031308
        ? 12.92 * clamped
        : 1.055 * (clamped ** (1 / 2.4)) - 0.055;
    return Math.round(clamp(gamma, 0, 1) * 255);
}

export function relativeLuminance([red, green, blue]) {
    return 0.2126 * srgbToLinear(red) + 0.7152 * srgbToLinear(green) + 0.0722 * srgbToLinear(blue);
}

export function wcagContrast(rgbA, rgbB) {
    const lumA = relativeLuminance(rgbA);
    const lumB = relativeLuminance(rgbB);
    return (Math.max(lumA, lumB) + 0.05) / (Math.min(lumA, lumB) + 0.05);
}

export function blendOver(fgRgb, bgRgb, alpha) {
    const a = clamp(alpha, 0, 1);
    return [0, 1, 2].map(i => fgRgb[i] * a + bgRgb[i] * (1 - a));
}

export function rgbToOklch([red, green, blue]) {
    const r = srgbToLinear(red);
    const g = srgbToLinear(green);
    const b = srgbToLinear(blue);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
    const a = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
    const bv = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
    const C = Math.hypot(a, bv);
    const h = C < 1e-6 ? 0 : Math.atan2(bv, a);
    return [clamp(L, 0, 1), C, h];
}

function oklchToLinearRgb(L, C, h) {
    const a = C * Math.cos(h);
    const bv = C * Math.sin(h);
    const l = (L + 0.3963377774 * a + 0.2158037573 * bv) ** 3;
    const m = (L - 0.1055613458 * a - 0.0638541728 * bv) ** 3;
    const s = (L - 0.0894841775 * a - 1.2914855480 * bv) ** 3;
    return [
        +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
        -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
        -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
    ];
}

function inLinearGamut(rgb) {
    return rgb.every(channel => channel >= -1e-6 && channel <= 1 + 1e-6);
}

// Converts OKLCH to sRGB, reducing chroma along constant (L, h) if needed to
// stay inside the sRGB gamut without shifting hue or perceptual lightness.
export function oklchToRgb(L, C, h) {
    const clampedL = clamp(L, 0, 1);
    if (clampedL <= 1e-6)
        return [0, 0, 0];
    if (clampedL >= 1 - 1e-6)
        return [255, 255, 255];
    let chroma = C < 1e-4 ? 0 : Math.max(0, C);
    if (chroma > 0 && !inLinearGamut(oklchToLinearRgb(clampedL, chroma, h))) {
        let low = 0;
        let high = chroma;
        for (let i = 0; i < 28; i++) {
            const mid = (low + high) / 2;
            if (inLinearGamut(oklchToLinearRgb(clampedL, mid, h)))
                low = mid;
            else
                high = mid;
        }
        chroma = low;
    }
    return oklchToLinearRgb(clampedL, chroma, h).map(linearToSrgb);
}

function formatRgb([red, green, blue], alpha = 1) {
    if (alpha < 1) {
        const roundedAlpha = Math.round(clamp(alpha, 0, 1) * 1000) / 1000;
        return `rgba(${red},${green},${blue},${roundedAlpha})`;
    }
    return `rgb(${red},${green},${blue})`;
}

// Inverts perceptual lightness in OKLCH while preserving hue and chroma.
export function invertColorOklch(colorText) {
    const parsed = parseColor(colorText);
    if (!parsed)
        return colorText;
    const [r, g, b, alpha] = parsed;
    const [L, C, h] = rgbToOklch([r, g, b]);
    const inverted = oklchToRgb(1 - L, C < 1e-4 ? 0 : C, h);
    return formatRgb(inverted, alpha);
}

// --- dconf dump parsing and schema metadata ---

export function parseDconfDump(text) {
    const sections = {};
    let current = null;
    for (const rawLine of text.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#'))
            continue;
        if (line.startsWith('[') && line.endsWith(']')) {
            current = line.slice(1, -1);
            sections[current] ??= {};
            continue;
        }
        const eq = line.indexOf('=');
        if (current !== null && eq > 0)
            sections[current][line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
    }
    return sections;
}

function unpackVariant(rawText) {
    return GLib.Variant.parse(null, rawText, null, null).deepUnpack();
}

function readSchemaDefaults(xmlPath = SCHEMA_XML_PATH) {
    const defaults = new Map();
    let text;
    try {
        const [, bytes] = GLib.file_get_contents(xmlPath);
        text = new TextDecoder().decode(bytes);
    } catch {
        return defaults;
    }
    const keyRe = /<key\s+name="([^"]+)"[^>]*>([\s\S]*?)<\/key>/g;
    let match;
    while ((match = keyRe.exec(text)) !== null) {
        const [, name, body] = match;
        const defMatch = /<default>([\s\S]*?)<\/default>/.exec(body);
        if (!defMatch)
            continue;
        try {
            defaults.set(name, unpackVariant(defMatch[1].trim()));
        } catch {
            // Skip non-primitive or typed defaults that need schema type hints.
        }
    }
    return defaults;
}

// Dynamically extracts every option switch -> child keys map and every color
// option key from the extension's own styleOptionPages definitions.
function buildOptionMetadata() {
    const switchChildren = new Map();
    const colorOptionKeys = new Set();

    const collectChildKeys = options => options.flatMap(opt => [
        ...optionKeys(opt),
        ...opt.dock ? optionKeys(barOption(opt, 'dock')) : [],
        ...collectChildKeys(opt.children ?? []),
    ]);

    const walk = options => {
        for (const rawOpt of options) {
            const variants = [rawOpt, ...rawOpt.dock ? [barOption(rawOpt, 'dock')] : []];
            for (const opt of variants) {
                if (opt.kind === 'color')
                    colorOptionKeys.add(opt.key);
                if (opt.kind === 'switch' && opt.children?.length) {
                    const children = collectChildKeys(opt.children);
                    switchChildren.set(opt.key, [...new Set([...switchChildren.get(opt.key) ?? [], ...children])]);
                }
                if (opt.enabledKey) {
                    const children = [opt.key, ...(opt.relatedKeys ?? []).map(related => related.key)];
                    switchChildren.set(opt.enabledKey,
                        [...new Set([...switchChildren.get(opt.enabledKey) ?? [], ...children])]);
                }
            }
            if (rawOpt.children?.length)
                walk(rawOpt.children);
        }
    };

    for (const group of STYLE_GROUPS) {
        for (const part of group.parts) {
            for (const page of partOptionPages(group.id, part.id)) {
                for (const optGroup of page.groups)
                    walk(optGroup.options);
            }
        }
    }

    return {switchChildren, colorOptionKeys};
}

const OPTION_META = buildOptionMetadata();
const SCHEMA_DEFAULTS = readSchemaDefaults();

// --- Set extraction and off-field / off-switch cleaning ---

export function extractMidnightSet(dconfSections) {
    const root = dconfSections['/'] ?? {};
    if (!root['style-library'])
        throw new Error('dconf dump is missing [/] style-library');
    const libraryText = unpackVariant(root['style-library']);
    const library = parseLibrary(libraryText);

    // Resolve the set in use from style-assignments, matching how the extension
    // identifies the active set, preferring builtin:midnight when referenced or
    // customized.
    let targetRef = null;
    if (root['style-assignments']) {
        const assignments = unpackVariant(root['style-assignments']);
        const counts = new Map();
        for (const ref of Object.values(assignments)) {
            const parts = splitStyleRef(ref);
            if (!parts)
                continue;
            counts.set(parts.setRef, (counts.get(parts.setRef) ?? 0) + 1);
        }
        const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]);
        if (ranked.length)
            targetRef = ranked[0][0];
    }

    if (!targetRef || !librarySet(library, targetRef)) {
        if (library.builtinSets.midnight) {
            targetRef = 'builtin:midnight';
        } else {
            const named = Object.entries(library.sets).find(([, set]) => set.name === 'Midnight Glass');
            targetRef = named ? `user:${named[0]}` : 'builtin:midnight';
        }
    }

    const resolved = librarySet(library, targetRef);
    if (!resolved)
        throw new Error(`Could not resolve Midnight Glass set from ${targetRef}`);
    return normalizeSet({...resolved, name: 'Midnight Glass'});
}

function clone(value) {
    return JSON.parse(JSON.stringify(value));
}

function cleanStyleOffFields(style) {
    const fresh = newStyle('');
    const next = clone(style);

    if (next.background.source === COLOR_SOURCE.THEME) {
        next.background = clone(fresh.background);
    } else {
        if (next.background.source === COLOR_SOURCE.ACCENT)
            next.background.color = fresh.background.color;
        if (!next.background.gradient.enabled)
            next.background.gradient = clone(fresh.background.gradient);
        else if (next.background.gradient.source === COLOR_SOURCE.ACCENT)
            next.background.gradient.color = fresh.background.gradient.color;
    }

    if (!next.blur.enabled)
        next.blur = clone(fresh.blur);

    if (next.border.source === COLOR_SOURCE.THEME)
        next.border = clone(fresh.border);
    else if (next.border.source === COLOR_SOURCE.ACCENT)
        next.border.color = fresh.border.color;

    // Text transparency applies to theme-colored text as well, so only reset
    // the unused color when the text color switch is off.
    if (next.text.source === COLOR_SOURCE.THEME || next.text.source === COLOR_SOURCE.ACCENT)
        next.text.color = fresh.text.color;

    // Drop option children whose parent switch is off.
    for (const [switchKey, children] of OPTION_META.switchChildren) {
        const value = switchKey in next.options
            ? next.options[switchKey]
            : (SCHEMA_DEFAULTS.get(switchKey) ?? false);
        if (value === false) {
            for (const childKey of children)
                delete next.options[childKey];
        }
    }

    return next;
}

function settingValue(settings, key, fallback) {
    if (!(key in settings))
        return SCHEMA_DEFAULTS.has(key) ? SCHEMA_DEFAULTS.get(key) : fallback;
    try {
        return unpackVariant(settings[key]);
    } catch {
        return fallback;
    }
}

function cleanCarriedSettings(rawSettings) {
    const next = {...rawSettings};
    const floatingOn = settingValue(next, 'taskbar-floating', false) === true ||
        settingValue(next, 'taskbar-dynamic', false) === true;
    if (!floatingOn) {
        for (const key of ['taskbar-floating-gap', 'taskbar-floating-snap-to-edge', 'taskbar-floating-window-gap'])
            delete next[key];
    }
    if (settingValue(next, 'show-desktop-peek', false) === false)
        delete next['show-desktop-peek-delay'];
    if (settingValue(next, 'animate-appicon-hover-animation-type', 'simple') === 'none') {
        for (const suffix of ['convexity', 'duration', 'extent', 'rotation', 'travel', 'zoom'])
            delete next[`animate-appicon-hover-animation-${suffix}`];
    }
    if (settingValue(next, 'app-folder-popup-appicon-hover-animation-type', 'simple') === 'none') {
        for (const suffix of ['convexity', 'duration', 'extent', 'rotation', 'travel', 'zoom'])
            delete next[`app-folder-popup-appicon-hover-animation-${suffix}`];
    }
    if (settingValue(next, 'app-folder-hover-action', 'none') === 'none')
        delete next['app-folder-hover-duration'];
    if (settingValue(next, 'window-attention-action', 'mark') === 'none') {
        for (const key of [
            'window-attention-animate-highlight',
            'window-attention-animation-distance',
            'window-attention-animation-zoom',
        ])
            delete next[key];
    }

    return Object.fromEntries(Object.keys(next).sort().map(key => [key, next[key]]));
}

export function cleanMidnightSet(set) {
    const normalized = normalizeSet(set);
    const styles = {};
    for (const id of normalized.order)
        styles[id] = cleanStyleOffFields(normalized.styles[id]);
    const cleaned = {
        ...normalized,
        name: 'Midnight Glass',
        styles,
        settings: cleanCarriedSettings(normalized.settings),
        partsRevision: SET_PARTS_REVISION,
    };
    return normalizeSet(cleaned);
}

// --- Intelligent light-mode transformation (Midnight -> Midday) ---

// Adjusts glass alpha for light mode using a perceptual power curve so light
// frosted surfaces and dark specular rims match the visual weight of their
// dark-mode counterparts. Preserves 0 (opaque) and 100 (fully clear).
function adjustGlassTransparency(transparency, gamma) {
    if (transparency <= 0)
        return 0;
    if (transparency >= 100)
        return 100;
    const alpha = 1 - transparency / 100;
    const adjustedAlpha = clamp(alpha ** gamma, 0, 1);
    return clamp(Math.round((1 - adjustedAlpha) * 100), 1, 99);
}

function transformShadowEffect(effect, {isGlow = false} = {}) {
    if (!effect)
        return null;
    const next = {...effect};
    const parsed = parseColor(effect.color);
    if (parsed) {
        const [r, g, b, alpha] = parsed;
        const [L, C, h] = rgbToOklch([r, g, b]);
        if (isGlow) {
            // White/light glows become dark-tinted and subtle; dark glows stay
            // dark-tinted and soften further.
            const targetL = L >= 0.5 ? Math.min(1 - L, 0.28) : Math.min(L, 0.25);
            const targetC = C < 1e-4 ? 0 : C * 0.85;
            next.color = formatRgb(oklchToRgb(targetL, targetC, h), alpha);
        } else {
            // Shadows stay dark (never white drop shadows on a light desktop).
            const targetL = L > 0.5 ? Math.min(1 - L, 0.25) : Math.min(L, 0.25);
            next.color = formatRgb(oklchToRgb(targetL, C < 1e-4 ? 0 : C, h), alpha);
        }
    }
    if (next.transparency < 100) {
        const factor = isGlow ? 0.45 : 0.55;
        const softened = Math.round(100 - (100 - next.transparency) * factor);
        next.transparency = isGlow
            ? clamp(Math.max(70, softened), 1, 96)
            : clamp(softened, 1, 96);
    }
    return next;
}

export function effectiveBackgroundSwatches(style, {light = true} = {}) {
    const backdrop = light ? LIGHT_BACKDROP : DARK_BACKDROP;
    const themeSurface = light ? THEME_SURFACE.light : THEME_SURFACE.dark;
    if (!style || style.background.source !== COLOR_SOURCE.CUSTOM)
        return [themeSurface.start.slice(0, 3), themeSurface.end.slice(0, 3)];

    const start = parseColor(style.background.color);
    if (!start)
        return [backdrop];
    const alpha = start[3] * (1 - style.background.transparency / 100);
    const swatches = [blendOver(start.slice(0, 3), backdrop, alpha)];
    if (style.background.gradient.enabled && style.background.gradient.source === COLOR_SOURCE.CUSTOM) {
        const end = parseColor(style.background.gradient.color);
        if (end) {
            const endAlpha = end[3] * (1 - style.background.transparency / 100);
            swatches.push(blendOver(end.slice(0, 3), backdrop, endAlpha));
        }
    }
    return swatches;
}

function minTextContrast(rgb, alpha, bgSwatches) {
    return Math.min(...bgSwatches.map(bg => wcagContrast(blendOver(rgb, bg, alpha), bg)));
}

// Recomputes text color lightness in OKLCH (preserving hue and maximum
// in-gamut chroma) until it reaches the WCAG AA contrast target against every
// effective background stop.
export function ensureTextContrast(colorText, textTransparency, bgSwatches, target = WCAG_AA_TEXT_CONTRAST) {
    const parsed = parseColor(colorText);
    if (!parsed)
        return {color: colorText, transparency: textTransparency};
    const [r, g, b, baseAlpha] = parsed;
    const effectiveAlpha = baseAlpha * (1 - textTransparency / 100);
    if (minTextContrast([r, g, b], effectiveAlpha, bgSwatches) >= target)
        return {color: colorText, transparency: textTransparency};

    const [L, C, h] = rgbToOklch([r, g, b]);
    const chroma = C < 1e-4 ? 0 : C;

    const searchDirection = endL => {
        const endRgb = oklchToRgb(endL, chroma, h);
        const endContrast = minTextContrast(endRgb, effectiveAlpha, bgSwatches);
        if (endContrast < target)
            return {reached: false, L: endL, rgb: endRgb, contrast: endContrast};
        let low = L;
        let high = endL;
        for (let i = 0; i < 28; i++) {
            const mid = (low + high) / 2;
            const rgb = oklchToRgb(mid, chroma, h);
            if (minTextContrast(rgb, effectiveAlpha, bgSwatches) >= target)
                high = mid;
            else
                low = mid;
        }
        const rgb = oklchToRgb(high, chroma, h);
        return {reached: true, L: high, rgb, contrast: minTextContrast(rgb, effectiveAlpha, bgSwatches)};
    };

    const darker = searchDirection(0);
    const lighter = searchDirection(1);
    let chosen;
    if (darker.reached && lighter.reached)
        chosen = Math.abs(darker.L - L) <= Math.abs(lighter.L - L) ? darker : lighter;
    else if (darker.reached)
        chosen = darker;
    else if (lighter.reached)
        chosen = lighter;
    else
        chosen = darker.contrast >= lighter.contrast ? darker : lighter;

    let transparency = textTransparency;
    if (!chosen.reached && transparency > 0) {
        // Reduce text transparency just enough to achieve the contrast target.
        let low = 0;
        let high = transparency;
        for (let i = 0; i < 16; i++) {
            const mid = Math.floor((low + high) / 2);
            const alpha = baseAlpha * (1 - mid / 100);
            if (minTextContrast(chosen.rgb, alpha, bgSwatches) >= target)
                low = mid;
            else
                high = mid;
        }
        transparency = low;
    }

    return {color: formatRgb(chosen.rgb, baseAlpha), transparency};
}

// Ensures opaque/semi-opaque borders keep clear lightness separation against
// their effective background in light mode.
function ensureBorderContrast(colorText, oldColorText, oldBgSwatches, newBgSwatches) {
    const oldParsed = parseColor(oldColorText);
    const newParsed = parseColor(colorText);
    if (!oldParsed || !newParsed)
        return colorText;

    const oldL = rgbToOklch(oldParsed.slice(0, 3))[0];
    const [newL, newC, newH] = rgbToOklch(newParsed.slice(0, 3));
    const oldBgLs = oldBgSwatches.map(bg => rgbToOklch(bg)[0]);
    const newBgLs = newBgSwatches.map(bg => rgbToOklch(bg)[0]);

    const oldGap = Math.min(...oldBgLs.map(bgL => Math.abs(oldL - bgL)));
    const newGap = Math.min(...newBgLs.map(bgL => Math.abs(newL - bgL)));
    const minRequiredGap = Math.min(oldGap, 0.18);
    if (oldGap < 0.12 || newGap >= minRequiredGap)
        return colorText;

    const meanNewBgL = newBgLs.reduce((sum, val) => sum + val, 0) / newBgLs.length;
    const targetL = meanNewBgL >= 0.5
        ? Math.max(0, Math.min(...newBgLs) - minRequiredGap)
        : Math.min(1, Math.max(...newBgLs) + minRequiredGap);
    return formatRgb(oklchToRgb(targetL, newC < 1e-4 ? 0 : newC, newH), newParsed[3]);
}

function isFieldInherited(style, field) {
    return Array.isArray(style.inherit) && style.inherit.includes(field);
}

export function toMiddaySet(midnightSet) {
    const source = normalizeSet(midnightSet);
    const middayStyles = {};

    // Pass 1: invert colors in OKLCH, adjust translucent glass opacities,
    // soften shadows/glows, invert color options, and switch themes to light.
    for (const id of source.order) {
        const orig = source.styles[id];
        const next = clone(orig);

        if (!isFieldInherited(orig, 'background') && orig.background.source !== COLOR_SOURCE.THEME) {
            const parsedBg = parseColor(orig.background.color);
            const origBgL = parsedBg ? rgbToOklch(parsedBg.slice(0, 3))[0] : 0;

            if (orig.background.source !== COLOR_SOURCE.ACCENT)
                next.background.color = invertColorOklch(orig.background.color);

            if (orig.background.gradient.enabled && orig.background.gradient.source !== COLOR_SOURCE.ACCENT)
                next.background.gradient.color = invertColorOklch(orig.background.gradient.color);

            if (orig.background.transparency > 0 && orig.background.transparency < 100) {
                if (orig.background.source === COLOR_SOURCE.DOMINANT) {
                    next.background.transparency = adjustGlassTransparency(orig.background.transparency, 0.88);
                } else {
                    // Dark translucent glass needs stronger frosting on a light
                    // desktop (gamma 0.78); light highlights becoming dark
                    // overlays match Oklab lightness contrast at gamma 0.85.
                    const gamma = origBgL < 0.5 ? 0.78 : 0.85;
                    next.background.transparency = adjustGlassTransparency(orig.background.transparency, gamma);
                }
            }
        }

        if (!isFieldInherited(orig, 'border') && orig.border.source !== COLOR_SOURCE.THEME) {
            const parsedBorder = parseColor(orig.border.color);
            const origBorderL = parsedBorder ? rgbToOklch(parsedBorder.slice(0, 3))[0] : 1;

            if (orig.border.source !== COLOR_SOURCE.ACCENT)
                next.border.color = invertColorOklch(orig.border.color);

            if (orig.border.transparency > 0 && orig.border.transparency < 100) {
                const gamma = origBorderL >= 0.5 ? 0.85 : 0.78;
                next.border.transparency = adjustGlassTransparency(orig.border.transparency, gamma);
            }
        }

        if (!isFieldInherited(orig, 'text') && orig.text.source !== COLOR_SOURCE.THEME) {
            if (orig.text.source !== COLOR_SOURCE.ACCENT)
                next.text.color = invertColorOklch(orig.text.color);
        }

        for (const field of EFFECT_FIELDS) {
            if (!isFieldInherited(orig, field) && orig[field])
                next[field] = transformShadowEffect(orig[field], {isGlow: field === 'glow'});
        }

        for (const [key, value] of Object.entries(next.options)) {
            if (OPTION_META.colorOptionKeys.has(key) && typeof value === 'string' && value !== '')
                next.options[key] = invertColorOklch(value);
        }

        // Panel and menu light theme options (matching existing Midday behavior).
        if (id === 'taskbar-bar-normal') {
            next.options['panel-theme'] = 'light';
            next.options['panel-theme-follow-system'] = false;
        } else if (id === 'dock-bar-normal') {
            next.options['dock-panel-theme'] = 'light';
            next.options['dock-panel-theme-follow-system'] = false;
        } else if (id === 'startMenu-popups-normal' && next.options['start-menu-theme'] === 'dark') {
            next.options['start-menu-theme'] = 'light';
        }

        middayStyles[id] = next;
    }

    // Pass 2: refine text (WCAG AA) and opaque border contrast against each
    // state's effective background resolved via styleInheritance.js.
    for (const id of source.order) {
        const orig = source.styles[id];
        const next = middayStyles[id];
        const effOrig = effectiveStyle(source.styles, id);
        const effNext = effectiveStyle(middayStyles, id);
        const newBgSwatches = effectiveBackgroundSwatches(effNext, {light: true});
        const oldBgSwatches = effectiveBackgroundSwatches(effOrig, {light: false});

        if (!isFieldInherited(orig, 'text') && next.text.source === COLOR_SOURCE.CUSTOM) {
            const adjusted = ensureTextContrast(
                next.text.color, next.text.transparency, newBgSwatches, WCAG_AA_TEXT_CONTRAST);
            next.text.color = adjusted.color;
            next.text.transparency = adjusted.transparency;
        }

        if (!isFieldInherited(orig, 'border') && next.border.source === COLOR_SOURCE.CUSTOM &&
            next.border.width > 0 && next.border.transparency < 50) {
            next.border.color = ensureBorderContrast(
                next.border.color, orig.border.color, oldBgSwatches, newBgSwatches);
        }
    }

    return normalizeSet({
        ...source,
        name: 'Midday Glass',
        styles: middayStyles,
        partsRevision: SET_PARTS_REVISION,
    });
}

// --- Minimal diffing against newStyle('') and JS formatting ---

function diffObject(actual, base) {
    const out = {};
    for (const [key, value] of Object.entries(actual)) {
        const baseValue = base[key];
        if (value && typeof value === 'object' && !Array.isArray(value) &&
            baseValue && typeof baseValue === 'object' && !Array.isArray(baseValue)) {
            const nested = diffObject(value, baseValue);
            if (Object.keys(nested).length)
                out[key] = nested;
        } else if (!sameValue(value, baseValue)) {
            out[key] = value;
        }
    }
    return out;
}

export function diffStyleFromNew(style) {
    const fresh = newStyle('');
    const diff = {};
    if (style.name)
        diff.name = style.name;

    for (const field of ['background', 'blur', 'border', 'text', 'font']) {
        const sub = diffObject(style[field], fresh[field]);
        if (Object.keys(sub).length)
            diff[field] = sub;
    }

    for (const field of ['textHalign', 'textValign', 'radius', 'padding', 'margin']) {
        if (!sameValue(style[field], fresh[field]))
            diff[field] = style[field];
    }

    if (Object.keys(style.options).length)
        diff.options = style.options;

    for (const field of EFFECT_FIELDS) {
        if (style[field])
            diff[field] = style[field];
    }

    if (style.highlightEffect)
        diff.highlightEffect = style.highlightEffect;

    if (style.inherit?.length)
        diff.inherit = style.inherit;

    return diff;
}

export function diffSetStyles(set) {
    const out = {};
    for (const id of set.order)
        out[id] = diffStyleFromNew(set.styles[id]);
    return out;
}

function jsString(text) {
    if (text.includes("'") && !text.includes('"'))
        return `"${text.replace(/\\/g, '\\\\')}"`;
    return `'${text.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

function jsKey(key) {
    return /^[a-zA-Z_$][\w$]*$/.test(key) ? key : jsString(key);
}

function formatValue(value, indent, {wrapName = false} = {}) {
    const pad = ' '.repeat(indent);
    const inner = ' '.repeat(indent + 4);
    if (value === null)
        return 'null';
    if (typeof value === 'string')
        return wrapName ? `N_(${jsString(value)})` : jsString(value);
    if (typeof value === 'number' || typeof value === 'boolean')
        return String(value);
    if (Array.isArray(value))
        return `[${value.map(item => formatValue(item, indent)).join(', ')}]`;
    const entries = Object.entries(value);
    if (!entries.length)
        return '{}';
    const lines = entries.map(([k, v]) =>
        `${inner}${jsKey(k)}: ${formatValue(v, indent + 4, {wrapName: k === 'name' && indent === 4})},`);
    return `{\n${lines.join('\n')}\n${pad}}`;
}

export function formatBuiltinStyleSets({midnightSet, middaySet}) {
    const midnightDiff = diffSetStyles(midnightSet);
    const middayDiff = diffSetStyles(middaySet);

    // Self-check: round-tripping the diffed sets through normalizeSet must
    // match the full normalized sets exactly.
    const checkRoundTrip = (name, diffStyles, expected) => {
        const rebuilt = normalizeSet({
            name,
            partsRevision: SET_PARTS_REVISION,
            styles: diffStyles,
            settings: expected.settings,
        });
        if (!sameValue(rebuilt, expected))
            throw new Error(`Round-trip mismatch for ${name}`);
    };
    checkRoundTrip('Midnight Glass', midnightDiff, midnightSet);
    checkRoundTrip('Midday Glass', middayDiff, middaySet);

    const settingsEntries = Object.entries(midnightSet.settings)
        .map(([k, v]) => `    ${jsKey(k)}: ${jsString(v)},`)
        .join('\n');

    return [
        '// SPDX-License-Identifier: GPL-2.0-or-later',
        '// Copyright (C) 2026 sultech',
        '',
        '// The sets that come with the extension: Midnight Glass and Midnight Glass',
        '// Boxes in the dark panel theme and Midday Glass in the light one. Each is',
        '// plain data, read through normalizeSet() of styles.js like a set of the',
        '// user. Midnight Glass is the user\'s own tuned set; Midday Glass is derived',
        '// from it by perceptual OKLCH light-mode conversion. Regenerate them with',
        '// tools/generate-builtin-sets.js instead of editing the values by hand.',
        '// Fields a style leaves out take the values of a new style.',
        '',
        '// Names are translated where they are shown.',
        'const N_ = text => text;',
        '',
        '// The parts revision the styles below are written in (styles.js).',
        `const PARTS_REVISION = ${SET_PARTS_REVISION};`,
        '',
        '// The settings the sets carry besides their styles, as printed GVariants.',
        '// Keys left out return to their defaults when a set is applied.',
        `const GLASS_SETTINGS = Object.freeze({\n${settingsEntries}\n});`,
        '',
        `const MIDNIGHT_STYLES = ${formatValue(midnightDiff, 0)};`,
        '',
        `const MIDDAY_STYLES = ${formatValue(middayDiff, 0)};`,
        '',
        'const MIDNIGHT = {',
        "    name: N_('Midnight Glass'),",
        '    partsRevision: PARTS_REVISION,',
        '    styles: MIDNIGHT_STYLES,',
        '    settings: GLASS_SETTINGS,',
        '};',
        '',
        'const MIDNIGHT_BOXES = {',
        '    ...MIDNIGHT,',
        "    name: N_('Midnight Glass Boxes'),",
        '};',
        '',
        'const MIDDAY = {',
        "    name: N_('Midday Glass'),",
        '    partsRevision: PARTS_REVISION,',
        '    styles: MIDDAY_STYLES,',
        '    settings: GLASS_SETTINGS,',
        '};',
        '',
        'export const BUILTIN_SETS = Object.freeze({',
        '    midnight: MIDNIGHT,',
        '    midnightBoxes: MIDNIGHT_BOXES,',
        '    midday: MIDDAY,',
        '});',
        '',
    ].join('\n');
}

export function generateFromDconfText(dconfText) {
    const sections = parseDconfDump(dconfText);
    const extracted = extractMidnightSet(sections);
    const midnightSet = cleanMidnightSet(extracted);
    const middaySet = toMiddaySet(midnightSet);
    const source = formatBuiltinStyleSets({midnightSet, middaySet});
    return {midnightSet, middaySet, source};
}

function main(args) {
    let inputPath = null;
    let outputPath = DEFAULT_OUTPUT_PATH;
    let toStdout = false;

    for (let i = 0; i < args.length; i++) {
        const arg = args[i];
        if (arg === '--stdout') {
            toStdout = true;
        } else if (arg === '--out' || arg === '-o') {
            outputPath = args[++i];
        } else if (arg === '--help' || arg === '-h') {
            globalThis.print('Usage: gjs -m tools/generate-builtin-sets.js <dconf-dump.ini> [--out <path> | --stdout]');
            return;
        } else if (!arg.startsWith('-') && !inputPath) {
            inputPath = arg;
        } else {
            throw new Error(`Unexpected argument: ${arg}`);
        }
    }

    if (!inputPath)
        throw new Error('Usage: gjs -m tools/generate-builtin-sets.js <dconf-dump.ini> [--out <path> | --stdout]');

    const [, bytes] = GLib.file_get_contents(inputPath);
    const dconfText = new TextDecoder().decode(bytes);
    const {source} = generateFromDconfText(dconfText);

    if (toStdout) {
        globalThis.print(source.trimEnd());
    } else {
        GLib.file_set_contents(outputPath, source);
        globalThis.print(`Wrote ${outputPath}`);
    }
}

const mainUri = System.programPath
    ? GLib.filename_to_uri(GLib.canonicalize_filename(System.programPath, null), null)
    : null;
if (mainUri === import.meta.url)
    main(System.programArgs);
