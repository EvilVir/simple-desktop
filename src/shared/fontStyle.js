// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Pango from 'gi://Pango';

const PANGO_FONT_STYLES = new Map([
    [Pango.Style.NORMAL, 'normal'],
    [Pango.Style.OBLIQUE, 'oblique'],
    [Pango.Style.ITALIC, 'italic'],
]);

// The CSS declarations of a Pango font description, such as 'Cantarell
// Bold Italic 11'. Only the parts the description names are declared.
export function fontDescriptionStyle(fontName) {
    const font = Pango.FontDescription.from_string(fontName);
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
