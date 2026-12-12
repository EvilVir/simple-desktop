// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

const entries = new Map();
const listeners = new Map();

// The hover animation paints an item through a clone. A blur effect inside
// that clone samples the framebuffer below the place of the source, not
// below the clone, so the highlight blur of such an item has to be drawn
// next to the clone instead.
export function registerHighlightClone(source, entry) {
    entries.set(source, {...entry, source});
    for (const callback of [...listeners.values()])
        callback(source, false);
}

export function unregisterHighlightClone(source) {
    if (!entries.delete(source))
        return;

    for (const callback of [...listeners.values()])
        callback(source, true);
}

export function findHighlightClone(actor) {
    for (let current = actor; current; current = current.get_parent()) {
        const entry = entries.get(current);
        if (entry)
            return entry;
    }
    return null;
}

export function connectHighlightCloneChanged(owner, callback) {
    listeners.set(owner, callback);
}

export function disconnectHighlightCloneChanged(owner) {
    listeners.delete(owner);
}
