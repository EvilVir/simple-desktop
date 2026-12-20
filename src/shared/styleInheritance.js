// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {STYLE_GROUPS, parentState, parentStyleId} from './styleGroupData.js';
import {
    inheritableValue,
    librarySet,
    libraryStyle,
    newStyle,
    setInheritableValue,
    splitStyleRef,
} from './styles.js';

export {parentState, parentStyleId};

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
