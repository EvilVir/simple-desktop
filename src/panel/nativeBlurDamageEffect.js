// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';

export class NativeBlurDamageEffect extends Clutter.Effect {
    static {
        GObject.registerClass(this);
    }

    constructor(onDamage) {
        super();
        this._onDamage = onDamage;
    }

    vfunc_paint_node(node, paintContext, flags) {
        if (flags & Clutter.EffectPaintFlags.ACTOR_DIRTY)
            this._onDamage();
        super.vfunc_paint_node(node, paintContext, flags);
    }
}
