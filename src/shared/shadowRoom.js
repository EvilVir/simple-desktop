// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// Room for the shadows of the items in a scroll view. St clips the content at
// the box of the view, which the first and last items touch, so their shadows
// ended there in a straight line. The owner of the view clips it by
// shadowRoom() instead: as far out as the shadows reach at the sides where the
// content ends, and at the box where it scrolls on. Without a shadow nothing
// changes.

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {connectElementStyles, elementEffects} from './elementStyle.js';
import {connectChangesOnce} from './settingsUtils.js';
import {BADGE_EFFECT_KEYS, readEffect, shadowOffset} from './styleEffects.js';

const WINDOWS_XP_KEY = 'windows-xp-theme-enabled';
const ROOM_EFFECT = 'simple-taskbar-shadow-room';

function reachOf(shadow) {
    return shadow ? shadow.size + shadow.spread + Math.max(...shadowOffset(shadow).map(Math.abs)) : 0;
}

// Calls back with the reach of the widest shadow of the places and of the
// badges, in pixels of the styles, now and after each change of them, until
// the owner disconnects. The Windows XP look has none.
export function watchShadowReach(settings, places, callback, owner) {
    const sync = () => {
        const shadows = settings.get_boolean(WINDOWS_XP_KEY) ? [] : [
            ...places.flatMap(place => {
                const {shadow, iconShadow, textShadow} = elementEffects(settings, place);
                return [shadow, iconShadow, textShadow];
            }),
            readEffect(settings.get_string(BADGE_EFFECT_KEYS.shadow)),
        ];
        callback(Math.ceil(Math.max(0, ...shadows.map(reachOf))));
    };
    connectElementStyles(settings, places, sync, owner);
    connectChangesOnce(settings, [WINDOWS_XP_KEY, BADGE_EFFECT_KEYS.shadow], sync, owner);
    sync();
}

// How far each side of a scroll view shows past its box.
export function shadowRoom(scrollView, reach) {
    const room = reach * St.ThemeContext.get_for_stage(global.stage).scale_factor;
    const sides = adjustment => [
        adjustment.value > 0.5 ? 0 : room,
        adjustment.value + adjustment.page_size < adjustment.upper - 0.5 ? 0 : room,
    ];
    const [left, right] = scrollView.get_text_direction() === Clutter.TextDirection.RTL
        ? sides(scrollView.hadjustment).reverse() : sides(scrollView.hadjustment);
    const [top, bottom] = sides(scrollView.vadjustment);
    return {left, right, top, bottom};
}

// St bases the paint volume of a scroll view on its box alone, so a redraw
// of only the pixels of a shadow outside it skipped the items and wiped the
// shadow. The effect adds the room to the volume and draws nothing.
class ShadowRoomEffect extends Clutter.Effect {
    static {
        GObject.registerClass(this);
    }

    setReach(reach) {
        this._reach = reach;
        this.get_actor()?.queue_redraw();
    }

    vfunc_modify_paint_volume(volume) {
        const room = this._reach * St.ThemeContext.get_for_stage(global.stage).scale_factor;
        const origin = volume.get_origin();
        origin.x -= room;
        origin.y -= room;
        volume.set_origin(origin);
        volume.set_width(volume.get_width() + 2 * room);
        volume.set_height(volume.get_height() + 2 * room);
        return true;
    }
}

// Grows the paint volume of a scroll view or its scrolled box by the reach.
export function syncPaintRoom(actor, reach) {
    const effect = actor.get_effect(ROOM_EFFECT);
    if (reach === 0) {
        if (effect)
            actor.remove_effect(effect);
    } else if (effect) {
        effect.setReach(reach);
    } else {
        const added = new ShadowRoomEffect();
        added.setReach(reach);
        actor.add_effect_with_name(ROOM_EFFECT, added);
    }
}
