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
    ['lead', N_('Single icon with counter')],
    ['first', N_('Single icon')],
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

// The arrangements that show one member, the one the icon position picks
// (app-folder-icon-position, or the folder's own iconPosition).
const SINGLE_ICON_STYLES = new Set(['first', 'lead']);

// The largest icon position either way, the range of the setting.
export const FOLDER_ICON_POSITION_LIMIT = 99;

export function isSingleIconStyle(style) {
    return SINGLE_ICON_STYLES.has(style);
}

// The index of the member an icon position picks among count members: 1 is
// the first and 2 the second, -1 the last and -2 the one before it. Zero
// (or anything but an integer) counts as 1, and a position past either end
// picks the nearest member. -1 when there are no members.
export function folderIconPositionIndex(position, count) {
    if (count < 1)
        return -1;

    const steps = Number.isInteger(position) && position !== 0 ? position : 1;
    const index = steps < 0 ? count + steps : steps - 1;
    return Math.min(count - 1, Math.max(0, index));
}

// The members a folder icon draws, in folder order: a single-icon
// arrangement draws the one its position picks among the members not hidden
// (all of them when every member is hidden); the others draw all members.
// The Shell icon and the preferences previews all pick through it.
export function folderIconMembers(style, position, members, hidden = null) {
    if (!isSingleIconStyle(style))
        return members;

    const shown = hidden?.size ? members.filter(member => !hidden.has(member)) : members;
    const candidates = shown.length ? shown : members;
    const index = folderIconPositionIndex(position, candidates.length);
    return index < 0 ? [] : [candidates[index]];
}

// Keep the original inset through 30%. Above that, increase the inset more
// slowly so the icons retain room at the widest setting.
export function folderIconContentExtent(padding) {
    const inset = Math.min(30, padding) + Math.max(0, padding - 30) / 2;
    return (100 - 2 * inset) / 100;
}
