// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {normalizeQuickSettingsIndicatorOrder} from '../shared/panelItemOrder.js';
import {
    DEFAULT_QUICK_SETTINGS_INDICATOR_ORDER,
    DEFAULT_QUICK_SETTINGS_ITEM_ORDER,
    OTHER_EXTENSIONS_ITEM,
    QUICK_SETTINGS_INDICATOR_FIELDS,
    QUICK_SETTINGS_INDICATORS,
    QUICK_SETTINGS_ITEMS,
    VOLUME_MIXER_ITEM,
    isDefaultQuickSettingsOrder,
} from '../shared/quickSettingsItems.js';
import {
    systemMenuItemOrder,
    systemMenuItemSection,
} from '../shared/systemMenuEntries.js';

// SystemItem keeps these buttons in local variables, so they are found by
// class. The Power Off button belongs to QuickSettingsPowerController.
const SYSTEM_BUTTON_CLASSES = new Map([
    ['ScreenshotItem', 'screenshot'],
    ['SettingsItem', 'settings'],
    ['LockItem', 'lock'],
]);

// Keeps the children of one Shell container in GNOME's own order. Hidden
// children move to a hidden holder instead of being hidden themselves,
// because GNOME binds and resets the visibility of most of them.
class ContainerLayout {
    constructor(container, holder, {onChildAdded, keepColumnSpan = false, knownChildren = null}) {
        this._container = container;
        this._holder = holder;
        this._onChildAdded = onChildAdded;
        this._keepColumnSpan = keepColumnSpan;
        // Returns the children that are not other extensions' items, or null
        // when every child counts.
        this._knownChildren = knownChildren;
        this._nativeOrder = container.get_children();
        this._held = new Map();
        this._changing = false;
        this._arranged = false;
        container.connectObject(
            'child-added', (_container, child) => this._childAdded(child),
            'child-removed', (_container, child) => this._childRemoved(child),
            this
        );
    }

    get nativeOrder() {
        return this._nativeOrder;
    }

    nativeChildren() {
        return this._nativeOrder.filter(child => child.get_parent() === this._container);
    }

    setHidden(children) {
        this._refreshNativeOrder();
        for (const child of [...this._held.keys()]) {
            if (!children.has(child))
                this._show(child);
        }
        for (const child of children) {
            if (!this._held.has(child) && child.get_parent() === this._container)
                this._hide(child);
        }
    }

    // Moves the given children into this order with as few moves as
    // possible. Children that are not listed keep their place.
    arrange(children) {
        this._refreshNativeOrder();
        this._arranged = true;
        this._move(children);
    }

    // Puts the children back in GNOME's order, only if arrange() changed it.
    restore() {
        if (!this._arranged)
            return;

        this._arranged = false;
        this._move(this.nativeChildren());
    }

    destroy() {
        this._container.disconnectObject(this);
        this._refreshNativeOrder();
        for (const child of [...this._held.keys()])
            this._show(child);
        this.restore();
        this._nativeOrder = null;
        this._held = null;
        this._onChildAdded = null;
        this._knownChildren = null;
        this._holder = null;
        this._container = null;
    }

    // Until arrange() changes the order, the container keeps its children in
    // GNOME's order. That includes in-place moves by other extensions, which
    // emit no child-added or child-removed, so the recorded order follows it.
    // A hidden child stays right after the item that came before it, skipping
    // other extensions' items, which can be moved anywhere. Other extensions'
    // items that were between the two and are still right after that item
    // stay in front of the hidden child.
    _refreshNativeOrder() {
        if (this._arranged)
            return;

        const tracked = new Set(this._nativeOrder);
        const order = this._container.get_children()
            .filter(child => tracked.has(child));
        const known = this._knownChildren?.() ?? null;
        let anchor = null;
        let skipped = new Set();
        for (const child of this._nativeOrder) {
            if (child.get_parent() !== this._container) {
                let index = anchor ? order.indexOf(anchor) + 1 : 0;
                while (index < order.length && skipped.has(order[index]))
                    index++;
                order.splice(index, 0, child);
                anchor = child;
                skipped = new Set();
            } else if (!known || known.has(child)) {
                anchor = child;
                skipped = new Set();
            } else {
                skipped.add(child);
            }
        }
        this._nativeOrder = order;
    }

    _move(children) {
        const listed = new Set(children);
        const nextListed = child => {
            let next = child.get_next_sibling();
            while (next && !listed.has(next))
                next = next.get_next_sibling();
            return next;
        };
        this._changing = true;
        let previous = null;
        for (const child of children) {
            if (!previous) {
                const first = this._container.get_children()
                    .find(other => listed.has(other));
                if (first !== child)
                    this._container.set_child_below_sibling(child, first);
            } else if (nextListed(previous) !== child) {
                this._container.set_child_above_sibling(child, previous);
            }
            previous = child;
        }
        this._changing = false;
    }

