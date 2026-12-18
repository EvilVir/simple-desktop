// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {STYLE_GROUPS} from './styleGroupData.js';
import {libraryStyle} from './styles.js';

// The state each state of a part inherits from: the pointer states follow
// one another, and the lasting states branch off Running or Normal.
export const STATE_PARENTS = Object.freeze({
    running: 'normal',
    hover: 'running',
    pressed: 'hover',
    active: 'running',
    attention: 'running',
    touched: 'normal',
});

// The nearest state of a part the state inherits from, or null.
export function parentState(states, state) {
    for (let parent = STATE_PARENTS[state]; parent; parent = STATE_PARENTS[parent]) {
        if (parent in states)
            return parent;
    }
    return null;
}

// Each place of the style groups, with the style id prefix of its part, its
// state and the states of its part.
const PLACE_STATES = new Map(STYLE_GROUPS.flatMap(group => group.parts.flatMap(part =>
    Object.entries(part.states).flatMap(([state, places]) => places.map(placeId =>
        [placeId, {prefix: `${group.id}-${part.id}`, state, states: part.states}])))));

// The style references of the places without a style of their own whose
// part uses a set: the style of the nearest state of that set they inherit
// from. A part the set leaves unstyled keeps the look of the theme.
export function inheritedStyleRefs(library, assignments) {
    const setOfPart = new Map();
    for (const [placeId, ref] of Object.entries(assignments)) {
        const info = PLACE_STATES.get(placeId);
        if (info && !setOfPart.has(info.prefix))
            setOfPart.set(info.prefix, ref.slice(0, ref.lastIndexOf('/')));
    }
    const refs = {};
    for (const [placeId, {prefix, state, states}] of PLACE_STATES) {
        const setRef = setOfPart.get(prefix);
        if (!setRef || assignments[placeId])
            continue;
        for (let parent = parentState(states, state); parent; parent = parentState(states, parent)) {
            const ref = `${setRef}/${prefix}-${parent}`;
            if (libraryStyle(library, ref)) {
                refs[placeId] = ref;
                break;
            }
        }
    }
    return refs;
}
