// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {STYLE_GROUPS} from './styleGroupData.js';

// Each state of a part with a shape key has a key of its own: the normal
// state keeps the key of the part, every other state takes that key with
// the state appended. The style of a state feeds its key through the first
// place of the state; every place of the part reads the key of its state,
// and a state key left unset means the shape of the normal state.
//
// normalKeys maps the normal-state place of a part to the key of the part.
// Returns {feed, place, base, keysOf}: the keys the places feed, the key
// each place reads, the key of the part of each place, and every key of the
// part of a key, for change handlers.
export function stateShapeKeys(normalKeys) {
    const feed = {...normalKeys};
    const place = {...normalKeys};
    const base = {...normalKeys};
    for (const part of STYLE_GROUPS.flatMap(group => group.parts)) {
        const key = (part.states.normal ?? []).map(placeId => normalKeys[placeId]).find(Boolean);
        if (!key)
            continue;
        for (const [state, places] of Object.entries(part.states)) {
            const stateKey = state === 'normal' ? key : `${key}-${state}`;
            if (state !== 'normal' && places.length)
                feed[places[0]] = stateKey;
            // A place with a key of its own, such as each popup, keeps it.
            for (const placeId of places) {
                place[placeId] = normalKeys[placeId] ?? stateKey;
                base[placeId] = normalKeys[placeId] ?? key;
            }
        }
    }
    const keysOf = key => [key, ...Object.values(feed).filter(stateKey => stateKey.startsWith(`${key}-`))];
    return {
        feed: Object.freeze(feed),
        place: Object.freeze(place),
        base: Object.freeze(base),
        keysOf,
    };
}
