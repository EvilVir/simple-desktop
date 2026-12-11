// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {HIGHLIGHT_BLUR_SETTINGS} from '../shared/classicHighlightSettings.js';
import {ClonedHighlightBlurSurface, HighlightBlurSurface} from './highlightBlurSurface.js';
import {
    connectHighlightCloneChanged,
    disconnectHighlightCloneChanged,
    findHighlightClone,
} from './highlightCloneRegistry.js';

// Glass highlights are always present and only get a colour from the style of
// their item, so a highlight counts as shown only while it paints something
// on a monitor. A blur has no texture to sample outside every monitor.
function highlightIsPainted(target, paintTransparent) {
    if (!target.mapped || target.opacity === 0 || !target.peek_stage_views().length)
        return false;

    if (paintTransparent)
        return true;

    const node = target.get_theme_node();
    return node.get_background_color().alpha > 0 ||
        node.get_background_gradient()[0] !== St.GradientType.NONE ||
        node.get_border_color(St.Side.TOP).alpha > 0;
}

// A layer that a custom highlight color fills opaquely hides what is below
// it, so it gets no blur, as an opaque popup gets none. Its controller sets
// the flag with every style, and a new style re-syncs the blur.
function highlightWantsBlur(target, paintTransparent) {
    return !(target._highlightOpaqueCustom && target.opacity === 255) &&
        highlightIsPainted(target, paintTransparent);
}

const CACHING_REDIRECTS = Clutter.OffscreenRedirect.ALWAYS | Clutter.OffscreenRedirect.ON_IDLE;
const redirectHolds = new Map();

// A backdrop blur samples the framebuffer below it, which is empty while an
// ancestor such as the panel is painted into an offscreen buffer first.
function holdRedirects(target) {
    const held = [];
    for (let actor = target.get_parent(); actor; actor = actor.get_parent()) {
        const hold = redirectHolds.get(actor);
        if (hold) {
            hold.count++;
            held.push(actor);
        } else if (actor.offscreen_redirect & CACHING_REDIRECTS) {
            redirectHolds.set(actor, {count: 1, redirect: actor.offscreen_redirect});
            actor.offscreen_redirect &= ~CACHING_REDIRECTS;
            held.push(actor);
        }
    }
    return held;
}

function releaseRedirects(held) {
    for (const actor of held) {
        const hold = redirectHolds.get(actor);
        if (--hold.count > 0)
            continue;

        redirectHolds.delete(actor);
        actor.offscreen_redirect = hold.redirect;
    }
}

export function highlightBlurEnabled(settings, keys = HIGHLIGHT_BLUR_SETTINGS) {
    return settings.get_boolean(keys.enabled) &&
        settings.get_int(keys.radius) > 0 &&
        !settings.get_boolean('windows-xp-theme-enabled');
}

// Owns a blur surface below each given highlight and keeps one only while
// that highlight is shown, so an idle taskbar carries no blur effect at all.
export class HighlightBlur {
    constructor({settings, targets, keys = HIGHLIGHT_BLUR_SETTINGS, transparencyKey = null}) {
        this._settings = settings;
        this._keys = keys;
        this._transparencyKey = transparencyKey;
        this._surfaces = new Map(targets.map(target => [target, null]));
        this._held = new Map();
        this._overrides = new Map();
        this._appliedOptions = new Map();
        this._syncLaterId = 0;
        this._createLaterId = 0;
        this._waiting = new Set();
        this._afterUpdateId = 0;
    }

    enable() {
        const watchedKeys = [this._keys.enabled, this._keys.radius, 'windows-xp-theme-enabled'];
        if (this._transparencyKey)
            watchedKeys.push(this._transparencyKey);
        for (const key of watchedKeys)
            this._settings.connectObject(`changed::${key}`, () => this._queueSync(), this);
        for (const target of this._surfaces.keys()) {
            target.connectObject(
                'notify::mapped', () => this._queueSync(),
                'notify::opacity', () => this._queueSync(),
                'stage-views-changed', () => this._queueSync(),
                'style-changed', () => this._queueSync(),
                'destroy', () => this.destroy({targetsDestroyed: true}),
                this
            );
        }
        connectHighlightCloneChanged(this, (source, removed) => {
            if (removed) {
                for (const [target, surface] of this._surfaces) {
                    if (surface?.cloneEntry?.source === source)
                        this._destroySurface(target, surface);
                }
            }
            this._queueSync();
        });
        this._queueSync();
    }

    // A state style owns its blur. Removing its override restores the
    // scoped highlight settings, including their live changes.
    setTargetOverride(target, options) {
        if (!this._surfaces?.has(target))
            return;

        const previous = this._overrides.get(target);
        if (options) {
            if (previous && previous.enabled === options.enabled &&
                previous.radius === options.radius && previous.mode === options.mode)
                return;
            this._overrides.set(target, options);
        } else if (!this._overrides.delete(target)) {
            return;
        }
        this._queueSync();
    }

