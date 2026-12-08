// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import St from 'gi://St';

import {SafeInjectionManager} from '../injectionManager.js';
import {
    CLOCK_MENU_DISPLAY_ITEMS,
    clockMenuItemGroup,
    DEFAULT_CLOCK_MENU_ORDER,
    normalizeClockMenuOrder,
} from '../shared/clockMenuItems.js';

const NOTIFICATIONS_END_CLASS = 'simple-taskbar-datemenu-notifications-end';
// GNOME may show or hide these parts itself, for example World Clocks only
// when the Clocks app is installed.
const GNOME_VISIBILITY_ITEMS = ['today', 'calendar', 'displays', ...CLOCK_MENU_DISPLAY_ITEMS];

function childIndex(parent, actor) {
    return parent.get_children().indexOf(actor);
}

// Clutter shows an actor again when it gets a parent, unless it was hidden
// while it had none, but GNOME hides parts such as World Clocks while they
// are in the menu. Keep the visibility GNOME set through every move.
function moveActor(actor, addToParent) {
    const {visible} = actor;
    actor.get_parent()?.remove_child(actor);
    actor.show_on_set_parent = visible;
    addToParent();
}

export class DateMenuLayoutController {
    constructor({settings, dateMenu}) {
        this._settings = settings;
        this._dateMenu = dateMenu;
        this._actors = null;
        this._snapshot = null;
        this._calendarArea = null;
        this._column = null;
        this._displaysBox = null;
        this._messageView = null;
        this._stash = null;
        this._injectionManager = null;
        this._mediaHidden = false;
    }

    enable() {
        const dateMenu = this._dateMenu;
        const messageList = dateMenu._messageList;
        const messageView = messageList?._messageView;
        const calendarArea = messageList?.get_parent();
        const column = dateMenu._calendar?.get_parent();
        const displaysBox = dateMenu._eventsItem?.get_parent();
        const footer = messageList?._clearButton?.get_parent();
        const actors = new Map([
            ['notifications', messageList],
            ['column', column],
            ['today', dateMenu._date],
            ['calendar', dateMenu._calendar],
            ['displays', dateMenu._displaysSection],
            ['events', dateMenu._eventsItem],
            ['world-clocks', dateMenu._clocksItem],
            ['weather', dateMenu._weatherItem],
            ['message-footer', footer],
        ]);
        // Every field used here is private to GNOME Shell.
        if (!calendarArea || column?.get_parent() !== calendarArea ||
            dateMenu._date?.get_parent() !== column ||
            dateMenu._displaysSection?.get_parent() !== column ||
            [...actors.values()].some(actor => !actor?.get_parent()) ||
            !(messageView?._playerToMessage instanceof Map) ||
            !messageView._mediaSource) {
            console.warn('Simple Taskbar: the clock menu has an unknown layout, so its parts cannot be hidden or reordered');
            return;
        }

        this._actors = actors;
        this._snapshot = [...actors.values()].map(actor => {
            const parent = actor.get_parent();
            return {actor, parent, index: childIndex(parent, actor)};
        });
        this._calendarArea = calendarArea;
        this._column = column;
        this._displaysBox = displaysBox;
        this._messageView = messageView;
        this._injectionManager = new SafeInjectionManager();
        // Hidden parts stay on stage in this hidden box, so GNOME can keep
        // updating them and setting their visibility while they are out of
        // the menu.
        this._stash = new St.Widget({visible: false});
        calendarArea.add_child(this._stash);
        this._settings.connectObject(
            'changed::clock-menu-order', () => this.sync(),
            'changed::clock-menu-hidden', () => this.sync(),
            'changed::clock-menu-notifications-position', () => this.sync(),
            'changed::windows-xp-theme-enabled', () => this.sync(),
            this
        );
        for (const id of GNOME_VISIBILITY_ITEMS)
            actors.get(id).connectObject('notify::visible', () => this.sync(), this);
        this.sync();
    }

    destroy() {
        this._settings.disconnectObject(this);
        if (this._snapshot) {
            for (const id of GNOME_VISIBILITY_ITEMS)
                this._actors.get(id).disconnectObject(this);
            this._showMedia();
            this._calendarArea.remove_style_class_name(NOTIFICATIONS_END_CLASS);
            this._restoreLayout();
        }
        this._injectionManager = null;
        this._actors = null;
        this._snapshot = null;
        this._calendarArea = null;
        this._column = null;
        this._displaysBox = null;
        this._messageView = null;
        this._stash = null;
        this._settings = null;
        this._dateMenu = null;
    }

