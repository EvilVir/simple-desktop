// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {
    STYLE_GROUPS, UNSTYLED, UNTOUCHED, isUntouchedStyle, parentState, parentStyleId, unstyledFields,
} from './styleGroupData.js';
import {
    INHERIT_FIELDS,
    inheritableValue,
    librarySet,
    libraryStyle,
    newStyle,
    setInheritableValue,
    splitStyleRef,
} from './styles.js';
import {isOptionsOnlyStyle} from './stylePlaces.js';
import {DEFAULT_ICON_SIZE} from './styleIconSize.js';

export {isUntouchedStyle, parentState, parentStyleId, unstyledFields};

// The fields of the look, which a style of only options leaves to the theme.
const LOOK_FIELDS = Object.freeze(['background', 'border', 'text', 'font', 'textAlign', 'blur', 'radius', 'padding',
    'margin', 'shadow', 'glow', 'iconShadow', 'textShadow']);

// Whether a field of a style switches anything on. A colour, width or
// radius kept below a switch that is off is parked: it draws nothing.
function fieldOn(style, field) {
    const value = inheritableValue(style, field);
    switch (field) {
    case 'background':
    case 'text':
        return value.source !== 'theme' || Boolean(value.transparency);
    case 'border':
        return value.source !== 'theme';
    case 'blur':
        return value.enabled;
    case 'font':
        return Boolean(value.family || value.size || value.weight || value.italic);
    case 'textAlign':
        return Boolean(value.textHalign || value.textValign);
    case 'iconSize':
        return value !== DEFAULT_ICON_SIZE;
    default:
        return value !== null && value !== undefined;
    }
}

// A style that switches nothing on, inheriting from no state that does,
// leaves its state untouched (user rule 2026-12-24): every field of its
// look is the theme's, as if the state had no style, whatever values it
// keeps parked below its switches. Its options still count.
function untouched(style) {
    if (INHERIT_FIELDS.some(field => fieldOn(style, field)))
        return style;
    return {...style, [UNSTYLED]: new Set([...LOOK_FIELDS, 'iconSize']), [UNTOUCHED]: true};
}

// The style a state of a set draws, from the normalized styles of the set:
// its own fields over the style of the state it inherits from, whose root
// takes the fields of a new style. A state without a style draws that of
// the nearest state it inherits from; null where none has one.
export function effectiveStyle(styles, styleId) {
    const own = styles[styleId] ?? null;
    if (own && !own.inherit)
        return untouched(own);
    const parentId = parentStyleId(styleId);
    const parent = parentId ? effectiveStyle(styles, parentId) : null;
    if (!own)
        return parent;
    const style = {...own, options: {...own.options}};
    delete style.inherit;
    const base = parent ?? newStyle('');
    for (const field of own.inherit)
        setInheritableValue(style, field, inheritableValue(base, field));
    // A parent whose style only holds options leaves its look untouched.
    const keepsLook = parent && isOptionsOnlyStyle(parent);
    const unstyled = own.inherit.filter(field => !parent || unstyledFields(parent).has(field) ||
        (keepsLook && LOOK_FIELDS.includes(field)));
    if (unstyled.length)
        style[UNSTYLED] = new Set(unstyled);
    return parent && !isUntouchedStyle(parent) ? style : untouched(style);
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
