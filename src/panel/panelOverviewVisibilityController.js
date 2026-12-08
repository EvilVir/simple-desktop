// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {overviewPanelVisibility} from '../shared/overviewVisibilitySettings.js';
import {
    panelIsMinimumEdge,
    panelIsVertical,
} from '../shared/panelPositionUtils.js';

export class PanelOverviewVisibilityController {
    constructor({settings, actor, positionActor}) {
        this._settings = settings;
        this._actor = actor;
        this._positionActor = positionActor;
        this._adjustment = null;
        this._canFocus = actor.can_focus;
        this._reactive = actor.reactive;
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
        this._adjustment = null;
        this._actor = null;
        this._positionActor = null;
        this._settings = null;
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
        const fullyHidden = visibility <= 0;
        this._actor.can_focus = !fullyHidden && this._canFocus;
        this._actor.reactive = !fullyHidden && this._reactive;
    }
}
