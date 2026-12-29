// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import * as DND from 'resource:///org/gnome/shell/ui/dnd.js';

const DROP_BEFORE_CLASS = 'simple-taskbar-xp-start-drop-before';
const DROP_AFTER_CLASS = 'simple-taskbar-xp-start-drop-after';

export class WindowsXpPinDropTarget {
    constructor({column, getPinnedSlots, pinnedModel, onPinned}) {
        this._column = column;
        this._getPinnedSlots = getPinnedSlots;
        this._pinnedModel = pinnedModel;
        this._onPinned = onPinned;
        this._markedSlot = null;
        this._dragMonitor = {
            dragMotion: ({targetActor}) => {
                if (!this._column.contains(targetActor))
                    this._clearMarker();
                return DND.DragMotionResult.CONTINUE;
            },
        };
        DND.addDragMonitor(this._dragMonitor);
        column._delegate = {
            handleDragOver: (source, _actor, _x, y) => this._handleDragOver(source, y),
            acceptDrop: (source, _actor, _x, y) => this._acceptDrop(source, y),
        };
    }

    destroy() {
        DND.removeDragMonitor(this._dragMonitor);
        this._dragMonitor = null;
        this._clearMarker();
        this._column._delegate = null;
        this._column = null;
        this._getPinnedSlots = null;
        this._pinnedModel = null;
        this._onPinned = null;
    }

    _canPin(source) {
        return Boolean(source?._startMenuTaskbarApp) && !this._pinnedModel.isPinned(source.app.get_id());
    }

    _handleDragOver(source, y) {
        if (!this._canPin(source))
            return DND.DragMotionResult.CONTINUE;

        source._clearTaskbarDropTarget();
        source._clearTaskbarDropTarget = () => this._clearMarker();
        const slots = this._getPinnedSlots();
        const nextSlot = this._slotAfter(slots, y);
        this._mark(nextSlot ?? slots.at(-1), nextSlot ? DROP_BEFORE_CLASS : DROP_AFTER_CLASS);
        return DND.DragMotionResult.COPY_DROP;
    }

    _acceptDrop(source, y) {
        if (!this._canPin(source))
            return false;

        this._clearMarker();
        const nextSlot = this._slotAfter(this._getPinnedSlots(), y);
        this._pinnedModel.pinApp(source.app.get_id(), nextSlot?.get_first_child()._startMenuPinnedItemKey);
        this._onPinned();
        return true;
    }

    _slotAfter(slots, y) {
        const [, columnY] = this._column.get_transformed_position();
        return slots.find(slot => {
            const [, slotY] = slot.get_transformed_position();
            const [, slotHeight] = slot.get_transformed_size();
            return columnY + y < slotY + slotHeight / 2;
        });
    }

    _mark(slot, styleClass) {
        slot?.add_style_class_name(styleClass);
        this._markedSlot = slot ?? null;
    }

    _clearMarker() {
        this._markedSlot?.remove_style_class_name(DROP_BEFORE_CLASS);
        this._markedSlot?.remove_style_class_name(DROP_AFTER_CLASS);
        this._markedSlot = null;
    }
}
