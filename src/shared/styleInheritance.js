// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {STYLE_GROUPS} from './styleGroupData.js';
import {
    inheritableValue,
    librarySet,
    libraryStyle,
    newStyle,
    setInheritableValue,
    splitStyleRef,
} from './styles.js';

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

// The nearest state of a part the state inherits from, or null. In a part
// without Running, such as menu buttons, Active is a menu held open, so it
// follows Pressed.
export function parentState({states, inheritFromNormal}, state) {
    if (inheritFromNormal)
        return state === 'normal' ? null : 'normal';
    if (state === 'active' && !('running' in states) && 'pressed' in states)
        return 'pressed';
    for (let parent = STATE_PARENTS[state]; parent; parent = STATE_PARENTS[parent]) {
        if (parent in states)
            return parent;
    }
    return null;
}

// Each state style of the style groups by id: the id prefix of its part,
// its state and the states of its part.
const STYLE_STATES = new Map(STYLE_GROUPS.flatMap(group => group.parts.flatMap(part =>
    Object.keys(part.states).map(state =>
        [`${group.id}-${part.id}-${state}`, {prefix: `${group.id}-${part.id}`, state, part}]))));

// The style id of the state a state style inherits from, or null.
export function parentStyleId(styleId) {
    const info = STYLE_STATES.get(styleId);
    const parent = info ? parentState(info.part, info.state) : null;
    return parent ? `${info.prefix}-${parent}` : null;
}

// The style a state of a set draws, from the normalized styles of the set:
// its own fields over the style of the state it inherits from, whose root
// takes the fields of a new style. A state without a style draws that of
// the nearest state it inherits from; null where none has one.
export function effectiveStyle(styles, styleId) {
    const own = styles[styleId] ?? null;
    if (own && !own.inherit)
        return own;
    const parentId = parentStyleId(styleId);
    const parent = parentId ? effectiveStyle(styles, parentId) : null;
    if (!own)
        return parent;
    const style = {...own, options: {...own.options}};
    delete style.inherit;
    const base = parent ?? newStyle('');
    for (const field of own.inherit)
        setInheritableValue(style, field, inheritableValue(base, field));
    return style;
}

// The style a reference of the library draws (effectiveStyle), or null
// where it names no style.
export function libraryEffectiveStyle(library, ref) {
    const parts = splitStyleRef(ref);
    const styles = parts ? librarySet(library, parts.setRef)?.styles : null;
    return styles?.[parts.styleId] ? effectiveStyle(styles, parts.styleId) : null;
}

// Each place of the style groups, with the style id prefix of its part, its
// state and the states of its part.
const PLACE_STATES = new Map(STYLE_GROUPS.flatMap(group => group.parts.flatMap(part =>
    Object.entries(part.states).flatMap(([state, places]) => places.map(placeId =>
        [placeId, {prefix: `${group.id}-${part.id}`, state, part}])))));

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
    for (const [placeId, {prefix, state, part}] of PLACE_STATES) {
        const setRef = setOfPart.get(prefix);
        if (!setRef || assignments[placeId])
            continue;
        for (let parent = parentState(part, state); parent; parent = parentState(part, parent)) {
            const ref = `${setRef}/${prefix}-${parent}`;
            if (libraryStyle(library, ref)) {
                refs[placeId] = ref;
                break;
            }
        }
    }
    return refs;
}
