// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {overviewPanelVisibility} from '../shared/overviewVisibilitySettings.js';
import {
    panelIsMinimumEdge,
    panelIsVertical,
} from '../shared/panelPositionUtils.js';

export class PanelOverviewVisibilityController {
    constructor({settings, actor, positionActor, onHidden = null}) {
        this._settings = settings;
        this._actor = actor;
        this._positionActor = positionActor;
        this._onHidden = onHidden;
        this._slidOut = false;
        this._adjustment = null;
        this._canFocus = actor.can_focus;
        this._reactive = actor.reactive;
        this._ctrlAltTabItem = null;
    }

    enable() {
        this._adjustment =
            Main.overview._overview.controls._stateAdjustment;
        this._adjustment.connectObject(
            'notify::value', () => this._sync(),
            this
        );
        this._positionActor.connectObject(
            'notify::width', () => this._sync(),
            'notify::height', () => this._sync(),
            this
        );
        Main.overview.connectObject(
            'showing', () => this._sync(),
            'hidden', () => this._sync(),
            this
        );
        this._settings.connectObject(
            'changed::panel-show-in-overview', () => this._sync(),
            'changed::panel-show-in-app-grid', () => this._sync(),
            'changed::panel-position', () => this._sync(),
            this
        );
        this._sync();
    }

    destroy() {
        this._adjustment.disconnectObject(this);
        this._positionActor.disconnectObject(this);
        Main.overview.disconnectObject(this);
        this._settings.disconnectObject(this);
        this._actor.translation_x = 0;
        this._actor.translation_y = 0;
        this._actor.can_focus = this._canFocus;
        this._actor.reactive = this._reactive;
        this._restoreCtrlAltTabGroup();
        this._adjustment = null;
        this._actor = null;
        this._positionActor = null;
        this._settings = null;
        this._onHidden = null;
    }

    // Whether the panel has started to slide out for the Overview.
    get slidOut() {
        return this._slidOut;
    }

    _sync() {
        const visibility = Main.overview.visible
            ? overviewPanelVisibility(
                this._settings,
                this._adjustment.value
            )
            : 1;
        const vertical = panelIsVertical(this._settings);
        const distance = vertical
            ? this._positionActor.width
            : this._positionActor.height;
        const direction = panelIsMinimumEdge(this._settings) ? -1 : 1;
        const offset = Math.round((1 - visibility) * distance) * direction;
        this._actor.translation_x = vertical ? offset : 0;
        this._actor.translation_y = vertical ? 0 : offset;
        // What is drawn outside the panel, like the raised and magnified
        // copies of its icons and their tooltip, does not slide with it.
        const slidOut = visibility < 1;
        if (slidOut && !this._slidOut)
            this._onHidden?.();
        this._slidOut = slidOut;
        const fullyHidden = visibility <= 0;
        this._actor.can_focus = !fullyHidden && this._canFocus;
        this._actor.reactive = !fullyHidden && this._reactive;
        if (fullyHidden)
            this._removeCtrlAltTabGroup();
        else
            this._restoreCtrlAltTabGroup();
    }

    // A slid-out panel stays mapped, so Ctrl+Alt+Tab would still list it
    // and could move key focus to buttons nobody can see.
    _removeCtrlAltTabGroup() {
        const focus = global.stage.get_key_focus();
        if (focus && (focus === this._actor || this._actor.contains(focus)))
            global.stage.set_key_focus(null);
        if (this._ctrlAltTabItem)
            return;

        const manager = Main.ctrlAltTabManager;
        const item = manager._items.find(entry => entry.root === this._actor);
        if (!item)
            return;

        this._ctrlAltTabItem = item;
        manager.removeGroup(this._actor);
    }

    _restoreCtrlAltTabGroup() {
        if (!this._ctrlAltTabItem)
            return;

        // Re-adding the saved item keeps GNOME's name, icon, sort group and
        // focus callback without connecting another 'destroy' handler.
        Main.ctrlAltTabManager._items.push(this._ctrlAltTabItem);
        global.focus_manager.add_group(this._actor);
        this._ctrlAltTabItem = null;
    }
}
