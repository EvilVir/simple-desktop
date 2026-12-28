// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import St from 'gi://St';

import {
    placeRadiusCss,
    radiusCss,
    radiusKeysOf,
    START_MENU_APP_RADIUS_KEY,
    START_MENU_HEADING_RADIUS_KEY,
} from '../shared/cornerRadius.js';
import {paintSurfaceCss, syncSurfaceGradient} from '../shared/gradientPaint.js';
import {connectElementStyles, elementEffects, elementSurface} from '../shared/elementStyle.js';
import {syncContentShadows, syncStyleEffects} from '../shared/styleEffectPaint.js';
import {shadowOffset, textShadowCss} from '../shared/styleEffects.js';
import {
    kindPadding,
    paddingCss,
    paddingKeysOf,
    placePadding,
    placePaddingCss,
    START_MENU_APP_PADDING_KEY,
    START_MENU_HEADING_PADDING_KEY,
    stylePaddingCss,
} from '../shared/stylePadding.js';
import {APP_RUN_STATES, POINTER_STATES} from '../shared/elementStylePlaces.js';
import {cssRgba, surfaceTextCss} from '../shared/surfaceStyle.js';
import {parseTextAlign} from '../shared/textAlign.js';
import {drawnPadding} from '../shared/unstyledPadding.js';
import {AttentionActorAnimation} from '../taskbar/attentionAnimation.js';
import {IconDominantColorCache} from '../taskbar/iconDominantColor.js';
import {ATTENTION_PLACE_KEYS} from '../shared/windowAttentionSettings.js';
import {itemLabels, itemSurfaceCss, pointerState, realBorderWidth, setItemStyle} from './menuItemStyle.js';
import {PASSIVE_SEARCH_CLASS} from './startMenuSearchView.js';
import {stateFadeCss} from '../windowSwitching/windowThumbnailStyle.js';

const START_MENU_BUTTONS = ['startMenuNav', 'startMenuFooter', 'startMenuCategory'];
const SEARCH_PLACES = ['startMenuSearchRest', 'startMenuSearchHover', 'startMenuSearchFocused'];
const HEADING_PLACE = 'startMenuHeading';
const FOOTER_PLACE = 'startMenuFooterBar';
// The dark stylesheet gives the search box its colors with priority.
const SEARCH_PRIORITY = ' !important';

// The border width of the search box in the stylesheet, dark and light.
const SEARCH_THEME_BORDER = 1;

// The border width the search box draws with surface.
function searchBorderWidth(surface) {
    return surface?.border && surface.borderWidth > 0 ? surface.borderWidth : SEARCH_THEME_BORDER;
}

// stylesheet.css: .simple-taskbar-windows-start-recommended, without its
// padding.
const RECOMMENDED_MIN_WIDTH = 260;

// Keeps an application row as wide as without a style while a style pads it:
// the labels are as wide as they are made and set the width of the row, so
// they give or take what the padding adds at the ends. Before, the row grew
// or shrank around its middle, and the padding of one end moved the other
// (audit item N17). Returns the CSS the row needs for it.
function fitRow({labels, kind}, padding, start) {
    const change = padding ? padding.left + padding.right - start.left - start.right : 0;
    const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
    for (const label of labels) {
        if (label._rowWidth)
            label.width = Math.max(1, label._rowWidth - change * scale);
    }
    return change && kind === 'recommendedApp'
        ? `min-width: ${Math.max(0, RECOMMENDED_MIN_WIDTH - change)}px; ` : '';
}

