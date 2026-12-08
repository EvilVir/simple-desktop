// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {
    QuickMenuToggle,
    QuickSettingsItem,
    QuickSlider,
    QuickToggle,
} from 'resource:///org/gnome/shell/ui/quickSettings.js';
import {Slider} from 'resource:///org/gnome/shell/ui/slider.js';

import {controlKey} from './systemMenuControls/api.js';
import {
    acquireSystemMenuControls,
    releaseSystemMenuControls,
} from './systemMenuControlsModel.js';
import {CUSTOM_SLIDER} from '../shared/systemMenuCustomItems.js';

const FULL_WIDTH = 2;
// While a slider moves, its value is written at most this often.
const SLIDER_WRITE_INTERVAL = 150;

// GNOME doesn't destroy the menu of a Quick Settings item with the item.
function destroyItem(actor) {
    if (actor instanceof QuickSettingsItem)
        actor.menu?.destroy();
    actor.destroy();
}

// Keeps a slider and a value from min to max in step, without writing the
// values that come from outside.
class SliderLink {
    constructor(slider, {min, max, step = 0, applyOnRelease = false, write}) {
        this._slider = slider;
        this._min = min;
        this._max = max;
        this._step = step;
        this._applyOnRelease = applyOnRelease;
        this._write = write;
        this._dragging = false;
        this._syncing = false;
        this._pending = null;
        this._timeoutId = 0;
        slider.connectObject(
            'notify::value', () => this._changed(),
            'drag-begin', () => {
                this._dragging = true;
            },
            'drag-end', () => {
                this._dragging = false;
                this._flush();
            },
            this);
    }

    setValue(value) {
        if (this._dragging || this._pending !== null || typeof value !== 'number')
            return;

        this._syncing = true;
        this._slider.value = Math.min(1, Math.max(0, (value - this._min) / (this._max - this._min)));
        this._syncing = false;
    }

    _changed() {
        if (this._syncing)
            return;

        let value = this._min + this._slider.value * (this._max - this._min);
        if (this._step)
            value = Number((Math.round(value / this._step) * this._step).toFixed(6));
        this._pending = value;
        if (this._applyOnRelease && this._dragging || this._timeoutId)
            return;

        this._timeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, SLIDER_WRITE_INTERVAL, () => {
            this._timeoutId = 0;
            if (!this._applyOnRelease || !this._dragging)
                this._flush();
            return GLib.SOURCE_REMOVE;
        });
    }

    _flush() {
        if (this._timeoutId)
            GLib.source_remove(this._timeoutId);
        this._timeoutId = 0;
        if (this._pending === null)
            return;

        const value = this._pending;
        this._pending = null;
        this._write(value);
    }

    destroy() {
        this._slider.disconnectObject(this);
        if (this._timeoutId)
            GLib.source_remove(this._timeoutId);
        this._timeoutId = 0;
        this._write = null;
    }
}

function linkSlider(slider, instance) {
    const {control} = instance;
    return new SliderLink(slider, {
        min: control.min,
        max: control.max,
        step: control.step,
        applyOnRelease: control.applyOnRelease,
        write: value => instance.set(value),
    });
}

// A switch that keeps its menu open, so that several can be changed.
const ControlSwitchItem = GObject.registerClass(
class ControlSwitchItem extends PopupMenu.PopupSwitchMenuItem {
    activate(_event) {
        if (this._switch.mapped)
            this.toggle();
    }
});

const ControlSliderItem = GObject.registerClass(
class ControlSliderItem extends PopupMenu.PopupBaseMenuItem {
    constructor(title, iconName) {
        super({
            activate: false,
            reactive: false,
            can_focus: false,
            style_class: 'simple-taskbar-control-slider-item',
        });

        this.add_child(new St.Icon({
            icon_name: iconName,
            style_class: 'popup-menu-icon',
            y_align: Clutter.ActorAlign.CENTER,
        }));
        const box = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
        });
        this.add_child(box);
        box.add_child(new St.Label({text: title, x_align: Clutter.ActorAlign.START}));
        this.slider = new Slider(0);
        this.slider.accessible_name = title;
        const sliderBin = new St.Bin({
            style_class: 'slider-bin',
            child: this.slider,
            reactive: true,
            can_focus: true,
            x_expand: true,
        });
        sliderBin.connect('event', (_actor, event) => this.slider.event(event, false));
        box.add_child(sliderBin);
    }
});

