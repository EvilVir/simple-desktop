// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import GLib from 'gi://GLib';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {BeforeRedraw} from './panelLayoutUpdater.js';
import {HIGHLIGHT_BLUR_SETTINGS} from '../shared/highlightSettings.js';
import {parseColor} from '../shared/surfaceStyle.js';
import {ClonedHighlightBlurSurface, HighlightBlurSurface} from './highlightBlurSurface.js';
import {holdCachingRedirect, releaseCachingRedirect} from './panelPaintRedirects.js';
import {
    connectHighlightCloneChanged,
    disconnectHighlightCloneChanged,
    findHighlightClone,
} from './highlightCloneRegistry.js';

// Highlight layers are always present and only get a colour from the style of
// their item, so a highlight counts as shown only while it paints something
// on a monitor, or while its style asks for a blur under the colour None. A blur has no texture to sample outside every monitor.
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

// A backdrop blur samples the framebuffer below it, which is empty while an
// ancestor such as the panel is painted into an offscreen buffer first.
function holdRedirects(target) {
    const held = [];
    for (let actor = target.get_parent(); actor; actor = actor.get_parent()) {
        if (holdCachingRedirect(actor))
            held.push(actor);
    }
    return held;
}

function releaseRedirects(held) {
    for (const actor of held)
        releaseCachingRedirect(actor);
}

function sameBlur(first, second) {
    return first.radius === second.radius && first.mode === second.mode &&
        (first.opacity ?? 1) === (second.opacity ?? 1) &&
        Boolean(first.unfilled) === Boolean(second.unfilled);
}

// How long a surface is kept parked after its highlight hid, in ms.
const PARK_TIME = 10000;

export function highlightBlurEnabled(settings, keys = HIGHLIGHT_BLUR_SETTINGS) {
    return settings.get_boolean(keys.enabled) &&
        settings.get_int(keys.radius) > 0 &&
        !settings.get_boolean('windows-xp-theme-enabled');
}

// Owns a blur surface below each given highlight and shows one only while
// that highlight is shown. A surface whose highlight hides is parked (out
// of the stage, see NativeBlurSurface.park) for the next showing, so a hover
// does not build and tear down a blur each time; it goes when it stays
// unused for PARK_TIME, the settings change or the blur is destroyed, so an
// idle taskbar carries no blur effect at all.
export class HighlightBlur {
    constructor({settings, targets, keys = HIGHLIGHT_BLUR_SETTINGS, fillKeys = null}) {
        this._settings = settings;
        this._keys = keys;
        // The keys of the fill of a target that blurs only below a
        // translucent one, whatever its theme node paints:
        // {transparency, color, gradientEnabled, gradientColor}.
        this._fillKeys = fillKeys;
        this._surfaces = new Map(targets.map(target => [target, null]));
        this._held = new Map();
        this._overrides = new Map();
        this._appliedOptions = new Map();
        this._syncBeforeRedraw = new BeforeRedraw(() => this._sync());
        this._waiting = new Set();
        this._afterUpdateId = 0;
        // Parked surfaces: {target, time} by surface.
        this._parked = new Map();
        this._expireId = 0;
    }

    enable() {
        const watchedKeys = [this._keys.enabled, this._keys.radius, this._keys.opacity, this._keys.mode,
            this._keys.source, 'windows-xp-theme-enabled']
            .filter(Boolean);
        if (this._fillKeys) {
            const {transparency, color, gradientEnabled, gradientColor} = this._fillKeys;
            watchedKeys.push(transparency, color, gradientEnabled, gradientColor);
        }
        for (const key of watchedKeys) {
            this._settings.connectObject(`changed::${key}`, () => {
                this._destroyParked();
                this._queueSync();
            }, this);
        }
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
                        this._parkSurface(target, surface);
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
                sameBlur(previous, options))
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