// The look of a style on the search box: the stylesheet draws its border, so
// the border of the style colors that border instead of an inset line. A
// state whose border is not as wide as Normal's (frame) keeps Normal's width
// transparent and draws its own border as an inset line, so the box keeps
// its size under the pointer and while focused (fix list F48).
function searchSurfaceCss(entry, surface, frame) {
    if (!surface?.custom)
        syncSurfaceGradient(entry, null);
    if (!surface)
        return '';

    let css = surface.custom
        ? paintSurfaceCss(entry, {...surface, border: null, text: null}, {priority: SEARCH_PRIORITY})
        : '';
    const own = searchBorderWidth(surface);
    if (own !== frame) {
        css += `border-width: ${frame}px; border-color: transparent${SEARCH_PRIORITY}; `;
        if (surface.border && surface.borderWidth > 0)
            css += `box-shadow: inset 0 0 0 ${own}px ${cssRgba(surface.border)}${SEARCH_PRIORITY}; `;
    } else if (surface.border) {
        css += `border-color: ${cssRgba(surface.border)}${SEARCH_PRIORITY}; `;
        if (surface.borderWidth > 0)
            css += `border-width: ${surface.borderWidth}px; `;
    }
    css += surfaceTextCss(surface, {priority: SEARCH_PRIORITY});
    return css;
}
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
    constructor(settings, spotlight, onShadowRoomChanged) {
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
                FOOTER_PLACE,
                ...START_MENU_BUTTONS.flatMap(prefix => itemPlaces(prefix, false)),
                ...START_MENU_APPS.flatMap(prefix => itemPlaces(prefix, true)),
            ];
        const scrollItems = spotlight ? places : START_MENU_APPS.flatMap(prefix => itemPlaces(prefix, true));
        this._scrollPlaces = [...scrollItems, HEADING_PLACE];
        this._onShadowRoomChanged = onShadowRoomChanged;
        connectElementStyles(settings, [...places, ...SEARCH_PLACES, HEADING_PLACE], () => this._queueStyleSync(), this);
        this._search = null;
        this._footer = null;
        this._headings = new Set();
        // Spotlight results share the corners of the Start menu apps.
        if (spotlight) {
            for (const key of [...radiusKeysOf(START_MENU_APP_RADIUS_KEY), ...paddingKeysOf(START_MENU_APP_PADDING_KEY)])
                settings.connectObject(`changed::${key}`, () => this._queueStyleSync(), this);
        }
        this._tracker.connectObject('notify::focus-app', () => this._sync(), this);
    }

    add(button, prefix, {app = null, surface = button, footerName = false, kind = null} = {}) {
        if (this._spotlight && prefix !== 'spotlightResult')
            return;

        const appStates = this._spotlight || START_MENU_APPS.includes(prefix);
        const item = {button, prefix, app, surface, appStates, footerName, kind, labels: itemLabels(button)};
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

    // The search box, whose own style is the text color of the theme.
    addSearch(entry) {
        this._search = {entry, base: entry.get_style() ?? ''};
        entry.connectObject(
            'notify::hover', () => this._syncSearch(),
            'notify::pseudo-class', () => this._syncSearch(),
            'notify::style-class', () => this._syncSearch(),
            'destroy', () => {
                this._search = null;
            },
            this
        );
        this._syncSearch();
    }

    setSearchBase(style) {
        if (!this._search)
            return;

        this._search.base = style ?? '';
        this._syncSearch();
    }

    addFooter(actor) {
        if (this._spotlight)
            return;

        this._footer = actor;
        actor.connect('destroy', () => {
            this._footer = null;
        });
        this._syncFooter();
    }

    addHeading(label) {
        this._headings.add(label);
        label.connect('destroy', () => this._headings.delete(label));
        this._syncHeading(label);
    }

    destroy() {
        this._settings.disconnectObject(this);
        this._tracker.disconnectObject(this);
        this._search?.entry.disconnectObject(this);
        this._search = null;
        this._headings.clear();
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

    setPopupText(text) {
        this._popupText = text;
        this._sync();
    }

    _sync() {
        const reach = this._scrollPlaces.reduce((maximum, place) => {
            const {shadow} = elementEffects(this._settings, place);
            if (!shadow)
                return maximum;
            const [x, y] = shadowOffset(shadow);
            return Math.max(maximum, shadow.size + shadow.spread + Math.max(Math.abs(x), Math.abs(y)));
        }, 0);
        this._onShadowRoomChanged(Math.ceil(reach));
        this._syncItems(this._items.values());
        this._syncSearch();
        this._syncFooter();
        for (const label of this._headings)
            this._syncHeading(label);
    }

    _text(surface) {
        const text = surface?.text;
        return text?.color || text?.themeTransparency ? text : {...this._popupText, font: text?.font, align: text?.align};
    }

    _syncSearch() {
        if (!this._search)
            return;

        const {entry, base} = this._search;
        // A passive search box keeps the focus for typing but looks at rest.
        const focused = entry.has_style_pseudo_class('focus') &&
            !entry.has_style_class_name(PASSIVE_SEARCH_CLASS);
        const place = focused ? SEARCH_PLACES[2] : entry.hover ? SEARCH_PLACES[1] : SEARCH_PLACES[0];
        const surface = elementSurface(this._settings, place);
        const look = {...surface, text: this._text(surface)};
        const effects = elementEffects(this._settings, place);
        syncStyleEffects(entry, effects);
        syncContentShadows(entry, {iconShadow: effects.iconShadow});
        const frame = searchBorderWidth(elementSurface(this._settings, SEARCH_PLACES[0]));
        const kind = this._settings.get_boolean('windows-xp-theme-enabled') ? 'spotlightSearchXp' : 'spotlightSearch';
        setItemStyle(entry, base + stateFadeCss(this._settings, SEARCH_PLACES) + searchSurfaceCss(entry, look, frame) +
            placeRadiusCss(this._settings, place) + paddingCss(kindPadding(placePadding(this._settings, place),
                this._spotlight ? kind : null)) + textShadowCss(effects.textShadow));
    }

    _syncFooter() {
        const actor = this._footer;
        if (!actor)
            return;

        const surface = elementSurface(this._settings, FOOTER_PLACE);
        if (!surface?.custom)
            syncSurfaceGradient(actor, null);
        const background = surface?.custom
            ? paintSurfaceCss(actor, {...surface, border: null, text: null})
            : '';
        const border = surface?.border
            ? `border: ${surface.borderWidth}px solid ${cssRgba(surface.border)}; `
            : '';
        syncStyleEffects(actor, elementEffects(this._settings, FOOTER_PLACE));
        setItemStyle(actor, background + border + placeRadiusCss(this._settings, FOOTER_PLACE) +
            placePaddingCss(this._settings, FOOTER_PLACE));
    }

    _syncHeading(label) {
        const surface = elementSurface(this._settings, HEADING_PLACE);
        const effects = elementEffects(this._settings, HEADING_PLACE);
        syncStyleEffects(label, effects);
        const look = {...surface, text: this._text(surface)};
        setItemStyle(label, itemSurfaceCss(label, look) + radiusCss(this._settings, START_MENU_HEADING_RADIUS_KEY) +
            stylePaddingCss(this._settings, START_MENU_HEADING_PADDING_KEY) + textShadowCss(effects.textShadow));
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
        // A player only for the items that ever wanted attention.
        const attention = place === `${item.prefix}Attention`;
        if (attention)
            item.attentionAnimation ??= new AttentionActorAnimation(this._settings, item.button,
                ATTENTION_PLACE_KEYS.startMenuPinnedAttention.animation);
        item.attentionAnimation?.sync(attention);
        // The colour of the item's application icon, or of the icon it
        // shows (a button of the menu), looked up only for a colour whose
        // source is the icon: Background, Border and Text alike (fix list
        // F2).
        const dominant = () => item.app
            ? this._colors.getAppColor(item.app) : this._colors.getActorIconColor(item.button);
        const surface = elementSurface(this._settings, place, {dominant});
        const fade = stateFadeCss(this._settings, itemPlaces(item.prefix, item.appStates));
        const radius = placeRadiusCss(this._settings, place);
        // A pinned tile has a fixed size, so padding would only squeeze it.
        const padding = item.surface === item.button
            ? kindPadding(placePadding(this._settings, place), item.kind) : null;
        const width = item.appStates && item.surface === item.button
            ? fitRow(item, padding, kindPadding(drawnPadding(this._settings, 'startMenu', 'apps'), item.kind)) : '';
        // Every state keeps the border width of Normal, so a border of one
        // state moves no other row (fix list F48).
        const rest = item.prefix + (item.appStates ? 'RestIdle' : 'Rest');
        const frameBorder = realBorderWidth(elementSurface(this._settings, rest), {realBorder: false});
        // The stylesheet fills an item under the pointer, focused, selected
        // or checked.
        const bare = !['hover', 'active', 'focus', 'selected', 'checked']
            .some(name => item.button.has_style_pseudo_class(name));
        setItemStyle(item.surface, fade + itemSurfaceCss(item.surface, surface, {frameBorder, bare}) + radius +
            paddingCss(padding) + width);
        // The stylesheet rounds the button under a tile surface as well.
        if (item.surface !== item.button)
            setItemStyle(item.button, radius);
        const effects = elementEffects(this._settings, place);
        syncStyleEffects(item.surface, effects);
        syncContentShadows(item.button, {iconShadow: effects.iconShadow});
        const text = surfaceTextCss({text: this._text(surface)}) + textShadowCss(effects.textShadow);
        // The user button keeps its own text styles for each pointer state.
        const footer = item.footerName ? elementSurface(this._settings, FOOTER_PLACE) : null;
        if (item.footerName) {
            const halign = parseTextAlign(surface?.text?.align).halign ??
                parseTextAlign(footer?.text?.align).halign;
            item.button.x_align = halign === 'center'
                ? Clutter.ActorAlign.CENTER
                : halign === 'right'
                    ? Clutter.ActorAlign.END
                    : Clutter.ActorAlign.START;
        }
        const footerShadow = item.footerName && !effects.textShadow
            ? textShadowCss(elementEffects(this._settings, FOOTER_PLACE).textShadow)
            : '';
        const footerText = (footer ? surfaceTextCss(footer) : '') + footerShadow;
        for (const label of item.labels)
            setItemStyle(label, footerText + text);
    }
}