// The choices of a menu control in a menu: a check on the chosen one, and
// actions without one.
class ChoiceSection {
    constructor(menu, instance, onAction) {
        this._instance = instance;
        this._onAction = onAction;
        this._section = new PopupMenu.PopupMenuSection();
        menu.addMenuItem(this._section);
        this._items = [];
        this._signature = null;
    }

    sync() {
        const {choices, value} = this._instance;
        const signature = JSON.stringify(choices.map(choice => [choice.id, choice.label, !!choice.action]));
        if (signature !== this._signature) {
            this._signature = signature;
            this._section.removeAll();
            this._items = choices.map(choice => {
                const item = new PopupMenu.PopupMenuItem(choice.label);
                item.connect('activate', () => {
                    if (choice.action) {
                        this._instance.activate(choice.id);
                        this._onAction();
                    } else {
                        this._instance.select(choice.id);
                    }
                });
                this._section.addMenuItem(item);
                return [choice, item];
            });
        }
        for (const [choice, item] of this._items) {
            item.setOrnament(!choice.action && choice.id === value
                ? PopupMenu.Ornament.CHECK
                : PopupMenu.Ornament.HIDDEN);
        }
    }

    get selectedLabel() {
        const {choices, value} = this._instance;
        return choices.find(choice => !choice.action && choice.id === value)?.label ?? null;
    }

    destroy() {
        this._section.destroy();
        this._items = [];
    }
}

// A widget bound to one control, which follows its state.
class ControlWidget {
    constructor(view, instance) {
        this._view = view;
        this.instance = instance;
        this.columnSpan = 1;
    }

    _follow() {
        this.instance.connectObject('changed', () => this.sync(), this);
        this.sync();
    }

    sync() {
        this.actor.visible = this.instance.available;
    }

    destroy() {
        this.instance.disconnectObject(this);
        destroyItem(this.actor);
        this._view = null;
    }
}

class ToggleMenuItemWidget extends ControlWidget {
    constructor(view, instance) {
        super(view, instance);
        this.actor = new ControlSwitchItem(instance.title, false);
        this.actor.insert_child_at_index(new St.Icon({
            icon_name: instance.control.icon,
            style_class: 'popup-menu-icon',
        }), 1);
        this.actor.connect('toggled', (_item, state) => {
            if (state !== Boolean(this.instance.value))
                this.instance.set(state);
        });
        this._follow();
    }

    sync() {
        super.sync();
        this.actor.setToggleState(Boolean(this.instance.value));
    }
}

class ChoiceMenuItemWidget extends ControlWidget {
    constructor(view, instance) {
        super(view, instance);
        this.actor = new PopupMenu.PopupSubMenuMenuItem(instance.title, true);
        this.actor.icon.icon_name = instance.control.icon;
        const {menu} = this.actor;
        if (instance.control.toggle) {
            this._switch = new ControlSwitchItem(instance.title, false);
            this._switch.connect('toggled', (_item, state) => {
                if (state !== this.instance.checked)
                    this.instance.set(state);
            });
            menu.addMenuItem(this._switch);
            menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        }
        this._choices = new ChoiceSection(menu, instance, () => view.closeMenu());
        this._follow();
    }

    sync() {
        super.sync();
        this._switch?.setToggleState(this.instance.checked);
        this._choices.sync();
    }

    destroy() {
        this._choices.destroy();
        super.destroy();
    }
}

class SliderMenuItemWidget extends ControlWidget {
    constructor(view, instance) {
        super(view, instance);
        this.actor = new ControlSliderItem(instance.title, instance.control.icon);
        this._link = linkSlider(this.actor.slider, instance);
        this._follow();
    }

    sync() {
        super.sync();
        this._link.setValue(this.instance.value);
    }

    destroy() {
        this._link.destroy();
        super.destroy();
    }
}

