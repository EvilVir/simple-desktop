// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import GLib from 'gi://GLib';
import Shell from 'gi://Shell';

import {radiusCss, START_MENU_APP_RADIUS_KEY, START_MENU_BUTTON_RADIUS_KEY} from '../shared/cornerRadius.js';
import {connectElementStyles, elementEffects, elementStyleAssigned, elementSurface} from '../shared/elementStyle.js';
import {syncContentShadows, syncStyleEffects} from '../shared/styleEffectPaint.js';
import {textShadowCss} from '../shared/styleEffects.js';
import {START_MENU_APP_PADDING_KEY, START_MENU_BUTTON_PADDING_KEY, stylePaddingCss} from '../shared/stylePadding.js';
import {APP_RUN_STATES, elementStyleKey, POINTER_STATES} from '../shared/elementStylePlaces.js';
import {parseColor, surfaceTextCss} from '../shared/surfaceStyle.js';
import {IconDominantColorCache} from '../taskbar/iconDominantColor.js';
import {itemLabels, itemSurfaceCss, pointerState, setItemStyle} from './menuItemStyle.js';
import {stateFadeCss} from '../windowSwitching/windowThumbnailStyle.js';

const START_MENU_BUTTONS = ['startMenuNav', 'startMenuFooter', 'startMenuCategory'];
const START_MENU_APPS = ['startMenuPinned', 'startMenuApp'];

function itemPlaces(prefix, app) {
    if (!app)
        return POINTER_STATES.map(state => prefix + state);
    return [
        ...POINTER_STATES.flatMap(state => APP_RUN_STATES.map(appState => prefix + state + appState)),
        prefix + 'Attention',
    ];
}

export class StartMenuItemStyles {
    constructor(settings, spotlight) {
        this._settings = settings;
        this._tracker = Shell.WindowTracker.get_default();
        this._items = new Map();
        this._apps = new Map();
        this._colors = new IconDominantColorCache();
        this._styleSyncId = 0;
        this._spotlight = spotlight;
        const places = spotlight
            ? itemPlaces('spotlightResult', true)
            : [
                ...START_MENU_BUTTONS.flatMap(prefix => itemPlaces(prefix, false)),
                ...START_MENU_APPS.flatMap(prefix => itemPlaces(prefix, true)),
            ];
        connectElementStyles(settings, places, () => this._queueStyleSync(), this);
        // Spotlight results share the corners of the Start menu apps.
        if (spotlight) {
            for (const key of [START_MENU_APP_RADIUS_KEY, START_MENU_APP_PADDING_KEY])
                settings.connectObject(`changed::${key}`, () => this._queueStyleSync(), this);
        }
        this._tracker.connectObject('notify::focus-app', () => this._sync(), this);
    }

    add(button, prefix, {app = null, surface = button} = {}) {
        if (this._spotlight && prefix !== 'spotlightResult')
            return;

        const appStates = this._spotlight || START_MENU_APPS.includes(prefix);
        const item = {button, prefix, app, surface, appStates, labels: itemLabels(button)};
        this._items.set(button, item);
        button.connectObject(
            'notify::pressed', () => this._syncItem(item),
            'notify::hover', () => this._syncItem(item),
            'notify::pseudo-class', () => this._syncItem(item),
            this
        );
        button.connect('destroy', () => this._remove(item));
        if (app)
            this._addAppItem(app, item);
        this._syncItem(item);
    }

    destroy() {
        this._settings.disconnectObject(this);
        this._tracker.disconnectObject(this);
        this._colors.destroy();
        if (this._styleSyncId)
            GLib.Source.remove(this._styleSyncId);
    }

    _addAppItem(app, item) {
        let entry = this._apps.get(app);
        if (!entry) {
            entry = {items: new Set(), windows: new Set()};
            this._apps.set(app, entry);
            app.connectObject(
                'windows-changed', () => this._syncAppWindows(app, entry),
                'notify::state', () => this._syncItems(entry.items),
                this
            );
            this._syncAppWindows(app, entry);
        }
        entry.items.add(item);
    }

    _syncAppWindows(app, entry) {
        const windows = new Set(app.get_windows());
        for (const window of entry.windows) {
            if (!windows.has(window))
                window.disconnectObject(this);
        }
        for (const window of windows) {
            if (!entry.windows.has(window)) {
                window.connectObject(
                    'notify::demands-attention', () => this._syncItems(entry.items),
                    'notify::urgent', () => this._syncItems(entry.items),
                    this
                );
            }
        }
        entry.windows = windows;
        this._syncItems(entry.items);
    }

    _remove(item) {
        item.button.disconnectObject(this);
        this._items.delete(item.button);
        const {app} = item;
        if (!app)
            return;

        const entry = this._apps.get(app);
        entry.items.delete(item);
        if (entry.items.size)
            return;
        this._apps.delete(app);
        app.disconnectObject(this);
        for (const window of entry.windows)
            window.disconnectObject(this);
    }

    _sync() {
        this._syncItems(this._items.values());
    }

    _queueStyleSync() {
        if (this._styleSyncId)
            return;

        // One library edit can update several fields of several places.
        this._styleSyncId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._styleSyncId = 0;
            this._sync();
            return GLib.SOURCE_REMOVE;
        });
    }

    _syncItems(items) {
        for (const item of items)
            this._syncItem(item);
    }

    _place({button, prefix, app, appStates}) {
        // St uses :active while the keyboard holds the activation key.
        const pointer = pointerState(button, button.pressed || button.has_style_pseudo_class('active'));
        if (!appStates)
            return prefix + pointer;
        if (pointer === 'Rest' && app &&
            [...this._apps.get(app).windows].some(window => window.demands_attention || window.urgent))
            return prefix + 'Attention';
        let state = 'Idle';
        if (app && app === this._tracker.focus_app)
            state = 'Focused';
        else if (app?.state === Shell.AppState.RUNNING)
            state = 'Running';
        return prefix + pointer + state;
    }

    _syncItem(item) {
        const place = this._place(item);
        let dominant = null;
        if (item.app && elementStyleAssigned(this._settings, place) &&
            ['bgSource', 'gradientSource'].some(field =>
                this._settings.get_string(elementStyleKey(place, field)) === 'dominant')) {
            const color = this._colors.getColor(item.app);
            if (color)
                dominant = parseColor(color);
        }
        const surface = elementSurface(this._settings, place, {dominant});
        const fade = stateFadeCss(this._settings, itemPlaces(item.prefix, item.appStates));
        const radius = radiusCss(this._settings, item.appStates ? START_MENU_APP_RADIUS_KEY : START_MENU_BUTTON_RADIUS_KEY);
        // A pinned tile has a fixed size, so padding would only squeeze it.
        const padding = item.surface === item.button
            ? stylePaddingCss(this._settings, item.appStates ? START_MENU_APP_PADDING_KEY : START_MENU_BUTTON_PADDING_KEY)
            : '';
        setItemStyle(item.surface, fade + itemSurfaceCss(item.surface, surface) + radius + padding);
        // The stylesheet rounds the button under a tile surface as well.
        if (item.surface !== item.button)
            setItemStyle(item.button, radius);
        const effects = elementEffects(this._settings, place);
        syncStyleEffects(item.surface, effects);
        syncContentShadows(item.button, {iconShadow: effects.iconShadow});
        const text = (surface ? surfaceTextCss(surface) : '') + textShadowCss(effects.textShadow);
        for (const label of item.labels)
            setItemStyle(label, text || null);
    }
}
