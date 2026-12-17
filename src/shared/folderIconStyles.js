// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

const N_ = text => text;

export const FOLDER_ICON_STYLE_CHOICES = Object.freeze([
    ['grid', N_('Grid')],
    ['stack', N_('Stack')],
    ['fan', N_('Fan')],
    ['fan-pair', N_('Fan (Two Icons)')],
    ['duo', N_('Duo')],
    ['center', N_('Center Stack')],
    ['lead', N_('First Icon with Counter')],
    ['first', N_('First Icon')],
    ['custom', N_('Custom Icon')],
    ['row', N_('Row')],
    ['column', N_('Column')],
    ['triangle', N_('Triangle')],
    ['inverted-triangle', N_('Inverted Triangle')],
    ['main-strip', N_('Main and Strip')],
    ['main-column', N_('Main and Column')],
    ['corner-peek', N_('Corner Peek')],
    ['diamond', N_('Diamond')],
    ['five', N_('Five')],
    ['carousel', N_('Carousel')],
    ['smile', N_('Smile')],
    ['crown', N_('Crown')],
    ['pair-row', N_('Pair Row')],
    ['pair-column', N_('Pair Column')],
    ['split', N_('Split')],
    ['mosaic', N_('Mosaic')],
]);

// Keep the original inset through 30%. Above that, increase the inset more
// slowly so the icons retain room at the widest setting.
export function folderIconContentExtent(padding) {
    const inset = Math.min(30, padding) + Math.max(0, padding - 30) / 2;
    return (100 - 2 * inset) / 100;
}