class ButtonMenuItemWidget extends ControlWidget {
    constructor(view, instance) {
        super(view, instance);
        this.actor = new PopupMenu.PopupImageMenuItem(instance.title, instance.control.icon);
        this.actor.connect('activate', () => {
            this.instance.activate();
            this._view.closeMenu();
        });
        this._follow();
    }
}

const MENU_ITEM_WIDGETS = {
    toggle: ToggleMenuItemWidget,
    menu: ChoiceMenuItemWidget,
    slider: SliderMenuItemWidget,
    button: ButtonMenuItemWidget,
};

class ToggleTileWidget extends ControlWidget {
    constructor(view, instance) {
        super(view, instance);
        this.actor = new QuickToggle({
            title: instance.title,
            iconName: instance.control.icon,
            toggleMode: true,
        });
        this.actor.connect('clicked', () => this.instance.set(this.actor.checked));
        this._follow();
    }

    sync() {
        super.sync();
        this.actor.checked = Boolean(this.instance.value);
    }
}

class MenuTileWidget extends ControlWidget {
    constructor(view, instance) {
        super(view, instance);
        const {control} = instance;
        this.actor = new QuickMenuToggle({
            title: instance.title,
            iconName: control.icon,
            toggleMode: control.toggle,
        });
        this.actor.menu.setHeader(control.icon, instance.title);
        this.actor.connect('clicked', () => {
            if (control.toggle)
                this.instance.set(this.actor.checked);
            else
                this.actor.menu.open();
        });
        this._choices = new ChoiceSection(this.actor.menu, instance, () => view.closeMenu());
        this._follow();
    }

    sync() {
        super.sync();
        if (this.instance.control.toggle)
            this.actor.checked = this.instance.checked;
        this._choices.sync();
        this.actor.subtitle = this.instance.subtitle ?? this._choices.selectedLabel;
    }

    destroy() {
        this._choices.destroy();
        super.destroy();
    }
}

class SliderTileWidget extends ControlWidget {
    constructor(view, instance) {
        super(view, instance);
        this.columnSpan = FULL_WIDTH;
        this.actor = new QuickSlider({iconName: instance.control.icon});
        this.actor.slider.accessible_name = instance.title;
        this._link = linkSlider(this.actor.slider, instance);
        this._follow();
    }

    sync() {
        super.sync();
        this._link.setValue(this.instance.value);
    }

    destroy() {
        this._link.destroy();
        super.destroy();
    }
}

class ButtonTileWidget extends ControlWidget {
    constructor(view, instance) {
        super(view, instance);
        this.actor = new QuickToggle({
            title: instance.title,
            iconName: instance.control.icon,
        });
        this.actor.connect('clicked', () => {
            this.instance.activate();
            this._view.closeMenu();
        });
        this._follow();
    }
}

const TILE_WIDGETS = {
    toggle: ToggleTileWidget,
    menu: MenuTileWidget,
    slider: SliderTileWidget,
    button: ButtonTileWidget,
};

// One tile for a category; its menu holds the category's controls.
class CategoryTileWidget {
    constructor(view, category, instances) {
        this.columnSpan = 1;
        this._instances = instances;
        this.actor = new QuickMenuToggle({
            title: _(category.title),
            iconName: category.icon,
        });
        this.actor.menu.setHeader(category.icon, _(category.title));
        this.actor.connect('clicked', () => this.actor.menu.open());
        this._items = instances.map(instance => {
            const widget = new MENU_ITEM_WIDGETS[instance.control.type](view, instance);
            this.actor.menu.addMenuItem(widget.actor);
            return widget;
        });
        for (const instance of instances)
            instance.connectObject('changed', () => this._sync(), this);
        this._sync();
    }

    _sync() {
        this.actor.visible = this._instances.some(instance => instance.available);
    }

    destroy() {
        for (const instance of this._instances)
            instance.disconnectObject(this);
        for (const widget of this._items)
            widget.destroy();
        this._items = [];
        destroyItem(this.actor);
    }
}

class SeparatorWidget {
    constructor() {
        this.columnSpan = FULL_WIDTH;
        this.actor = new PopupMenu.PopupSeparatorMenuItem();
    }