    _childAdded(child) {
        if (this._changing)
            return;

        this._forget(child);
        let index = 0;
        if (child.get_previous_sibling()) {
            let next = child.get_next_sibling();
            while (next && !this._nativeOrder.includes(next))
                next = next.get_next_sibling();
            index = next ? this._nativeOrder.indexOf(next) : this._nativeOrder.length;
        }
        this._nativeOrder.splice(index, 0, child);
        this._onChildAdded();
    }

    _childRemoved(child) {
        if (!this._changing)
            this._forget(child);
    }

    _forget(child) {
        const index = this._nativeOrder.indexOf(child);
        if (index >= 0)
            this._nativeOrder.splice(index, 1);
    }

    _hide(child) {
        const layout = this._container.layout_manager;
        const columnSpan = this._keepColumnSpan
            ? layout.get_child_meta(this._container, child).column_span
            : null;
        if (child.menu?.isOpen)
            child.menu.close();
        this._changing = true;
        this._container.remove_child(child);
        this._holder.add_child(child);
        this._changing = false;
        this._held.set(child, columnSpan);
        child.connectObject('destroy', () => {
            this._held.delete(child);
            this._forget(child);
        }, this);
    }

    _show(child) {
        const columnSpan = this._held.get(child);
        this._held.delete(child);
        child.disconnectObject(this);
        const index = this._nativeOrder.indexOf(child);
        const next = this._nativeOrder.slice(index + 1)
            .find(other => other.get_parent() === this._container);
        this._changing = true;
        this._holder.remove_child(child);
        if (next)
            this._container.insert_child_below(child, next);
        else
            this._container.add_child(child);
        this._changing = false;
        if (columnSpan !== null) {
            this._container.layout_manager.child_set_property(
                this._container, child, 'column-span', columnSpan);
        }
    }
}

export class QuickSettingsLayoutController {
    constructor(settings, quickSettings, volumeMixer, controlsView) {
        this._settings = settings;
        this._quickSettings = quickSettings;
        this._volumeMixer = volumeMixer;
        this._controlsView = controlsView;
        this._holder = null;
        this._grid = null;
        this._indicators = null;
        this._systemButtons = null;
        this._syncLaterId = 0;
    }

    enable() {
        // The holder stays on the stage so that a Shell shutdown destroys the
        // held actors like every other actor instead of finalizing them.
        this._holder = new Clutter.Actor({visible: false});
        Main.layoutManager.uiGroup.add_child(this._holder);
        // GNOME fills a new Quick Settings asynchronously, and the mixer and
        // other extensions add items later, so new children trigger a sync.
        const onChildAdded = () => this._queueSync();
        this._grid = new ContainerLayout(this._quickSettings.menu._grid, this._holder, {
            onChildAdded,
            keepColumnSpan: true,
            knownChildren: () => this._knownGridItems(),
        });
        this._indicators = new ContainerLayout(this._quickSettings._indicators, this._holder, {
            onChildAdded,
            knownChildren: () => this._shellIndicators(),
        });
        // The added items are made and removed by the controls view, which
        // asks for a sync after each change.
        this._controlsView.onChanged = () => this._queueSync();
        this._settings.connectObject(
            'changed::system-menu-item-order',
            () => this._sync(),
            'changed::system-menu-hidden-items',
            () => this._sync(),
            'changed::system-menu-indicator-order',
            () => this._sync(),
            'changed::system-menu-hidden-indicators',
            () => this._sync(),
            this
        );
        this._sync();
    }