    sync() {
        // Windows XP mode has no Clock options to change the layout, so it
        // keeps the GNOME menu.
        const stock = this._settings.get_boolean('windows-xp-theme-enabled');
        const order = stock
            ? DEFAULT_CLOCK_MENU_ORDER
            : normalizeClockMenuOrder(this._settings.get_strv('clock-menu-order'));
        const hidden = new Set(stock ? [] : this._settings.get_strv('clock-menu-hidden'));
        const notificationsEnd = !stock &&
            this._settings.get_string('clock-menu-notifications-position') === 'end';
        const shown = new Set([...this._actors.keys()].filter(id => !hidden.has(id)));
        if (!CLOCK_MENU_DISPLAY_ITEMS.some(id => shown.has(id)))
            shown.delete('displays');
        // Never leave the menu empty, also when GNOME hides the parts that
        // are left.
        const visible = id => shown.has(id) && this._actors.get(id).visible;
        const columnVisible = visible('today') || visible('calendar') ||
            visible('displays') && CLOCK_MENU_DISPLAY_ITEMS.some(visible);
        if (!columnVisible) {
            shown.delete('column');
            shown.add('notifications');
        }

        this._placeItems(
            this._calendarArea,
            notificationsEnd ? ['column', 'notifications'] : ['notifications', 'column'],
            shown
        );
        this._placeItems(
            this._column,
            order.filter(id => clockMenuItemGroup(id) === 'column'),
            shown
        );
        this._placeItems(
            this._displaysBox,
            order.filter(id => clockMenuItemGroup(id) === 'displays'),
            shown
        );
        const footer = this._actors.get('message-footer');
        if (shown.has('message-footer')) {
            const {parent, index} = this._snapshot.find(entry => entry.actor === footer);
            this._placeActor(footer, parent, index);
        } else {
            this._stashActor(footer);
        }
        if (notificationsEnd)
            this._calendarArea.add_style_class_name(NOTIFICATIONS_END_CLASS);
        else
            this._calendarArea.remove_style_class_name(NOTIFICATIONS_END_CLASS);
        if (hidden.has('media'))
            this._hideMedia();
        else
            this._showMedia();
    }

    _placeItems(parent, ids, shown) {
        let index = 0;
        for (const id of ids) {
            const actor = this._actors.get(id);
            if (shown.has(id))
                this._placeActor(actor, parent, index++);
            else
                this._stashActor(actor);
        }
    }

    _placeActor(actor, parent, index) {
        if (actor.get_parent() === parent) {
            if (parent.get_child_at_index(index) !== actor)
                parent.set_child_at_index(actor, index);
            return;
        }

        moveActor(actor, () => parent.insert_child_at_index(actor, index));
    }

    _stashActor(actor) {
        if (actor.get_parent() === this._stash)
            return;

        const focus = global.stage.key_focus;
        if (focus && actor.contains(focus))
            this._dateMenu.menu.actor.grab_key_focus();
        moveActor(actor, () => this._stash.add_child(actor));
    }

    _restoreLayout() {
        const moved = this._snapshot.some(({actor, parent, index}) =>
            actor.get_parent() !== parent || childIndex(parent, actor) !== index);
        // Keep the visibility GNOME set, as moveActor() does.
        const visible = new Map(this._snapshot.map(({actor}) => [actor, actor.visible]));
        if (moved) {
            for (const {actor} of this._snapshot)
                actor.get_parent()?.remove_child(actor);
        }
        this._stash.destroy();
        if (!moved)
            return;

        const entries = [...this._snapshot].sort((a, b) => a.index - b.index);
        for (const {actor, parent, index} of entries) {
            actor.show_on_set_parent = visible.get(actor);
            parent.insert_child_at_index(actor, index);
        }
    }

    // Players go through MessageView's own add and remove, so the empty
    // state, the placeholder and the notification indexes stay right.
    _hideMedia() {
        if (this._mediaHidden)
            return;

        this._mediaHidden = true;
        const messageView = this._messageView;
        this._injectionManager.overrideMethod(messageView, '_addPlayer', () => function () {});
        this._injectionManager.overrideMethod(messageView, '_removePlayer', removePlayer => function (player) {
            if (this._playerToMessage.has(player))
                removePlayer.call(this, player);
        });
        for (const player of [...messageView._playerToMessage.keys()])
            messageView._removePlayer(player);
    }

    _showMedia() {
        if (!this._mediaHidden)
            return;

        this._mediaHidden = false;
        this._injectionManager.clear();
        const messageView = this._messageView;
        for (const player of messageView._mediaSource.players) {
            if (!messageView._playerToMessage.has(player))
                messageView._addPlayer(player);
        }
    }
}