    destroy() {
        this.actor.destroy();
    }
}

class CustomButtonWidget {
    constructor(view, model) {
        this.columnSpan = 1;
        this._model = model;
        this.actor = new QuickToggle({
            title: model.item.name,
            iconName: model.item.icon,
        });
        this.actor.connect('clicked', () => {
            this._model.activate();
            view.closeMenu();
        });
    }

    destroy() {
        destroyItem(this.actor);
        this._model = null;
    }
}

class CustomSliderWidget {
    constructor(_view, model) {
        this.columnSpan = FULL_WIDTH;
        this._model = model;
        const {item} = model;
        this.actor = new QuickSlider({iconName: item.icon});
        this.actor.slider.accessible_name = item.name;
        this._link = new SliderLink(this.actor.slider, {
            min: item.min,
            max: item.max,
            step: 1,
            write: value => this._model.set(value),
        });
        model.connectObject('changed', () => this._link.setValue(this._model.value), this);
        this._link.setValue(model.value);
    }

    destroy() {
        this._model.disconnectObject(this);
        this._link.destroy();
        destroyItem(this.actor);
        this._model = null;
    }
}

// The items the user added to one System menu: control categories,
// separators and custom controls. Their state lives in the shared model.
export class SystemMenuControlsView {
    constructor(settings, quickSettings) {
        this._settings = settings;
        this._quickSettings = quickSettings;
        this._model = null;
        this._entries = new Map();
        this.onChanged = null;
    }

    enable() {
        this._model = acquireSystemMenuControls(this._settings);
        this._model.connectObject(
            'changed', () => this._sync(),
            'close-menus', () => this.closeMenu(),
            this);
        this._quickSettings.menu.connectObject('open-state-changed', (_menu, open) => {
            if (open)
                this._model.refresh();
        }, this);
        this._sync();
    }

    // The added items by order id, with their section.
    get added() {
        return this._model.added;
    }

    get actors() {
        return [...this._entries.values()].flatMap(entry => entry.actors);
    }

    // The actors of one item of the order, in the order they are shown.
    itemActors(id) {
        return this._entries.get(id)?.actors ?? [];
    }

    closeMenu() {
        this._quickSettings.menu.close();
    }

    _sync() {
        const {added} = this._model;
        for (const [id, entry] of this._entries) {
            if (added.get(id)?.signature !== entry.signature) {
                this._entries.delete(id);
                this._destroyEntry(entry);
            }
        }
        for (const [id, item] of added) {
            if (!this._entries.has(id))
                this._entries.set(id, this._createEntry(id, item));
        }
        this.onChanged?.();
    }

    _createWidgets(id, item) {
        if (item.kind === 'separator')
            return [new SeparatorWidget()];

        if (item.kind === 'custom') {
            const model = item.complete ? this._model.custom(id) : null;
            if (!model)
                return [];
            return [item.item.type === CUSTOM_SLIDER
                ? new CustomSliderWidget(this, model)
                : new CustomButtonWidget(this, model)];
        }

        const instances = item.controls
            .map(control => this._model.control(controlKey(item.category, control)))
            .filter(Boolean);
        if (!item.separate)
            return [new CategoryTileWidget(this, item.category, instances)];
        return instances.map(instance => new TILE_WIDGETS[instance.control.type](this, instance));
    }

    _createEntry(id, item) {
        const widgets = this._createWidgets(id, item);
        for (const widget of widgets)
            this._quickSettings.menu.addItem(widget.actor, widget.columnSpan);
        return {
            signature: item.signature,
            widgets,
            actors: widgets.map(widget => widget.actor),
        };
    }

    _destroyEntry(entry) {
        for (const widget of entry.widgets)
            widget.destroy();
    }

    destroy() {
        this._quickSettings.menu.disconnectObject(this);
        this._model.disconnectObject(this);
        for (const entry of this._entries.values())
            this._destroyEntry(entry);
        this._entries.clear();
        releaseSystemMenuControls();
        this._model = null;
        this._quickSettings = null;
        this._settings = null;
        this.onChanged = null;
    }
}
