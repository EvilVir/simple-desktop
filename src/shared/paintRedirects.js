// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';

const CACHING_REDIRECTS = Clutter.OffscreenRedirect.ALWAYS | Clutter.OffscreenRedirect.ON_IDLE;
const redirectHolds = new WeakMap();

// Whether the actor paints into a buffer of its own size first, which cuts
// off whatever its effects draw past it (every St.Label does).
export function hasCachingRedirect(actor) {
    return Boolean(actor.offscreen_redirect & CACHING_REDIRECTS);
}

export function holdCachingRedirect(actor) {
    const hold = redirectHolds.get(actor);
    if (hold) {
        hold.count++;
        return true;
    }

    const redirect = actor.offscreen_redirect;
    if (!(redirect & CACHING_REDIRECTS))
        return false;

    redirectHolds.set(actor, {count: 1, redirect});
    actor.offscreen_redirect = redirect & ~CACHING_REDIRECTS;
    return true;
}

export function releaseCachingRedirect(actor) {
    const hold = redirectHolds.get(actor);
    if (!hold || --hold.count > 0)
        return;

    redirectHolds.delete(actor);
    actor.offscreen_redirect = hold.redirect;
}
