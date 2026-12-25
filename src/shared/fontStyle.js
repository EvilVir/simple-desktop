// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Pango from 'gi://Pango';

const PANGO_FONT_STYLES = new Map([
    [Pango.Style.NORMAL, 'normal'],
    [Pango.Style.OBLIQUE, 'oblique'],
    [Pango.Style.ITALIC, 'italic'],
]);

// Pango.FontDescription.from_string marks the style, variant, weight and
// stretch as set even when the text leaves them out: '12' reads as
// 'Normal 12', and merged over a bold theme font it would drop the bold.
// A field counts as set here only when its value is not the default or the
// text names the default value.
const DEFAULT_NAMES = [
    [Pango.FontMask.STYLE, font => font.get_style() !== Pango.Style.NORMAL, /\b(roman|normal)\b/i],
    [Pango.FontMask.VARIANT, font => font.get_variant() !== Pango.Variant.NORMAL, null],
    [Pango.FontMask.WEIGHT, font => font.get_weight() !== Pango.Weight.NORMAL, /\b(regular|normal)\b/i],
    [Pango.FontMask.STRETCH, font => font.get_stretch() !== Pango.Stretch.NORMAL, null],
];

// The font of a font text, such as a style font or a font key: only the
// fields the text names are set.
export function namedFont(fontName) {
    const font = Pango.FontDescription.from_string(fontName);
    let unnamed = 0;
    for (const [mask, changed, name] of DEFAULT_NAMES) {
        if (!changed(font) && !name?.test(fontName))
            unnamed |= mask;
    }
    font.unset_fields(unnamed);
    return font;
}

// The CSS declarations of a Pango font description, such as 'Cantarell
// Bold Italic 11'. Only the parts the description names are declared.
export function fontDescriptionStyle(fontName) {
    const font = namedFont(fontName);
    const fields = font.get_set_fields();
    const declarations = [];
    if (fields & Pango.FontMask.FAMILY) {
        const families = font.get_family().split(',')
            .map(family => family.trim())
            .filter(family => family)
            .map(family => `"${family.replace(/["\\]/g, '\\$&')}"`);
        if (families.length > 0)
            declarations.push(`font-family: ${families.join(', ')};`);
    }
    if (fields & Pango.FontMask.WEIGHT)
        declarations.push(`font-weight: ${font.get_weight()};`);
    if (fields & Pango.FontMask.STYLE)
        declarations.push(`font-style: ${PANGO_FONT_STYLES.get(font.get_style())};`);
    if (fields & Pango.FontMask.SIZE && font.get_size() > 0) {
        const unit = font.get_size_is_absolute() ? 'px' : 'pt';
        declarations.push(`font-size: ${font.get_size() / Pango.SCALE}${unit};`);
    }
    return declarations.join(' ');
}