        this._syncBeforeRedraw.cancel();
        if (this._afterUpdateId) {
            global.stage.disconnect(this._afterUpdateId);
            this._afterUpdateId = 0;
        }
        disconnectHighlightCloneChanged(this);
        this._settings.disconnectObject(this);
        this._destroyParked(targetsDestroyed);
        for (const [target, surface] of this._surfaces) {
            target.disconnectObject(this);
            this._destroySurface(target, surface, targetsDestroyed);
        }
        this._surfaces = null;
        this._overrides = null;
        this._appliedOptions = null;
        this._waiting = null;
        this._parked = null;
        this._held = null;
        this._settings = null;
    }

    _queueSync() {
        this._syncBeforeRedraw.queue();
    }

    // A surface goes away in the frame its highlight does and comes in the
    // first frame its target is allocated, so the blur shows with the fill.
    // A target still waiting for its allocation is left for the next update,
    // because Clutter warns about actors added to it before then.
    _enabled() {
        return highlightBlurEnabled(this._settings, this._keys) && (!this._fillKeys || this._fillTranslucent());
    }

    _fillTranslucent() {
        const {transparency, color, gradientEnabled, gradientColor} = this._fillKeys;
        const colors = this._settings.get_boolean(gradientEnabled) ? [color, gradientColor] : [color];
        return this._settings.get_int(transparency) > 0 ||
            colors.some(key => (parseColor(this._settings.get_string(key))?.[3] ?? 1) < 1);
    }

    _defaultOptions() {
        return {
            enabled: this._enabled(),
            radius: this._settings.get_int(this._keys.radius),
            // The highlights of the buttons have no mode of their own.
            mode: this._keys.mode ? this._settings.get_string(this._keys.mode) : 'dynamic',
            unfilled: Boolean(this._keys.source) && this._settings.get_string(this._keys.source) === 'none',
            opacity: this._keys.opacity ? this._settings.get_int(this._keys.opacity) / 100 : 1,
        };
    }

    _visibleOptions(target, fallback, xpTheme) {
        const options = this._overrides.get(target) ?? fallback;
        return !xpTheme && options.enabled && options.radius > 0 && (options.opacity ?? 1) > 0 &&
            highlightWantsBlur(target, Boolean(this._fillKeys || options.unfilled || target._highlightUnfilled))
            ? options : null;
    }

    _sync() {
        const fallback = this._defaultOptions();
        const xpTheme = this._settings.get_boolean('windows-xp-theme-enabled');
        for (const [target, surface] of this._surfaces) {
            const options = this._visibleOptions(target, fallback, xpTheme);
            if (!options || (surface && (surface.cloneEntry ?? null) !== findHighlightClone(target)))
                this._parkSurface(target, surface);
        }
        for (const [target, surface] of this._surfaces) {
            const options = this._visibleOptions(target, fallback, xpTheme);
            if (!options) {
                this._stopWaiting(target);
                continue;
            }

            const applied = this._appliedOptions.get(target);
            if (!surface) {
                if (target.has_allocation() && target.get_width())
                    this._showSurface(target, options);
                else
                    this._waitForAllocation(target);
            } else if (!sameBlur(applied, options)) {
                surface.update(options);
                this._appliedOptions.set(target, options);
            }
        }
    }

    _showSurface(target, blurOptions) {
        const cloneEntry = findHighlightClone(target);
        let surface = this._takeParked(target, Boolean(cloneEntry));
        if (surface) {
            surface.unpark(cloneEntry);
        } else {
            const options = {
                target,
                getMonitorIndex: () => Math.max(0, Main.layoutManager.findIndexForActor(target)),
            };
            surface = cloneEntry
                ? new ClonedHighlightBlurSurface({...options, cloneEntry})
                : new HighlightBlurSurface(options);
            surface.enable();
        }
        surface.update(blurOptions);
        this._surfaces.set(target, surface);
        this._appliedOptions.set(target, blurOptions);
        this._held.set(target, holdRedirects(surface.actor));
    }

    // The parked surface of a target for a highlight shown through a clone
    // or in place.
    _takeParked(target, cloned) {
        for (const [surface, parked] of this._parked) {
            if (parked.target === target && (surface instanceof ClonedHighlightBlurSurface) === cloned) {
                this._parked.delete(surface);
                return surface;
            }
        }
        return null;
    }

    _parkSurface(target, surface) {
        if (!surface)
            return;

        releaseRedirects(this._held.get(target));
        this._held.delete(target);
        surface.park();
        this._surfaces.set(target, null);
        this._appliedOptions.delete(target);
        this._parked.set(surface, {target, time: GLib.get_monotonic_time()});
        this._queueExpiry();
    }

    _queueExpiry(delay = PARK_TIME) {
        if (this._expireId)
            return;

        this._expireId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, delay, () => {
            this._expireId = 0;
            const now = GLib.get_monotonic_time();
            let next = Infinity;
            for (const [surface, {time}] of this._parked) {
                const left = PARK_TIME - (now - time) / 1000;
                if (left > 0) {
                    next = Math.min(next, left);
                } else {
                    this._parked.delete(surface);
                    surface.destroy();
                }
            }
            if (this._parked.size)
                this._queueExpiry(Math.ceil(next));
            return GLib.SOURCE_REMOVE;
        });
    }

    _destroyParked(targetsDestroyed = false) {
        if (this._expireId) {
            GLib.source_remove(this._expireId);
            this._expireId = 0;
        }
        for (const surface of this._parked.keys())
            surface.destroy({actorsDestroyed: targetsDestroyed});
        this._parked.clear();
    }

    // A relayout that leaves the box of a target as it was reports no
    // allocation change, so the wait ends with the first update of the stage
    // that finds the target allocated with a width.
    _waitForAllocation(target) {
        this._waiting.add(target);
        if (this._afterUpdateId)
            return;

        this._afterUpdateId = global.stage.connect('after-update', () => {
            const size = this._waiting.size;
            for (const waiting of this._waiting) {
                if (waiting.has_allocation() && waiting.get_width())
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

    // A target that no longer wants a blur, such as one collapsed to no
    // width, stops waiting, and the last one takes the stage handler along.
    _stopWaiting(target) {
        if (!this._waiting.delete(target) || this._waiting.size || !this._afterUpdateId)
            return;

        global.stage.disconnect(this._afterUpdateId);
        this._afterUpdateId = 0;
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
