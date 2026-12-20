// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {watchBooleanSetting} from './extensionState.js';

const KEY = 'app-grid-horizontal-scroll';

// Turns the pages of the app grid and of its folders with horizontal
// scrolling, such as the thumb wheel or tilt wheel of a mouse. A Shell with
// Clutter.ScrollController pages a view with one that takes vertical
// scrolling only, while its handler turns pages for horizontal steps too, so
// each view gets a second controller, for horizontal steps, that hands them
// to that handler. Shells without it read scroll events and turn pages in
// both directions already.
export class AppGridHorizontalScroll {
    constructor(settings) {
        this._settings = settings;
        this._appDisplay = null;
        // Each view taken: the controllers added to it, as [actor,
        // controller], and the owner of its signal connections.
        this._views = new Map();
    }

    enable() {
        watchBooleanSetting(this._settings, KEY, this, enabled => this._sync(enabled));
    }

    destroy() {
        this._settings.disconnectObject(this);
        this._release();
        this._settings = null;
    }

    _sync(enabled) {
        if (enabled && 'ScrollController' in Clutter)
            this._take();
        else
            this._release();
    }

    _take() {
        const appDisplay = Main.overview._overview?._controls?._appDisplay;
        if (!appDisplay)
            return;

        if (this._appDisplay !== appDisplay) {
            this._release();
            this._appDisplay = appDisplay;
            // A redisplay makes new folders, each with a view of its own.
            appDisplay.connectObject('view-loaded', () => this._takeViews(), this);
        }
        this._takeViews();
    }

    _takeViews() {
        const appDisplay = this._appDisplay;
        const views = [appDisplay, ...(appDisplay._folderIcons ?? []).map(icon => icon.view)].filter(Boolean);
        for (const [view, entry] of this._views) {
            if (!views.includes(view)) {
                this._removeControllers(view, entry);
                this._views.delete(view);
            }
        }
        for (const view of views) {
            if (this._views.has(view))
                continue;
            const controllers = [view._scrollView, view._pageIndicators].filter(Boolean).map(actor => {
                const controller = new Clutter.ScrollController({
                    flags: Clutter.ScrollControllerFlags.DISCRETE |
                        Clutter.ScrollControllerFlags.SCROLL_HORIZONTAL,
                });
                controller.connect('scroll', (...args) => view._onScroll(...args));
                actor.add_action(controller);
                return [actor, controller];
            });
            const owner = {};
            view.connectObject('destroy', () => this._views.delete(view), owner);
            this._views.set(view, {controllers, owner});
        }
    }

    _removeControllers(view, {controllers, owner}) {
        view.disconnectObject(owner);
        for (const [actor, controller] of controllers)
            actor.remove_action(controller);
    }

    _release() {
        for (const [view, entry] of this._views)
            this._removeControllers(view, entry);
        this._views.clear();
        this._appDisplay?.disconnectObject(this);
        this._appDisplay = null;
    }

    // For tests: the views that turn pages with horizontal scrolling.
    get views() {
        return [...this._views.keys()];
    }
}
