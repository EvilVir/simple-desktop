// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {STYLE_PLACES} from './stylePlaces.js';

// Every part of the extension that can be given a style: the style places.
// The title names the element in the style editor of a set.

export const STYLE_ELEMENT_IDS = Object.freeze(STYLE_PLACES.map(entry => entry.id));

export function styleElement(id) {
    const entry = STYLE_PLACES.find(candidate => candidate.id === id);
    return entry ? {id: entry.id, title: entry.title} : null;
}