    destroy({targetsDestroyed = false} = {}) {
        if (!this._surfaces)
            return;

        for (const id of [this._syncLaterId, this._createLaterId]) {
            if (id)
                global.compositor.get_laters().remove(id);
        }
        this._syncLaterId = 0;
        this._createLaterId = 0;
        if (this._afterUpdateId) {
            global.stage.disconnect(this._afterUpdateId);
            this._afterUpdateId = 0;
        }
        disconnectHighlightCloneChanged(this);
        this._settings.disconnectObject(this);
        for (const [target, surface] of this._surfaces) {
            target.disconnectObject(this);
            this._destroySurface(target, surface, targetsDestroyed);
        }
        this._surfaces = null;
        this._overrides = null;
        this._appliedOptions = null;
        this._waiting = null;
        this._held = null;
        this._settings = null;
    }

    _queueSync() {
        if (this._syncLaterId)
            return;

        this._syncLaterId = global.compositor.get_laters().add(
            Meta.LaterType.BEFORE_REDRAW,
            () => {
                this._syncLaterId = 0;
                this._sync();
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    // A surface goes away in the frame its highlight does. One is created a
    // frame later, once the layout of a new target has settled, because
    // Clutter warns about actors added to a target that is still waiting for
    // its allocation.
    _enabled() {
        return highlightBlurEnabled(this._settings, this._keys) &&
            (!this._transparencyKey || this._settings.get_int(this._transparencyKey) > 0);
    }

    _defaultOptions() {
        return {
            enabled: this._enabled(),
            radius: this._settings.get_int(this._keys.radius),
            mode: 'dynamic',
        };
    }

    _visibleOptions(target, fallback, xpTheme) {
        const options = this._overrides.get(target) ?? fallback;
        return !xpTheme && options.enabled && options.radius > 0 &&
            highlightWantsBlur(target, Boolean(this._transparencyKey)) ? options : null;
    }

    _sync() {
        const fallback = this._defaultOptions();
        const xpTheme = this._settings.get_boolean('windows-xp-theme-enabled');
        for (const [target, surface] of this._surfaces) {
            const options = this._visibleOptions(target, fallback, xpTheme);
            if (!options || (surface && (surface.cloneEntry ?? null) !== findHighlightClone(target)))
                this._destroySurface(target, surface);
        }
        const pending = new Map();
        for (const [target, surface] of this._surfaces) {
            const options = this._visibleOptions(target, fallback, xpTheme);
            if (!options)
                continue;

            const applied = this._appliedOptions.get(target);
            if (!surface) {
                pending.set(target, options);
            } else if (applied.radius !== options.radius || applied.mode !== options.mode) {
                surface.update(options);
                this._appliedOptions.set(target, options);
            }
        }
        this._createClonedSurfaces(pending);
        if (pending.size && !this._createLaterId) {
            this._createLaterId = global.compositor.get_laters().add(
                Meta.LaterType.IDLE,
                () => {
                    this._createLaterId = 0;
                    this._createSurfaces();
                    return GLib.SOURCE_REMOVE;
                }
            );
        }
    }

    // The blur of an item shown through a clone follows the clone from the
    // frame the clone appears in, so it is not left for a later.
    _createClonedSurfaces(pending) {
        for (const [target, options] of pending) {
            if (findHighlightClone(target) &&
                target.has_allocation() && target.get_width())
                this._createSurface(target, options);
        }
    }

    _createSurfaces() {
        const fallback = this._defaultOptions();
        const xpTheme = this._settings.get_boolean('windows-xp-theme-enabled');
        for (const [target, surface] of this._surfaces) {
            if (surface)
                continue;

            const options = this._visibleOptions(target, fallback, xpTheme);
            if (!options)
                continue;

            if (!target.has_allocation() || !target.get_width()) {
                this._waitForAllocation(target);
                continue;
            }

            this._createSurface(target, options);
        }
    }

    _createSurface(target, blurOptions) {
        const cloneEntry = findHighlightClone(target);
        const options = {
            target,
            getMonitorIndex: () => Math.max(0, Main.layoutManager.findIndexForActor(target)),
        };
        const created = cloneEntry
            ? new ClonedHighlightBlurSurface({...options, cloneEntry})
            : new HighlightBlurSurface(options);
        created.enable();
        created.update(blurOptions);
        this._surfaces.set(target, created);
        this._appliedOptions.set(target, blurOptions);
        this._held.set(target, holdRedirects(created.actor));
    }

    // A relayout that leaves the box of a target as it was reports no
    // allocation change, so the wait ends with the first update of the stage
    // that finds the target allocated.
    _waitForAllocation(target) {
        this._waiting.add(target);
        if (this._afterUpdateId)
            return;

        this._afterUpdateId = global.stage.connect('after-update', () => {
            const size = this._waiting.size;
            for (const waiting of this._waiting) {
                if (waiting.has_allocation())
                    this._waiting.delete(waiting);
            }
            if (this._waiting.size === size)
                return;

            if (!this._waiting.size) {
                global.stage.disconnect(this._afterUpdateId);
                this._afterUpdateId = 0;
            }
            this._queueSync();
        });
    }

    _destroySurface(target, surface, targetsDestroyed = false) {
        if (!surface)
            return;

        releaseRedirects(this._held.get(target));
        this._held.delete(target);
        surface.destroy({actorsDestroyed: targetsDestroyed});
        this._surfaces.set(target, null);
        this._appliedOptions.delete(target);
    }
}