    destroy() {
        this._settings.disconnectObject(this);
        this._controlsView.onChanged = null;
        if (this._syncLaterId)
            global.compositor.get_laters().remove(this._syncLaterId);
        this._syncLaterId = 0;
        this._systemButtons?.destroy();
        this._systemButtons = null;
        this._indicators.destroy();
        this._indicators = null;
        this._grid.destroy();
        this._grid = null;
        // Every held actor is back in place, so this destroys no Shell actor.
        this._holder.destroy();
        this._holder = null;
        this._volumeMixer = null;
        this._controlsView = null;
        this._quickSettings = null;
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

    _sync() {
        this._syncGrid();
        this._syncIndicators();
        this._syncSystemButtons();
    }

    _gridItems(item) {
        if (item.id === VOLUME_MIXER_ITEM)
            return this._volumeMixer.quickSettingsItems;

        const indicator = item.indicator ? this._quickSettings[item.indicator] : null;
        if (!indicator)
            return [];
        if (item.toggle)
            return indicator[item.toggle] ? [indicator[item.toggle]] : [];
        return indicator.quickSettingsItems;
    }

    // The placeholder, the mixer, the added items and GNOME's own items;
    // every other grid child belongs to another extension.
    _knownGridItems() {
        const quickSettings = this._quickSettings;
        return new Set([
            quickSettings.menu._grid.layout_manager._overlay,
            ...this._volumeMixer.quickSettingsItems,
            ...this._controlsView.actors,
            ...QUICK_SETTINGS_INDICATOR_FIELDS.flatMap(field =>
                quickSettings[field]?.quickSettingsItems ?? []),
        ]);
    }

    _shellIndicators() {
        return new Set(QUICK_SETTINGS_INDICATOR_FIELDS
            .map(field => this._quickSettings[field])
            .filter(Boolean));
    }

    _syncGrid() {
        const quickSettings = this._quickSettings;
        const hidden = new Set(this._settings.get_strv('system-menu-hidden-items'));
        const itemsById = new Map(QUICK_SETTINGS_ITEMS.map(item => [item.id, this._gridItems(item)]));
        this._grid.setHidden(new Set(QUICK_SETTINGS_ITEMS
            .filter(item => item.canHide !== false && hidden.has(item.id))
            .flatMap(item => itemsById.get(item.id))));

        const children = this._grid.nativeChildren();
        // Added items always need arranging, as they are added at the end.
        const {added} = this._controlsView;
        const order = systemMenuItemOrder(this._settings, added);
        if (isDefaultQuickSettingsOrder(order, DEFAULT_QUICK_SETTINGS_ITEM_ORDER)) {
            this._grid.restore();
            return;
        }

        // The placeholder is not listed, so it keeps its place; other
        // extensions' items move as one block and Background Apps stays last.
        const knownItems = this._knownGridItems();
        const present = new Set(children);
        const full = [];
        const toggles = [];
        for (const id of order) {
            const actors = id === OTHER_EXTENSIONS_ITEM
                ? children.filter(child => !knownItems.has(child))
                : (itemsById.get(id) ?? this._controlsView.itemActors(id))
                    .filter(actor => present.has(actor));
            (systemMenuItemSection(id, added) === 'full' ? full : toggles).push(...actors);
        }
        const backgroundApps = (quickSettings._backgroundApps?.quickSettingsItems ?? [])
            .filter(actor => present.has(actor));
        this._grid.arrange([...full, ...toggles, ...backgroundApps]);
    }

    _syncIndicators() {
        const quickSettings = this._quickSettings;
        const hidden = new Set(this._settings.get_strv('system-menu-hidden-indicators'));
        this._indicators.setHidden(new Set(QUICK_SETTINGS_INDICATORS
            .filter(item => item.canHide !== false && hidden.has(item.id))
            .map(item => quickSettings[item.indicator])
            .filter(Boolean)));

        const children = this._indicators.nativeChildren();
        const order = normalizeQuickSettingsIndicatorOrder(
            this._settings.get_strv('system-menu-indicator-order')
        );
        if (isDefaultQuickSettingsOrder(order, DEFAULT_QUICK_SETTINGS_INDICATOR_ORDER)) {
            this._indicators.restore();
            return;
        }

        const shellBoxes = this._shellIndicators();
        const present = new Set(children);
        const indicatorsById = new Map(QUICK_SETTINGS_INDICATORS.map(item => [
            item.id,
            item.id === OTHER_EXTENSIONS_ITEM
                ? children.filter(child => !shellBoxes.has(child))
                : [quickSettings[item.indicator]].filter(box => present.has(box)),
        ]));
        this._indicators.arrange(order.flatMap(id => indicatorsById.get(id)));
    }

    _syncSystemButtons() {
        const systemItem = this._quickSettings._system?._systemItem;
        if (!systemItem)
            return;

        const hidden = new Set(this._settings.get_strv('system-menu-hidden-items'));
        if (!this._systemButtons) {
            if (![...SYSTEM_BUTTON_CLASSES.values()].some(id => hidden.has(id)))
                return;

            this._systemButtons = new ContainerLayout(systemItem.child, this._holder, {
                onChildAdded: () => {},
            });
        }
        this._systemButtons.setHidden(new Set(this._systemButtons.nativeOrder.filter(child =>
            hidden.has(SYSTEM_BUTTON_CLASSES.get(child.constructor.name)))));
    }
}
