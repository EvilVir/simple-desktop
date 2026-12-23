// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Adw from 'gi://Adw';

import {FOLDER_ICON_POSITION_LIMIT} from '../shared/folderIconStyles.js';

// A spin row for a folder icon position (shared/folderIconStyles.js:
// folderIconPositionIndex). Zero picks no app, so the row steps over it:
// down from 1 goes to -1 and up from -1 to 1; any other 0, typed or stored,
// shows and counts as 1. write(position) gets each new position the user
// sets; show(position) puts a position on the row without writing it.
export function folderIconPositionRow({title, value, write}) {
    const row = Adw.SpinRow.new_with_range(-FOLDER_ICON_POSITION_LIMIT, FOLDER_ICON_POSITION_LIMIT, 1);
    row.title = title;
    let shown = 1;
    let syncing = false;
    const show = position => {
        shown = Number.isInteger(position) && position !== 0 ? position : 1;
        syncing = true;
        row.value = shown;
        syncing = false;
    };
    row.connect('notify::value', () => {
        if (syncing)
            return;

        const previous = shown;
        let position = Math.round(row.value);
        if (position === 0)
            position = previous === 1 ? -1 : 1;
        show(position);
        if (position !== previous)
            write(position);
    });
    show(value);
    return {row, show};
}
